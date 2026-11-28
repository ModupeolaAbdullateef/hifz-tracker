-- ============================================================
-- Second and third reviews (user stories dated 27/11/2026).
-- Run once in the Supabase SQL editor, after hifdh.sql. Safe to re-run.
-- It also includes everything in hifdh-student-view.sql, so that file
-- no longer needs running separately.
--
--  1. Tajweed lines: their own line type, labelled just "Tajweed"
--     (Hafidh Usamah has left, so his name comes off the label).
--  2. Brothers teachers: the list from section 2, with the spelling
--     "Dr. Mohamed Gamal"; Hafidh Usamah removed.
--  3. Juz tests live only on the Juz tests line (T4): tests typed on
--     New Hifdh, 5 previous pages or any other line move there, so a
--     student never shows twice in "Juz tests due".
--  4. Students write their own revision (S7); teachers read it.
--  5. Teacher notes for a week, under Revision on the Weekly Record,
--     always visible to the student (T7, point 36).
--  6. Overall target ("Target Juz 6+7") per student (point 38).
--  7. Student login with student ID or name plus PIN (S1).
--  8. The Quran map, edited by the admin only (A12).
-- ============================================================

-- ------------------------------------------------------------
-- Columns and tables
-- ------------------------------------------------------------

alter table hf_lines drop constraint if exists hf_lines_type_check;
alter table hf_lines add constraint hf_lines_type_check
  check (type in ('new_hifdh', 'planned_pages', 'juz', 'prev5', 'revision', 'half_revision', 'juz_tests', 'tajweed', 'custom'));

alter table hf_students add column if not exists overall_target text;
alter table hf_selfchecks add column if not exists text text;
alter table hf_notes add column if not exists term_id int references hf_terms (id) on delete cascade;
alter table hf_notes add column if not exists week int;
create unique index if not exists uq_hf_notes_week on hf_notes (student_id, term_id, week) where week is not null;

create table if not exists hf_memorised (
  student_id uuid not null references hf_students (id) on delete cascade,
  page smallint not null check (page between 1 and 604),
  primary key (student_id, page)
);
alter table hf_memorised enable row level security;
revoke all on hf_memorised from anon, authenticated;

-- ------------------------------------------------------------
-- 1. Tajweed lines
-- ------------------------------------------------------------

update hf_lines
set type = 'tajweed',
    label = case when label ~* '^\s*tajweed' then 'Tajweed' else trim(regexp_replace(label, '\s*·.*$', '')) end,
    done_label = coalesce(done_label, 'Tajweed done'),
    has_done = true
where label ~* 'tajweed' and (type <> 'tajweed' or label ~* 'usamah|·');

-- ------------------------------------------------------------
-- 2. Brothers teachers (section 2, 27/11/2026)
-- ------------------------------------------------------------

do $teachers$
declare
  v_group smallint := (select id from hf_groups where name = 'Brothers');
  r record;
begin
  if v_group is null then
    return;
  end if;

  -- Hafidh Usamah has left.
  begin
    delete from hf_teachers where group_id = v_group and name ~* 'usamah';
  exception when foreign_key_violation then
    update hf_teachers set active = false where group_id = v_group and name ~* 'usamah';
  end;

  -- The correct spelling.
  update hf_teachers set name = 'Dr. Mohamed Gamal', initials = 'MG' where group_id = v_group and name ~* 'gamal';

  for r in
    select * from (values
      ('Md. Kibria', 'MK'), ('Dr. Mohamed Gamal', 'MG'), ('Mojahid Ali', 'MMA'), ('Hafidh Muhammad', 'HMD'),
      ('Salmaan Ali', 'SA'), ('Hafidh Shahadat Miah', 'HSM'), ('Shehzad Peerbaccus', 'SB')) as v (name, initials)
  loop
    if exists (select 1 from hf_teachers where group_id = v_group and upper(initials) = r.initials) then
      update hf_teachers set name = r.name, initials = r.initials, active = true
      where group_id = v_group and upper(initials) = r.initials;
    elsif exists (select 1 from hf_teachers where group_id = v_group and lower(name) = lower(r.name)) then
      update hf_teachers set initials = r.initials, active = true where group_id = v_group and lower(name) = lower(r.name);
    else
      insert into hf_teachers (group_id, name, initials) values (v_group, r.name, r.initials);
    end if;
  end loop;
end
$teachers$;

-- ------------------------------------------------------------
-- 3. Juz tests only on the Juz tests line
-- ------------------------------------------------------------

do $tests$
declare
  r record;
  v_line uuid;
