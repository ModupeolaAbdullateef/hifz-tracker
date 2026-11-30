-- Hifdh Portal: classes, teacher access, archive and returning students
-- (user stories 30/11/2026, points 45-48). Run AFTER hifdh-weekly-record.sql.
-- Safe to re-run.
--
-- 45 - A teacher teaches one or more classes (hf_teacher_groups) and only
--      ever sees those classes.
-- 46 - A teacher added on the Teachers page gets teacher access only. Only a
--      teacher marked "Admin access" (a separate setting) can be picked after
--      the admin code.
-- 47 - The admin can end a class (with an end date). Teachers and students
--      then lose access to it; the admin keeps it, read-only, on the Archive
--      page and can reopen it. Nothing is deleted.
-- 48 - Past students (from an ended class, or marked left / archived) can be
--      brought into a term with their original ID and history.
--
-- A "class" here is a row in hf_groups (Brothers, Sisters, and any class
-- added later).

-- ============================================================
-- Tables
-- ============================================================

alter table hf_groups add column if not exists ended_on date;
alter table hf_teachers add column if not exists is_admin boolean not null default false;

create table if not exists hf_teacher_groups (
  teacher_id uuid not null references hf_teachers (id) on delete cascade,
  group_id smallint not null references hf_groups (id) on delete cascade,
  primary key (teacher_id, group_id)
);

alter table hf_teacher_groups enable row level security;
revoke all on hf_teacher_groups from anon, authenticated;

-- Every existing teacher teaches the group they were added to.
insert into hf_teacher_groups (teacher_id, group_id)
select id, group_id from hf_teachers
on conflict do nothing;

-- The course lead (initials MMA) keeps admin access; nobody else has it until
-- the admin gives it on the Teachers page.
update hf_teachers set is_admin = true
where upper(initials) = 'MMA'
  and not exists (select 1 from hf_teachers where is_admin);

-- ============================================================
-- Access helpers
-- ============================================================

-- Can this staff session open this class? The admin can open every class,
-- including ended ones (read-only, enforced by the triggers below). A teacher
-- can open only the open classes they teach.
create or replace function hf_can_open_group(p_session auth_sessions, p_group_id smallint)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when p_group_id is null then false
    when p_session.role = 'admin' then true
    when exists (select 1 from hf_groups g where g.id = p_group_id and g.ended_on is not null) then false
    when p_session.teacher_id is not null then
      exists (select 1 from hf_teacher_groups tg join hf_teachers t on t.id = tg.teacher_id
              where tg.teacher_id = p_session.teacher_id and tg.group_id = p_group_id and t.active)
    else p_session.group_id = p_group_id
  end;
$$;

create or replace function hf_check_group(p_session auth_sessions, p_group_id smallint)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_group_id is null then
    raise exception 'Not found.';
  end if;
  if not hf_can_open_group(p_session, p_group_id) then
    if exists (select 1 from hf_groups where id = p_group_id and ended_on is not null) then
      raise exception 'This class has ended.';
    end if;
    raise exception 'You can only see the classes you teach.';
  end if;
end;
$$;

revoke all on function hf_can_open_group(auth_sessions, smallint) from public, anon, authenticated;
revoke all on function hf_check_group(auth_sessions, smallint) from public, anon, authenticated;

-- ============================================================
-- Ended classes are read-only for everyone, the admin included (point 47)
-- ============================================================

create or replace function hf_assert_class_open(p_group_id smallint)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if p_group_id is not null and exists (select 1 from hf_groups where id = p_group_id and ended_on is not null) then
    raise exception 'This class has ended, so its records are read-only. Reopen it on the Archive page to make changes.';
  end if;
end;
$$;

create or replace function hf_guard_ended_class()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_group smallint;
begin
  if tg_table_name = 'hf_terms' then
    v_group := (v_row ->> 'group_id')::smallint;
  elsif tg_table_name in ('hf_term_weeks', 'hf_enrolments', 'hf_lines', 'hf_attendance', 'hf_pairs') then
    v_group := hf_term_group((v_row ->> 'term_id')::int);
  elsif tg_table_name in ('hf_targets', 'hf_results', 'hf_selfchecks') then
    v_group := hf_line_group((v_row ->> 'line_id')::uuid);
  elsif tg_table_name = 'hf_pair_members' then
    v_group := (select t.group_id from hf_pairs p join hf_terms t on t.id = p.term_id where p.id = (v_row ->> 'pair_id')::int);
  elsif tg_table_name = 'hf_notes' then
    v_group := coalesce(hf_term_group((v_row ->> 'term_id')::int), hf_student_group((v_row ->> 'student_id')::uuid));
  end if;
  perform hf_assert_class_open(v_group);
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function hf_assert_class_open(smallint) from public, anon, authenticated;
revoke all on function hf_guard_ended_class() from public, anon, authenticated;

