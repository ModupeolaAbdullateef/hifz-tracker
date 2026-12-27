-- Hifdh Portal: user stories of 23/12/2026 (points 49 to 63).
-- Run once in the Supabase SQL editor, AFTER hifdh-week-lock.sql and BEFORE
-- the new version of the website goes live. Safe to re-run.
-- It adds tables, one column and functions. Running it deletes no records.
--
-- 49 - Juz completed by each student, for the Overview.
-- 52 - A new term takes only the ticked students, with their total so far.
-- 53 - Undo straight after adding a student (only while nothing is recorded).
-- 55 - Revision partner ticks.          57 - My targets (own revision focus).
-- 58 - Term report wording.             60 - Replacement dates.
-- 61 - Breaks and the public calendar.  62 - Other courses.

-- ============================================================
-- Tables
-- ============================================================

-- 60: the cancelled week that an added week stands in for.
alter table hf_term_weeks add column if not exists replaces int;

create table if not exists hf_partner_checks (
  term_id int not null references hf_terms (id) on delete cascade,
  student_id uuid not null references hf_students (id) on delete cascade,
  week int not null,
  i_listened boolean not null default false,
  partner_listened boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (term_id, student_id, week)
);

create table if not exists hf_focus (
  id uuid primary key default gen_random_uuid(),
  term_id int not null references hf_terms (id) on delete cascade,
  student_id uuid not null references hf_students (id) on delete cascade,
  week int not null,
  text text not null,
  times int not null default 0 check (times between 0 and 99),
  created_at timestamptz not null default now()
);
create index if not exists idx_hf_focus_student on hf_focus (student_id, term_id);

-- One report per term. term_id is empty for wording brought in from a report
-- written before the portal; it is only used to start the next report.
create table if not exists hf_term_reports (
  id serial primary key,
  group_id smallint not null references hf_groups (id) on delete cascade,
  term_id int unique references hf_terms (id) on delete cascade,
  body jsonb not null,
  updated_by text,
  updated_at timestamptz not null default now()
);

create table if not exists hf_breaks (
  id serial primary key,
  name text not null,
  start_date date not null,
  end_date date not null,
  check (end_date >= start_date)
);

create table if not exists hf_courses (
  id serial primary key,
  name text not null,
  summary text,
  schedule text,
  status text not null default 'running' check (status in ('running', 'soon', 'finished')),
  shown boolean not null default false,
  sort_order int not null default 0
);

do $$
declare
  v_table text;
begin
  foreach v_table in array array['hf_partner_checks', 'hf_focus', 'hf_term_reports', 'hf_breaks', 'hf_courses'] loop
    execute format('alter table %I enable row level security', v_table);
    execute format('revoke all on %I from anon, authenticated', v_table);
  end loop;
end;
$$;

-- 62: the examples in the user story, hidden until the admin fills them in.
insert into hf_courses (name, sort_order)
select v.name, v.n from (values ('Friday recital', 1), ('Ijazah students', 2), ('Tajweed courses', 3),
                                ('Arabic courses', 4), ('Hadith courses', 5)) as v (name, n)
where not exists (select 1 from hf_courses);

-- ============================================================
-- The term data, with replacement weeks, partner ticks and focus
-- ============================================================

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
      select jsonb_agg(jsonb_build_object('week_number', w.week_number, 'class_date', w.class_date, 'cancelled', w.cancelled,
                                          'replaces', w.replaces)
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
      where l.term_id = p_term_id and (not v_student_mode or l.student_id = p_student_id)), '[]'::jsonb),
    -- 55: the revision partner ticks, for the student and their teachers.
    'partner_checks', coalesce((
      select jsonb_agg(jsonb_build_object('student_id', c.student_id, 'week', c.week,
                                          'i_listened', c.i_listened, 'partner_listened', c.partner_listened))
      from hf_partner_checks c
      where c.term_id = p_term_id and (not v_student_mode or c.student_id = p_student_id)), '[]'::jsonb),
    -- 57: a student's own revision focus is only sent to that student.
    'focus', case when not v_student_mode then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'week', f.week, 'text', f.text, 'times', f.times) order by f.created_at)
      from hf_focus f
      where f.term_id = p_term_id and f.student_id = p_student_id), '[]'::jsonb) end
  );
end;
$$;