begin
  for r in
    select l.term_id, l.student_id, t.line_id, t.week, t.plan
    from hf_targets t join hf_lines l on l.id = t.line_id
    where l.type <> 'juz_tests' and t.plan ~* '\mtest\M'
    order by l.term_id, l.student_id, t.week, l.sort_order
  loop
    select id into v_line from hf_lines
    where term_id = r.term_id and student_id = r.student_id and type = 'juz_tests'
    order by sort_order limit 1;

    if v_line is null then
      insert into hf_lines (term_id, student_id, label, type, sort_order, has_done, done_label)
      values (r.term_id, r.student_id, 'Juz tests', 'juz_tests',
              coalesce((select max(sort_order) from hf_lines where term_id = r.term_id and student_id = r.student_id and type = 'juz'), 0),
              true, 'Test result')
      returning id into v_line;
    end if;

    -- The same test typed on two lines (as Excel does) becomes one.
    insert into hf_targets (line_id, week, plan, updated_by)
    values (v_line, r.week, r.plan, 'Tidy-up 27/11')
    on conflict (line_id, week) do nothing;

    insert into hf_results (line_id, week, value, initials, note, updated_by, updated_at)
    select v_line, week, value, initials, note, updated_by, updated_at
    from hf_results where line_id = r.line_id and week = r.week and value ~* '^(pass|fail|redo)'
    on conflict (line_id, week) do nothing;

    delete from hf_results where line_id = r.line_id and week = r.week and value ~* '^(pass|fail|redo)';
    update hf_targets set plan = null where line_id = r.line_id and week = r.week;
    delete from hf_targets where line_id = r.line_id and week = r.week and plan is null and override is null;
  end loop;
end
$tests$;

-- ------------------------------------------------------------
-- The term payload, now with overall targets, revision text and week notes
-- ------------------------------------------------------------

create or replace function hf_term_payload(p_term_id int, p_student_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_student_mode boolean := p_student_id is not null;
begin
  return jsonb_build_object(
    'term', (select to_jsonb(t) from hf_terms t where t.id = p_term_id),
    'weeks', coalesce((
      select jsonb_agg(jsonb_build_object('week_number', w.week_number, 'class_date', w.class_date, 'cancelled', w.cancelled)
        order by w.week_number)
      from hf_term_weeks w where w.term_id = p_term_id), '[]'::jsonb),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', s.id,
          'code', s.code,
          'display_name', s.display_name,
          'status', s.status,
          'notes', case when v_student_mode then null else s.notes end,
          'overall_target', s.overall_target,
          'is_teacher', exists (select 1 from hf_teachers tt where tt.student_id = s.id and tt.active),
          'pages_before', e.pages_before,
          'projected_override', e.projected_override,
          'paid', e.paid,
          'exception_from', e.exception_from,
          'exception_until', e.exception_until))
      from hf_enrolments e join hf_students s on s.id = e.student_id
      where e.term_id = p_term_id and s.status <> 'archived'
        and (not v_student_mode or s.id = p_student_id)), '[]'::jsonb),
    'lines', coalesce((
      select jsonb_agg(to_jsonb(l) order by l.sort_order)
      from hf_lines l where l.term_id = p_term_id and (not v_student_mode or l.student_id = p_student_id)), '[]'::jsonb),
    'targets', coalesce((
      select jsonb_agg(jsonb_build_object('line_id', x.line_id, 'week', x.week, 'plan', x.plan, 'override', x.override))
      from hf_targets x join hf_lines l on l.id = x.line_id
      where l.term_id = p_term_id and (not v_student_mode or l.student_id = p_student_id)), '[]'::jsonb),
    'results', coalesce((
      select jsonb_agg(jsonb_build_object('line_id', r.line_id, 'week', r.week, 'value', r.value, 'initials', r.initials,
                                          'note', r.note, 'updated_by', r.updated_by, 'updated_at', r.updated_at))
      from hf_results r join hf_lines l on l.id = r.line_id
      where l.term_id = p_term_id and (not v_student_mode or l.student_id = p_student_id)), '[]'::jsonb),
    'attendance', coalesce((
      select jsonb_agg(jsonb_build_object('student_id', a.student_id, 'week', a.week, 'absent', a.absent, 'initials', a.initials))
      from hf_attendance a
      where a.term_id = p_term_id and (not v_student_mode or a.student_id = p_student_id)), '[]'::jsonb),
    'pairs', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', p.id,
          'pair_number', p.pair_number,
          'members', (select coalesce(jsonb_agg(jsonb_build_object(
                          'student_id', case when v_student_mode then null else m.student_id end,
                          'is_me', m.student_id = p_student_id,
                          'display_name', s.display_name,
                          'revising', m.revising) order by s.display_name), '[]'::jsonb)
                      from hf_pair_members m join hf_students s on s.id = m.student_id
                      where m.pair_id = p.id))
        order by p.pair_number)
      from hf_pairs p
      where p.term_id = p_term_id
        and (not v_student_mode or exists (select 1 from hf_pair_members m where m.pair_id = p.id and m.student_id = p_student_id))),
      '[]'::jsonb),
    -- T7 (27/11/2026): teacher notes are always visible to the student.
    'notes', coalesce((
      select jsonb_agg(to_jsonb(n) order by n.created_at desc)
      from hf_notes n
      where n.student_id in (select student_id from hf_enrolments where term_id = p_term_id)
        and (n.term_id is null or n.term_id = p_term_id)
        and (not v_student_mode or n.student_id = p_student_id)), '[]'::jsonb),
    'selfchecks', coalesce((
      select jsonb_agg(jsonb_build_object('line_id', c.line_id, 'week', c.week, 'checked_at', c.checked_at, 'text', c.text))
      from hf_selfchecks c join hf_lines l on l.id = c.line_id
      where l.term_id = p_term_id and (not v_student_mode or l.student_id = p_student_id)), '[]'::jsonb)
  );