do $$
declare
  v_table text;
begin
  foreach v_table in array array['hf_terms', 'hf_term_weeks', 'hf_enrolments', 'hf_lines', 'hf_attendance', 'hf_pairs',
                                 'hf_targets', 'hf_results', 'hf_selfchecks', 'hf_pair_members', 'hf_notes'] loop
    execute format('drop trigger if exists hf_guard_ended on %I', v_table);
    execute format('create trigger hf_guard_ended before insert or update or delete on %I
                    for each row execute function hf_guard_ended_class()', v_table);
  end loop;
end;
$$;

-- ============================================================
-- Staff login (points 45 and 46)
-- ============================================================

create or replace function hf_match_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_settings settings;
  v_group hf_groups;
  v_failures int;
begin
  select count(*) into v_failures from login_attempts
  where kind = 'staff_login' and identifier = 'hifdh-code' and success = false
    and attempted_at > now() - interval '15 minutes';
  if v_failures >= 25 then
    return jsonb_build_object('error', 'Too many attempts. Please try again in a few minutes.');
  end if;

  select * into v_settings from settings where id = 1;
  if v_settings.admin_code_hash is not null and crypt(p_code, v_settings.admin_code_hash) = v_settings.admin_code_hash then
    return jsonb_build_object('role', 'admin', 'group_id', null);
  end if;

  for v_group in select * from hf_groups order by sort_order loop
    if v_group.teacher_code_hash is not null and crypt(p_code, v_group.teacher_code_hash) = v_group.teacher_code_hash then
      if v_group.ended_on is not null then
        return jsonb_build_object('error', 'This class has ended, so it can no longer be opened.');
      end if;
      return jsonb_build_object('role', 'teacher', 'group_id', v_group.id);
    end if;
  end loop;

  insert into login_attempts (kind, identifier, success) values ('staff_login', 'hifdh-code', false);
  return jsonb_build_object('error', 'That code did not work. Please check it and try again.');
end;
$$;

revoke all on function hf_match_code(text) from public, anon, authenticated;

-- Step 1: check the code and return the names to pick from. After a class
-- code: the teachers of that class. After the admin code: only the teachers
-- who have been given admin access (anyone else types their name).
create or replace function hf_login_start(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match jsonb := hf_match_code(trim(p_code));
  v_group smallint := (v_match ->> 'group_id')::smallint;
begin
  if v_match ? 'error' then
    return v_match;
  end if;
  return v_match || jsonb_build_object(
    'group_name', (select name from hf_groups where id = v_group),
    'teachers', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'initials', t.initials, 'group_id', t.group_id,
                                          'group_name', (select string_agg(g.name, ', ' order by g.sort_order)
                                                         from hf_teacher_groups tg join hf_groups g on g.id = tg.group_id
                                                         where tg.teacher_id = t.id))
                       order by t.name)
      from hf_teachers t
      where t.active
        and (case when v_group is null then t.is_admin
                  else exists (select 1 from hf_teacher_groups tg where tg.teacher_id = t.id and tg.group_id = v_group) end)),
      '[]'::jsonb));
end;
$$;

grant execute on function hf_login_start(text) to anon;