revoke all on function hf_term_payload(int, uuid) from public, anon, authenticated;

-- ============================================================
-- 49: juz completed. A juz counts when every page is on the Quran map, or
-- when its test was passed in any term ("passed" holds the test names).
-- ============================================================

create or replace function hf_juz_done(p_token uuid, p_term_id int)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token);
  v_starts int[] := array[1, 22, 42, 62, 82, 102, 121, 142, 162, 182, 201, 222, 242, 262, 282, 302, 322, 342, 362, 382,
                          402, 422, 442, 462, 482, 502, 522, 542, 562, 582, 605];
begin
  perform hf_check_group(v_s, hf_term_group(p_term_id));
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'student_id', e.student_id,
      'juz', coalesce((
        select jsonb_agg(x.juz order by x.juz)
        from (select width_bucket(m.page::int, v_starts) as juz, count(*) as n
              from hf_memorised m where m.student_id = e.student_id group by 1) x
        where x.n = v_starts[x.juz + 1] - v_starts[x.juz]), '[]'::jsonb),
      'passed', coalesce((
        select jsonb_agg(distinct coalesce(t.override, t.plan))
        from hf_lines l
        join hf_results r on r.line_id = l.id and lower(r.value) in ('pass', 'passed')
        join hf_targets t on t.line_id = l.id and t.week = r.week
        where l.student_id = e.student_id and coalesce(t.override, t.plan) ~* '\mtest\M'), '[]'::jsonb)))
    from hf_enrolments e where e.term_id = p_term_id), '[]'::jsonb);
end;
$$;

grant execute on function hf_juz_done(uuid, int) to anon;

-- ============================================================
-- 52: a new term with only the students who are continuing.
-- p_students: [{"student_id": "...", "pages_before": 52.5, "juz": 6}], where
-- pages_before is their total memorised by the end of the term copied from.
-- ============================================================

create or replace function hf_start_term(
  p_token uuid, p_group_id smallint, p_name text, p_start_date date, p_copy_from int, p_students jsonb
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token, 'admin');
  v_id int;
  v_item jsonb;
  v_student uuid;
  v_juz int;
  v_line uuid;
begin
  v_id := hf_create_term(p_token, p_group_id, p_name, p_start_date, 10, null);
  if p_copy_from is null then
    return v_id;
  end if;
  if hf_term_group(p_copy_from) is distinct from p_group_id then
    raise exception 'You can only copy from a term in the same class.';
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_students, '[]'::jsonb)) loop
    v_student := (v_item ->> 'student_id')::uuid;
    if not exists (select 1 from hf_enrolments where term_id = p_copy_from and student_id = v_student) then
      raise exception 'One of the students is not in the term you are copying from.';
    end if;
    insert into hf_enrolments (term_id, student_id, pages_before, paid)
    values (v_id, v_student, greatest(0, coalesce((v_item ->> 'pages_before')::numeric, 0)), false);
    insert into hf_lines (term_id, student_id, label, type, sort_order, has_done, done_label)
    select v_id, l.student_id, l.label, l.type, l.sort_order, l.has_done, l.done_label
    from hf_lines l where l.term_id = p_copy_from and l.student_id = v_student;

    v_juz := nullif(v_item ->> 'juz', '')::int;
    if v_juz between 1 and 30 then
      select id into v_line from hf_lines where term_id = v_id and student_id = v_student and type = 'juz'
      order by sort_order limit 1;
      if v_line is not null then
        insert into hf_targets (line_id, week, plan, updated_by) values (v_line, 1, 'Juz ' || v_juz, hf_actor(v_s));
      end if;
    end if;
  end loop;
  return v_id;
end;
$$;

grant execute on function hf_start_term(uuid, smallint, text, date, int, jsonb) to anon;

-- ============================================================
-- 60: a replacement date for a cancelled week.
-- - A date between the classes either side: the week keeps its number and
--   simply moves to that date.
-- - A date after the last class: a new week is added at the end, and what was
--   planned for the cancelled week is copied to it.
-- Returns the number of the week now held on that date.
-- ============================================================

create or replace function hf_add_replacement(p_token uuid, p_term_id int, p_week int, p_date date)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token, 'admin');
  v_last_week int;
  v_last date;
  v_before date;
  v_after date;