end;
$$;

revoke execute on function hf_term_payload(int, uuid) from public, anon, authenticated;

create or replace function hf_admin_students(p_token uuid, p_group_id smallint)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform hf_session(p_token, 'admin');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', s.id, 'group_id', s.group_id, 'code', s.code, 'display_name', s.display_name, 'status', s.status,
        'notes', s.notes, 'overall_target', s.overall_target, 'link_token', s.link_token, 'pin', s.pin,
        'term_ids', coalesce((select jsonb_agg(e.term_id) from hf_enrolments e where e.student_id = s.id), '[]'::jsonb)))
    from hf_students s where s.group_id = p_group_id), '[]'::jsonb);
end;
$$;

grant execute on function hf_admin_students(uuid, smallint) to anon;

-- ------------------------------------------------------------
-- Add a Student: overall target, and the weekly pages filled into Planned pages
-- ------------------------------------------------------------

create or replace function hf_student_setup(
  p_token uuid, p_student_id uuid, p_term_id int, p_overall_target text, p_weekly_pages text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token, 'admin');
  v_line uuid;
  v_pages text := nullif(trim(coalesce(p_weekly_pages, '')), '');
begin
  update hf_students set overall_target = nullif(trim(coalesce(p_overall_target, '')), '') where id = p_student_id;

  if p_term_id is not null and v_pages is not null then
    select id into v_line from hf_lines
    where term_id = p_term_id and student_id = p_student_id and type = 'planned_pages'
    order by sort_order limit 1;
    if v_line is not null then
      insert into hf_targets (line_id, week, plan, updated_by, updated_at)
      select v_line, w.week_number, v_pages, hf_actor(v_s), now()
      from hf_term_weeks w where w.term_id = p_term_id
      on conflict (line_id, week) do update set plan = excluded.plan, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
    end if;
  end if;

  perform hf_log(hf_actor(v_s), 'edit', 'student_setup', jsonb_build_object('id', p_student_id), p_student_id, null,
                 jsonb_build_object('overall_target', p_overall_target, 'weekly_pages', v_pages));
end;
$$;

grant execute on function hf_student_setup(uuid, uuid, int, text, text) to anon;

-- ------------------------------------------------------------
-- Teacher notes for one week (under Revision on the Weekly Record)
-- ------------------------------------------------------------

create or replace function hf_set_week_note(p_token uuid, p_term_id int, p_student_id uuid, p_week int, p_text text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token);
  v_text text := left(nullif(trim(coalesce(p_text, '')), ''), 2000);
  v_before text;
begin
  perform hf_check_group(v_s, hf_term_group(p_term_id));
  if hf_student_group(p_student_id) <> hf_term_group(p_term_id) then
    raise exception 'Student not in this term.';
  end if;
  select text into v_before from hf_notes where student_id = p_student_id and term_id = p_term_id and week = p_week;

  if v_text is null then
    delete from hf_notes where student_id = p_student_id and term_id = p_term_id and week = p_week;
  else
    insert into hf_notes (student_id, author, text, visible_to_student, term_id, week)
    values (p_student_id, coalesce(v_s.initials, v_s.display_name), v_text, true, p_term_id, p_week)
    on conflict (student_id, term_id, week) where week is not null
    do update set text = excluded.text, author = excluded.author, created_at = now();
  end if;

  perform hf_log(hf_actor(v_s), 'set', 'week_note', jsonb_build_object('term_id', p_term_id, 'student_id', p_student_id, 'week', p_week),
                 p_student_id,
                 case when v_before is null then null else jsonb_build_object('text', v_before) end,
                 case when v_text is null then null else jsonb_build_object('text', v_text) end);