-- Step 2: create the 12-hour session.
create or replace function hf_login(p_code text, p_teacher_id uuid, p_name text, p_initials text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match jsonb := hf_match_code(trim(p_code));
  v_role text := v_match ->> 'role';
  v_group smallint := (v_match ->> 'group_id')::smallint;
  v_teacher hf_teachers;
  v_name text;
  v_initials text;
  v_token uuid := gen_random_uuid();
  v_expires timestamptz := now() + interval '12 hours';
begin
  if v_match ? 'error' then
    return v_match;
  end if;
  if p_teacher_id is not null then
    select * into v_teacher from hf_teachers where id = p_teacher_id and active;
    if v_teacher.id is null then
      raise exception 'Please pick your name from the list.';
    end if;
    if v_role = 'admin' and not v_teacher.is_admin then
      -- Point 46: adding a teacher never gives admin access.
      raise exception 'This name does not have admin access. Please log in with your class code.';
    end if;
    if v_role = 'teacher' and not exists (select 1 from hf_teacher_groups where teacher_id = v_teacher.id and group_id = v_group) then
      raise exception 'Please pick your name from the list.';
    end if;
    v_name := v_teacher.name;
    v_initials := v_teacher.initials;
  else
    if v_role = 'teacher' and exists (select 1 from hf_teacher_groups tg join hf_teachers t on t.id = tg.teacher_id
                                      where tg.group_id = v_group and t.active) then
      raise exception 'Please pick your name from the list.';
    end if;
    v_name := nullif(trim(coalesce(p_name, '')), '');
    v_initials := upper(nullif(trim(coalesce(p_initials, '')), ''));
    if v_name is null or v_initials is null then
      raise exception 'Please enter your name and initials.';
    end if;
  end if;

  insert into login_attempts (kind, identifier, success) values ('staff_login', 'hifdh-code', true);
  insert into auth_sessions (token, role, display_name, expires_at, group_id, teacher_id, initials)
  values (v_token, v_role, v_name, v_expires, v_group, v_teacher.id, v_initials);

  return jsonb_build_object('token', v_token, 'role', v_role, 'group_id', v_group, 'display_name', v_name,
                            'initials', v_initials, 'teacher_id', v_teacher.id, 'expires_at', v_expires);
end;
$$;

grant execute on function hf_login(text, uuid, text, text) to anon;

-- What a staff member can see: the admin every class (ended ones too, for
-- the Archive); a teacher only the open classes they teach.
create or replace function hf_bootstrap(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token);
begin
  return jsonb_build_object(
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'ended_on', g.ended_on)
                                         order by (g.ended_on is not null), g.sort_order)
                        from hf_groups g where hf_can_open_group(v_s, g.id)), '[]'::jsonb),
    'terms', coalesce((select jsonb_agg(to_jsonb(t) order by t.start_date desc)
                       from hf_terms t where hf_can_open_group(v_s, t.group_id)), '[]'::jsonb),
    'teachers', coalesce((
      select jsonb_agg(to_jsonb(t) || jsonb_build_object(
               'group_ids', coalesce((select jsonb_agg(tg.group_id order by tg.group_id) from hf_teacher_groups tg
                                      where tg.teacher_id = t.id), '[]'::jsonb)) order by t.name)
      from hf_teachers t
      where v_s.role = 'admin'
         or exists (select 1 from hf_teacher_groups tg where tg.teacher_id = t.id and hf_can_open_group(v_s, tg.group_id))),
      '[]'::jsonb)
  );
end;
$$;

grant execute on function hf_bootstrap(uuid) to anon;

-- ============================================================
-- Teachers page (points 45 and 46)
-- ============================================================

create or replace function hf_save_teacher(
  p_token uuid, p_id uuid, p_group_ids smallint[], p_name text, p_initials text, p_colour text,
  p_student_id uuid, p_active boolean, p_is_admin boolean
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token, 'admin');
  v_id uuid := p_id;
  v_groups smallint[] := array(select distinct g from unnest(coalesce(p_group_ids, '{}')) g where g is not null order by g);
begin
  if nullif(trim(coalesce(p_name, '')), '') is null or nullif(trim(coalesce(p_initials, '')), '') is null then
    raise exception 'Name and initials are required.';
  end if;
  if cardinality(v_groups) = 0 then
    raise exception 'Tick at least one class this teacher teaches.';
  end if;
  if exists (select 1 from unnest(v_groups) g where not exists (select 1 from hf_groups where id = g)) then
    raise exception 'Unknown class.';
  end if;

  if v_id is null then
    insert into hf_teachers (group_id, name, initials, colour, student_id, active, is_admin)
    values (v_groups[1], trim(p_name), upper(trim(p_initials)), p_colour, p_student_id, coalesce(p_active, true),
            coalesce(p_is_admin, false))
    returning id into v_id;
  else
    update hf_teachers set group_id = v_groups[1], name = trim(p_name), initials = upper(trim(p_initials)),
                           colour = p_colour, student_id = p_student_id, active = coalesce(p_active, true),
                           is_admin = coalesce(p_is_admin, false)
    where id = v_id;
    if not found then
      raise exception 'Teacher not found.';
    end if;
  end if;

  delete from hf_teacher_groups where teacher_id = v_id and group_id <> all (v_groups);
  insert into hf_teacher_groups (teacher_id, group_id) select v_id, g from unnest(v_groups) g on conflict do nothing;

  perform hf_log(hf_actor(v_s), case when p_id is null then 'add' else 'edit' end, 'teacher', jsonb_build_object('id', v_id),
                 null, null, jsonb_build_object('name', trim(p_name), 'initials', upper(trim(p_initials)),
                                                'classes', to_jsonb(v_groups), 'admin', coalesce(p_is_admin, false)));
  return v_id;