begin
  if p_date is null then
    raise exception 'Please choose a date.';
  end if;
  if not exists (select 1 from hf_term_weeks where term_id = p_term_id and week_number = p_week and cancelled) then
    raise exception 'Cancel the week first, then add its replacement date.';
  end if;
  if exists (select 1 from hf_term_weeks where term_id = p_term_id and replaces = p_week) then
    raise exception 'Week % already has a replacement date.', p_week;
  end if;
  select max(week_number), max(class_date) into v_last_week, v_last from hf_term_weeks where term_id = p_term_id;
  select max(class_date) into v_before from hf_term_weeks where term_id = p_term_id and week_number < p_week;
  select min(class_date) into v_after from hf_term_weeks where term_id = p_term_id and week_number > p_week;

  if p_date > v_last then
    insert into hf_term_weeks (term_id, week_number, class_date, replaces) values (p_term_id, v_last_week + 1, p_date, p_week);
    -- The current juz is left out: it carries forward by itself.
    insert into hf_targets (line_id, week, plan, override, updated_by)
    select t.line_id, v_last_week + 1, t.plan,
           case when l.type in ('new_hifdh', 'planned_pages', 'tajweed') then t.override end, hf_actor(v_s)
    from hf_targets t join hf_lines l on l.id = t.line_id
    where l.term_id = p_term_id and t.week = p_week and l.type <> 'juz'
    on conflict (line_id, week) do nothing;
    p_week := v_last_week + 1;
  elsif (v_before is null or p_date > v_before) and (v_after is null or p_date < v_after) then
    update hf_term_weeks set class_date = p_date, cancelled = false where term_id = p_term_id and week_number = p_week;
  else
    raise exception 'Choose a date between the classes either side of week %, or after the last class (%).',
      p_week, to_char(v_last, 'DD/MM/YYYY');
  end if;
  perform hf_log(hf_actor(v_s), 'edit', 'replacement_date', jsonb_build_object('term_id', p_term_id, 'week', p_week), null, null,
                 jsonb_build_object('class_date', p_date));
  return p_week;
end;
$$;

grant execute on function hf_add_replacement(uuid, int, int, date) to anon;

-- Takes an added week off again, only while nothing is recorded in it.
create or replace function hf_remove_replacement(p_token uuid, p_term_id int, p_week int)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token, 'admin');
begin
  if not exists (select 1 from hf_term_weeks where term_id = p_term_id and week_number = p_week and replaces is not null) then
    raise exception 'That is not a replacement week.';
  end if;
  if p_week < (select max(week_number) from hf_term_weeks where term_id = p_term_id) then
    raise exception 'Remove the last replacement date first.';
  end if;
  if exists (select 1 from hf_results r join hf_lines l on l.id = r.line_id where l.term_id = p_term_id and r.week = p_week)
     or exists (select 1 from hf_selfchecks c join hf_lines l on l.id = c.line_id where l.term_id = p_term_id and c.week = p_week)
     or exists (select 1 from hf_attendance where term_id = p_term_id and week = p_week and absent)
     or exists (select 1 from hf_week_done where term_id = p_term_id and week = p_week)
     or exists (select 1 from hf_notes where term_id = p_term_id and week = p_week)
     or exists (select 1 from hf_partner_checks where term_id = p_term_id and week = p_week)
     or exists (select 1 from hf_focus where term_id = p_term_id and week = p_week) then
    raise exception 'Week % already has entries, so it cannot be removed. You can cancel it instead.', p_week;
  end if;
  delete from hf_targets t using hf_lines l where l.id = t.line_id and l.term_id = p_term_id and t.week = p_week;
  delete from hf_term_weeks where term_id = p_term_id and week_number = p_week;
  perform hf_log(hf_actor(v_s), 'delete', 'replacement_date', jsonb_build_object('term_id', p_term_id, 'week', p_week), null, null, null);
end;
$$;

grant execute on function hf_remove_replacement(uuid, int, int) to anon;

-- ============================================================
-- 53: Undo just after adding a student. Refused once anything is recorded.
-- ============================================================