end;
$$;

grant execute on function hf_set_week_note(uuid, int, uuid, int, text) to anon;

-- Notes added on the student page are visible to the student too (T7).
create or replace function hf_add_note(p_token uuid, p_student_id uuid, p_text text, p_visible boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token);
begin
  perform hf_check_group(v_s, hf_student_group(p_student_id));
  if nullif(trim(coalesce(p_text, '')), '') is null then
    raise exception 'Please write a note.';
  end if;
  insert into hf_notes (student_id, author, text, visible_to_student)
  values (p_student_id, coalesce(v_s.initials, v_s.display_name), trim(p_text), true);
end;
$$;

grant execute on function hf_add_note(uuid, uuid, text, boolean) to anon;

-- ------------------------------------------------------------
-- Students: log in with ID or name plus PIN (S1)
-- ------------------------------------------------------------

create or replace function hf_student_login(p_who text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_who text := lower(regexp_replace(trim(coalesce(p_who, '')), '\s+', ' ', 'g'));
  v_pin text := trim(coalesce(p_pin, ''));
  v_ids uuid[];
  v_match hf_students;
  v_failures int;
begin
  if v_who = '' or v_pin !~ '^\d{4}$' then
    return jsonb_build_object('error', 'Enter your student ID or name, and your 4-digit PIN.');
  end if;

  select coalesce(array_agg(id), '{}') into v_ids from hf_students
  where status <> 'archived'
    and (lower(code) = v_who or lower(regexp_replace(trim(display_name), '\s+', ' ', 'g')) = v_who);

  -- Locked for 15 minutes after 8 wrong tries, for this name and for each student it matches.
  select count(*) into v_failures from login_attempts
  where kind = 'student_code' and success = false and attempted_at > now() - interval '15 minutes'
    and (identifier = 'who:' || v_who or identifier in (select 'sid:' || x from unnest(v_ids) x));
  if v_failures >= 8 then
    return jsonb_build_object('error', 'Too many tries. Please wait 15 minutes, or ask your teacher for your PIN.');
  end if;

  select * into v_match from hf_students where id = any (v_ids) and pin = v_pin limit 1;
  if v_match.id is null then
    insert into login_attempts (kind, identifier, success) values ('student_code', 'who:' || v_who, false);
    insert into login_attempts (kind, identifier, success) select 'student_code', 'sid:' || x, false from unnest(v_ids) x;
    return jsonb_build_object('error', 'That ID or name and PIN did not match. Please check them, or ask your teacher.');
  end if;

  return jsonb_build_object('link', v_match.link_token);
end;
$$;

grant execute on function hf_student_login(text, text) to anon;

-- The student's own record, with their Quran map.
create or replace function hf_student_open(p_link text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_student hf_students := hf_student_check(p_link, p_pin);
begin
  if v_student.id is null then
    return jsonb_build_object('error', 'That PIN did not match, or there have been too many tries. Please check it, or wait 15 minutes.');
  end if;
  return jsonb_build_object(
    'student', jsonb_build_object('id', v_student.id, 'code', v_student.code, 'display_name', v_student.display_name,
                                  'group', (select name from hf_groups where id = v_student.group_id)),
    'memorised', coalesce((select jsonb_agg(page order by page) from hf_memorised where student_id = v_student.id), '[]'::jsonb),
    'terms', coalesce((
      select jsonb_agg(hf_term_payload(t.id, v_student.id) order by t.start_date desc)
      from hf_terms t join hf_enrolments e on e.term_id = t.id
      where e.student_id = v_student.id), '[]'::jsonb));
end;
$$;

grant execute on function hf_student_open(text, text) to anon;

-- ------------------------------------------------------------
-- S7: the student writes their own revision. Writing it records the
-- revision as done (Y), so carry-over works without the teacher.
-- ------------------------------------------------------------

create or replace function hf_student_revision(p_link text, p_pin text, p_line_id uuid, p_week int, p_text text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_student hf_students := hf_student_check(p_link, p_pin);
  v_line hf_lines;
  v_text text := left(nullif(trim(coalesce(p_text, '')), ''), 1000);
begin
  if v_student.id is null then
    raise exception 'Please log in again.';
  end if;
  select * into v_line from hf_lines where id = p_line_id and student_id = v_student.id;
  if v_line.id is null then
    raise exception 'Not your line.';
  end if;
  if not (v_line.type in ('revision', 'half_revision') or v_line.label ~* '^\s*revision'
          or lower(trim(coalesce(v_line.done_label, ''))) = 'revision done') then
    raise exception 'You can only fill in your revision.';
  end if;
  if not exists (select 1 from hf_term_weeks where term_id = v_line.term_id and week_number = p_week) then
    raise exception 'That week is not in the term.';
  end if;

  if v_text is null then
    delete from hf_selfchecks where line_id = p_line_id and week = p_week;
    delete from hf_results where line_id = p_line_id and week = p_week and updated_by = 'Student';
  else
    insert into hf_selfchecks (line_id, week, text, checked_at) values (p_line_id, p_week, v_text, now())
    on conflict (line_id, week) do update set text = excluded.text, checked_at = excluded.checked_at;
    insert into hf_results (line_id, week, value, initials, updated_by, updated_at)
    values (p_line_id, p_week, 'Y', null, 'Student', now())
    on conflict (line_id, week) do update set value = 'Y', initials = null, updated_by = 'Student', updated_at = now()
      where hf_results.value <> 'Absent';
  end if;

  perform hf_log('Student ' || v_student.code, 'set', 'revision', jsonb_build_object('line_id', p_line_id, 'week', p_week),
                 v_student.id, null, case when v_text is null then null else jsonb_build_object('text', v_text) end);
end;
$$;

grant execute on function hf_student_revision(text, text, uuid, int, text) to anon;

-- ------------------------------------------------------------
-- 8. Quran map: any staff member can read it; only the admin edits it (A12)
-- ------------------------------------------------------------

create or replace function hf_get_memorised(p_token uuid, p_student_id uuid)
returns int[]
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token);
begin
  perform hf_check_group(v_s, hf_student_group(p_student_id));
  return coalesce((select array_agg(page order by page) from hf_memorised where student_id = p_student_id), '{}');
end;
$$;

grant execute on function hf_get_memorised(uuid, uuid) to anon;

create or replace function hf_set_memorised(p_token uuid, p_student_id uuid, p_pages int[])
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token, 'admin');
  v_before int;
  v_after int;
begin
  select count(*) into v_before from hf_memorised where student_id = p_student_id;
  delete from hf_memorised where student_id = p_student_id;
  insert into hf_memorised (student_id, page)
  select distinct p_student_id, p::smallint from unnest(coalesce(p_pages, '{}')) p where p between 1 and 604;
  select count(*) into v_after from hf_memorised where student_id = p_student_id;
  perform hf_log(hf_actor(v_s), 'edit', 'quran_map', jsonb_build_object('student_id', p_student_id), p_student_id,
                 jsonb_build_object('pages', v_before), jsonb_build_object('pages', v_after));
end;
$$;

grant execute on function hf_set_memorised(uuid, uuid, int[]) to anon;

-- ------------------------------------------------------------
-- T4: a teacher scheduling a test gets the student's Juz tests line,
-- created if the student doesn't have one yet.
-- ------------------------------------------------------------

create or replace function hf_ensure_tests_line(p_token uuid, p_term_id int, p_student_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token);
  v_line uuid;
begin
  perform hf_check_group(v_s, hf_term_group(p_term_id));
  if not exists (select 1 from hf_enrolments where term_id = p_term_id and student_id = p_student_id) then
    raise exception 'Student not in this term.';
  end if;
  select id into v_line from hf_lines
  where term_id = p_term_id and student_id = p_student_id and type = 'juz_tests'
  order by sort_order limit 1;
  if v_line is null then
    insert into hf_lines (term_id, student_id, label, type, sort_order, has_done, done_label)
    values (p_term_id, p_student_id, 'Juz tests', 'juz_tests',
            coalesce((select max(sort_order) from hf_lines where term_id = p_term_id and student_id = p_student_id and type = 'juz'), 0),
            true, 'Test result')
    returning id into v_line;
    perform hf_log(hf_actor(v_s), 'add', 'line', jsonb_build_object('id', v_line), p_student_id, null,
                   jsonb_build_object('label', 'Juz tests'));
  end if;
  return v_line;
end;
$$;

grant execute on function hf_ensure_tests_line(uuid, int, uuid) to anon;