end;
$$;

grant execute on function hf_save_teacher(uuid, uuid, smallint[], text, text, text, uuid, boolean, boolean) to anon;

-- The old single-group version must not be used any more (it can't record
-- the classes a teacher teaches).
revoke all on function hf_upsert_teacher(uuid, uuid, smallint, text, text, text, uuid, boolean) from anon;

-- ============================================================
-- Classes: add, end and reopen (point 47)
-- ============================================================

create or replace function hf_add_class(p_token uuid, p_name text, p_code text)
returns smallint
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token, 'admin');
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_code text := nullif(trim(coalesce(p_code, '')), '');
  v_id smallint;
begin
  if v_name is null then
    raise exception 'Please give the class a name.';
  end if;
  if exists (select 1 from hf_groups where lower(name) = lower(v_name)) then
    raise exception 'There is already a class called %.', v_name;
  end if;
  if v_code is not null and length(v_code) < 6 then
    raise exception 'Codes must be at least 6 characters.';
  end if;
  insert into hf_groups (name, sort_order, teacher_code_hash)
  values (v_name, (select coalesce(max(sort_order), 0) + 1 from hf_groups),
          case when v_code is null then null else crypt(v_code, gen_salt('bf')) end)
  returning id into v_id;
  perform hf_log(hf_actor(v_s), 'add', 'class', jsonb_build_object('group_id', v_id), null, null, jsonb_build_object('name', v_name));
  return v_id;
end;
$$;

grant execute on function hf_add_class(uuid, text, text) to anon;

create or replace function hf_end_class(p_token uuid, p_group_id smallint, p_end_date date)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token, 'admin');
  v_date date := coalesce(p_end_date, (now() at time zone 'Europe/London')::date);
begin
  update hf_groups set ended_on = v_date where id = p_group_id and ended_on is null;
  if not found then
    raise exception 'That class is not open.';
  end if;
  perform hf_log(hf_actor(v_s), 'edit', 'class', jsonb_build_object('group_id', p_group_id), null,
                 null, jsonb_build_object('ended_on', v_date));
end;
$$;

grant execute on function hf_end_class(uuid, smallint, date) to anon;

create or replace function hf_reopen_class(p_token uuid, p_group_id smallint)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token, 'admin');
  v_before date;
begin
  select ended_on into v_before from hf_groups where id = p_group_id;
  update hf_groups set ended_on = null where id = p_group_id;
  perform hf_log(hf_actor(v_s), 'edit', 'class', jsonb_build_object('group_id', p_group_id), null,
                 jsonb_build_object('ended_on', v_before), jsonb_build_object('ended_on', null));
end;
$$;

grant execute on function hf_reopen_class(uuid, smallint) to anon;

-- Ended classes no longer show on the public home page.
create or replace function hf_public_groups()
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'class_days', g.class_days, 'class_time', g.class_time)
                            order by g.sort_order), '[]'::jsonb)
  from hf_groups g
  where g.ended_on is null;
$$;

grant execute on function hf_public_groups() to anon;

-- ============================================================
-- Students: an ended class shows a short message (point 47)
-- ============================================================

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
  if exists (select 1 from hf_groups where id = v_student.group_id and ended_on is not null) then
    return jsonb_build_object('error', 'Your class has ended, so this record is no longer open. JazakAllahu khairan for taking part. Please contact the admin if you think this is a mistake.');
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

-- ============================================================
-- Returning students (point 48)
-- ============================================================

-- Who can be brought into a term: students marked left or archived, and
-- students of an ended class, who are not in this term already.
create or replace function hf_returning_candidates(p_token uuid, p_term_id int)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token, 'admin');
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', s.id, 'code', s.code, 'display_name', s.display_name, 'status', s.status,
             'group_id', s.group_id, 'group_name', g.name, 'group_ended', g.ended_on is not null,
             'last_term', (select t.name from hf_enrolments e join hf_terms t on t.id = e.term_id
                           where e.student_id = s.id order by t.start_date desc limit 1))
           order by g.sort_order, s.display_name)
    from hf_students s join hf_groups g on g.id = s.group_id
    where (s.status in ('left', 'archived') or g.ended_on is not null)
      and not exists (select 1 from hf_enrolments e where e.term_id = p_term_id and e.student_id = s.id)), '[]'::jsonb);