create or replace function hf_undo_add_student(p_token uuid, p_student_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform hf_session(p_token, 'admin');
  if exists (select 1 from hf_results r join hf_lines l on l.id = r.line_id where l.student_id = p_student_id)
     or exists (select 1 from hf_selfchecks c join hf_lines l on l.id = c.line_id where l.student_id = p_student_id)
     or exists (select 1 from hf_attendance where student_id = p_student_id)
     or exists (select 1 from hf_notes where student_id = p_student_id)
     or (select count(*) from hf_enrolments where student_id = p_student_id) > 1 then
    raise exception 'This student already has entries, so adding them cannot be undone. Use the Students page instead.';
  end if;
  perform hf_delete_student(p_token, p_student_id);
end;
$$;

grant execute on function hf_undo_add_student(uuid, uuid) to anon;

-- ============================================================
-- 55 and 57: what a student ticks and sets for themselves
-- ============================================================

-- The student, if the PIN is right, their class is open and the week exists.
create or replace function hf_student_for_week(p_link text, p_pin text, p_term_id int, p_week int)
returns hf_students
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_student hf_students := hf_student_check(p_link, p_pin);
begin
  if v_student.id is null then
    raise exception 'Please log in again.';
  end if;
  if not exists (select 1 from hf_enrolments where term_id = p_term_id and student_id = v_student.id)
     or not exists (select 1 from hf_term_weeks where term_id = p_term_id and week_number = p_week) then
    raise exception 'That week is not in your term.';
  end if;
  perform hf_assert_class_open(hf_term_group(p_term_id));
  return v_student;
end;
$$;

revoke all on function hf_student_for_week(text, text, int, int) from public, anon, authenticated;

create or replace function hf_student_partner_check(
  p_link text, p_pin text, p_term_id int, p_week int, p_i_listened boolean, p_partner_listened boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_student hf_students := hf_student_for_week(p_link, p_pin, p_term_id, p_week);
begin
  insert into hf_partner_checks (term_id, student_id, week, i_listened, partner_listened)
  values (p_term_id, v_student.id, p_week, coalesce(p_i_listened, false), coalesce(p_partner_listened, false))
  on conflict (term_id, student_id, week) do update
    set i_listened = excluded.i_listened, partner_listened = excluded.partner_listened, updated_at = now();
end;
$$;

grant execute on function hf_student_partner_check(text, text, int, int, boolean, boolean) to anon;

-- p_id empty adds a target; p_text empty removes one.
create or replace function hf_student_focus(
  p_link text, p_pin text, p_term_id int, p_week int, p_id uuid, p_text text, p_times int
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_student hf_students := hf_student_for_week(p_link, p_pin, p_term_id, p_week);
  v_text text := left(nullif(trim(coalesce(p_text, '')), ''), 200);
begin
  if p_id is null then
    if v_text is null then
      raise exception 'Please write what you want to revise.';
    end if;
    if (select count(*) from hf_focus where student_id = v_student.id and term_id = p_term_id and week = p_week) >= 20 then
      raise exception 'You can set up to 20 targets a week.';
    end if;
    insert into hf_focus (term_id, student_id, week, text) values (p_term_id, v_student.id, p_week, v_text);
  elsif v_text is null then
    delete from hf_focus where id = p_id and student_id = v_student.id;
  else
    update hf_focus set text = v_text, times = least(99, greatest(0, coalesce(p_times, times)))
    where id = p_id and student_id = v_student.id;
  end if;
end;
$$;

grant execute on function hf_student_focus(text, text, int, int, uuid, text, int) to anon;

-- ============================================================
-- 58: the written part of a term report. The figures are worked out by the
-- portal each time, so only the wording is saved.
-- ============================================================

create or replace function hf_get_report(p_token uuid, p_term_id int)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform hf_session(p_token, 'admin');
  return jsonb_build_object(
    'body', (select body from hf_term_reports where term_id = p_term_id),
    'previous', (select r.body from hf_term_reports r left join hf_terms t on t.id = r.term_id
                 where r.group_id = hf_term_group(p_term_id)
                   and (r.term_id is null or t.start_date < (select start_date from hf_terms where id = p_term_id))
                 order by t.start_date desc nulls last, r.updated_at desc limit 1));
end;
$$;

grant execute on function hf_get_report(uuid, int) to anon;

create or replace function hf_save_report(p_token uuid, p_term_id int, p_body jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token, 'admin');
begin
  insert into hf_term_reports (group_id, term_id, body, updated_by)
  values (hf_term_group(p_term_id), p_term_id, coalesce(p_body, '{}'::jsonb), hf_actor(v_s))
  on conflict (term_id) do update set body = excluded.body, updated_by = excluded.updated_by, updated_at = now();
end;
$$;

grant execute on function hf_save_report(uuid, int, jsonb) to anon;

-- ============================================================
-- 61: term dates and breaks on the home page
-- ============================================================

create or replace function hf_public_calendar()
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'terms', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'group_name', x.group_name,
                                          'start_date', x.first_day, 'end_date', x.last_day) order by x.first_day, x.sort_order)
      from (select t.id, t.name, g.name as group_name, g.sort_order, min(w.class_date) as first_day, max(w.class_date) as last_day
            from hf_terms t join hf_groups g on g.id = t.group_id join hf_term_weeks w on w.term_id = t.id and not w.cancelled
            where not t.archived and g.ended_on is null
            group by t.id, t.name, g.name, g.sort_order) x
      where x.last_day >= (now() at time zone 'Europe/London')::date), '[]'::jsonb),
    'breaks', coalesce((
      select jsonb_agg(to_jsonb(b) order by b.start_date) from hf_breaks b
      where b.end_date >= (now() at time zone 'Europe/London')::date), '[]'::jsonb));