end;
$$;

grant execute on function hf_returning_candidates(uuid, int) to anon;

-- Brings past students into a term. p_students: [{"student_id": "...",
-- "pages_before": 52.5, "juz": 6}] where pages_before is their total
-- memorised so far and juz their current juz (worked out by the portal from
-- their last term). Each keeps their ID and history; their lines (with the
-- revision plan where they left off) come from their last term. Weekly
-- results are not copied.
create or replace function hf_bring_back_students(p_token uuid, p_term_id int, p_students jsonb)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token, 'admin');
  v_group smallint := hf_term_group(p_term_id);
  v_item jsonb;
  v_student hf_students;
  v_last int;
  v_line hf_lines;
  v_new_line uuid;
  v_plan text;
  v_juz int;
  v_count int := 0;
begin
  if v_group is null then
    raise exception 'Term not found.';
  end if;
  perform hf_assert_class_open(v_group);

  for v_item in select * from jsonb_array_elements(coalesce(p_students, '[]'::jsonb)) loop
    select * into v_student from hf_students where id = (v_item ->> 'student_id')::uuid for update;
    if v_student.id is null then
      raise exception 'Student not found.';
    end if;
    if exists (select 1 from hf_enrolments where term_id = p_term_id and student_id = v_student.id) then
      continue;
    end if;

    -- Their last term before this one (in any class).
    select t.id into v_last from hf_enrolments e join hf_terms t on t.id = e.term_id
    where e.student_id = v_student.id and t.id <> p_term_id
    order by t.start_date desc limit 1;

    if v_student.group_id <> v_group then
      if exists (select 1 from hf_students where group_id = v_group and lower(code) = lower(v_student.code) and id <> v_student.id) then
        raise exception '% has the ID %, which is already used in this class. Change one of the IDs on the Students page first.',
          v_student.display_name, v_student.code;
      end if;
    end if;
    update hf_students set group_id = v_group, status = 'active' where id = v_student.id;

    insert into hf_enrolments (term_id, student_id, pages_before, paid)
    values (p_term_id, v_student.id, greatest(0, coalesce((v_item ->> 'pages_before')::numeric, 0)), false);

    if v_last is not null and not exists (select 1 from hf_lines where term_id = p_term_id and student_id = v_student.id) then
      for v_line in select * from hf_lines where term_id = v_last and student_id = v_student.id order by sort_order loop
        insert into hf_lines (term_id, student_id, label, type, sort_order, has_done, done_label)
        values (p_term_id, v_student.id, v_line.label, v_line.type, v_line.sort_order, v_line.has_done, v_line.done_label)
        returning id into v_new_line;
        -- The revision plan carries on from where they left off.
        if v_line.type in ('revision', 'half_revision') or v_line.label ~* '^\s*revision' then
          select coalesce(override, plan) into v_plan from hf_targets
          where line_id = v_line.id and coalesce(override, plan) is not null order by week desc limit 1;
          if v_plan is not null then
            insert into hf_targets (line_id, week, plan, updated_by) values (v_new_line, 1, v_plan, hf_actor(v_s));
          end if;
        end if;
      end loop;
    end if;

    v_juz := nullif(v_item ->> 'juz', '')::int;
    if v_juz between 1 and 30 then
      select id into v_new_line from hf_lines where term_id = p_term_id and student_id = v_student.id and type = 'juz'
      order by sort_order limit 1;
      if v_new_line is not null then
        insert into hf_targets (line_id, week, plan, updated_by) values (v_new_line, 1, 'Juz ' || v_juz, hf_actor(v_s))
        on conflict (line_id, week) do update set plan = excluded.plan, updated_by = excluded.updated_by, updated_at = now();
      end if;
    end if;

    perform hf_log(hf_actor(v_s), 'add', 'returning_student', jsonb_build_object('term_id', p_term_id, 'student_id', v_student.id),
                   v_student.id, jsonb_build_object('group_id', v_student.group_id, 'status', v_student.status),
                   jsonb_build_object('group_id', v_group, 'status', 'active', 'pages_before', v_item -> 'pages_before', 'juz', v_juz));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

grant execute on function hf_bring_back_students(uuid, int, jsonb) to anon;