$$;

grant execute on function hf_public_calendar() to anon;

create or replace function hf_admin_breaks(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform hf_session(p_token, 'admin');
  return coalesce((select jsonb_agg(to_jsonb(b) order by b.start_date) from hf_breaks b), '[]'::jsonb);
end;
$$;

grant execute on function hf_admin_breaks(uuid) to anon;

create or replace function hf_save_break(p_token uuid, p_id int, p_name text, p_start date, p_end date)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform hf_session(p_token, 'admin');
  if nullif(trim(coalesce(p_name, '')), '') is null or p_start is null or p_end is null then
    raise exception 'A break needs a name, a first day and a last day.';
  end if;
  if p_end < p_start then
    raise exception 'The last day of the break is before its first day.';
  end if;
  if p_id is null then
    insert into hf_breaks (name, start_date, end_date) values (trim(p_name), p_start, p_end);
  else
    update hf_breaks set name = trim(p_name), start_date = p_start, end_date = p_end where id = p_id;
  end if;
end;
$$;

grant execute on function hf_save_break(uuid, int, text, date, date) to anon;

create or replace function hf_delete_break(p_token uuid, p_id int)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform hf_session(p_token, 'admin');
  delete from hf_breaks where id = p_id;
end;
$$;

grant execute on function hf_delete_break(uuid, int) to anon;

-- ============================================================
-- 62: other courses
-- ============================================================

create or replace function hf_public_courses()
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(to_jsonb(c) order by c.sort_order, c.id), '[]'::jsonb) from hf_courses c where c.shown;
$$;

grant execute on function hf_public_courses() to anon;

create or replace function hf_admin_courses(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform hf_session(p_token, 'admin');
  return coalesce((select jsonb_agg(to_jsonb(c) order by c.sort_order, c.id) from hf_courses c), '[]'::jsonb);
end;
$$;

grant execute on function hf_admin_courses(uuid) to anon;

create or replace function hf_save_course(
  p_token uuid, p_id int, p_name text, p_summary text, p_schedule text, p_status text, p_shown boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform hf_session(p_token, 'admin');
  if nullif(trim(coalesce(p_name, '')), '') is null then
    raise exception 'Please give the course a name.';
  end if;
  if p_id is null then
    insert into hf_courses (name, summary, schedule, status, shown, sort_order)
    values (trim(p_name), nullif(trim(p_summary), ''), nullif(trim(p_schedule), ''), p_status, coalesce(p_shown, false),
            (select coalesce(max(sort_order), 0) + 1 from hf_courses));
  else
    update hf_courses set name = trim(p_name), summary = nullif(trim(p_summary), ''), schedule = nullif(trim(p_schedule), ''),
                          status = p_status, shown = coalesce(p_shown, false)
    where id = p_id;
  end if;
end;
$$;

grant execute on function hf_save_course(uuid, int, text, text, text, text, boolean) to anon;

create or replace function hf_delete_course(p_token uuid, p_id int)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform hf_session(p_token, 'admin');
  delete from hf_courses where id = p_id;
end;
$$;

grant execute on function hf_delete_course(uuid, int) to anon;

notify pgrst, 'reload schema';
