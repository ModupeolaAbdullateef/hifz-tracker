-- Hifdh Portal: "Mark as done" and admin-only Absent (feedback 10/12/2026).
-- Run AFTER hifdh-post-live.sql. Safe to re-run. Deletes no data.
--
-- 1. A teacher or the admin taps "Mark as done" on a student's Weekly Record
--    to move them to Done for that week; filling in the items no longer does.
--    Teachers and the admin can undo it. A student marked Absent counts as
--    done without the button.
-- 2. Weeks 1 to 7 of every term that had started by 10/12/2026 are marked
--    done once, here, for every student in the term (all weeks of terms
--    already moved to history). Week 8 onwards is marked by the teachers.
-- 3. Only the admin can mark a student Absent (hf_set_absent), and a teacher
--    cannot type "Absent" into an item (hf_set_result). Absences already
--    recorded are kept as they are.

-- ------------------------------------------------------------
-- 1. Who is done for which week
-- ------------------------------------------------------------

create table if not exists hf_week_done (
  term_id int not null references hf_terms (id) on delete cascade,
  student_id uuid not null references hf_students (id) on delete cascade,
  week int not null,
  done_by text,
  done_at timestamptz not null default now(),
  primary key (term_id, student_id, week)
);

alter table hf_week_done enable row level security;
revoke all on hf_week_done from anon, authenticated;

create or replace function hf_set_week_done(p_token uuid, p_term_id int, p_student_id uuid, p_week int, p_done boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token);
  v_before boolean;
begin
  perform hf_check_group(v_s, hf_term_group(p_term_id));
  perform hf_assert_class_open(hf_term_group(p_term_id));
  if not exists (select 1 from hf_enrolments where term_id = p_term_id and student_id = p_student_id) then
    raise exception 'Student not in this term.';
  end if;
  v_before := exists (select 1 from hf_week_done where term_id = p_term_id and student_id = p_student_id and week = p_week);

  if p_done then
    insert into hf_week_done (term_id, student_id, week, done_by, done_at)
    values (p_term_id, p_student_id, p_week, hf_actor(v_s), now())
    on conflict (term_id, student_id, week) do update set done_by = excluded.done_by, done_at = excluded.done_at;
  else
    delete from hf_week_done where term_id = p_term_id and student_id = p_student_id and week = p_week;
  end if;

  perform hf_log(hf_actor(v_s), 'set', 'week_done',
                 jsonb_build_object('term_id', p_term_id, 'student_id', p_student_id, 'week', p_week), p_student_id,
                 jsonb_build_object('done', v_before), jsonb_build_object('done', p_done));
end;
$$;

grant execute on function hf_set_week_done(uuid, int, uuid, int, boolean) to anon;

-- The term data for staff now also says who is done for which week.
create or replace function hf_term_data(p_token uuid, p_term_id int)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token);
begin
  perform hf_check_group(v_s, hf_term_group(p_term_id));
  return hf_term_payload(p_term_id) || jsonb_build_object(
    'done', coalesce((
      select jsonb_agg(jsonb_build_object('student_id', d.student_id, 'week', d.week, 'done_by', d.done_by))
      from hf_week_done d where d.term_id = p_term_id), '[]'::jsonb));
end;
$$;

grant execute on function hf_term_data(uuid, int) to anon;

-- ------------------------------------------------------------
-- 2. Weeks 1 to 7 (and terms already in history) start as done
-- ------------------------------------------------------------

insert into hf_week_done (term_id, student_id, week, done_by, done_at)
select e.term_id, e.student_id, w.week_number, 'Marked done for past weeks (10/12/2026)', now()
from hf_enrolments e
join hf_terms t on t.id = e.term_id
join hf_term_weeks w on w.term_id = e.term_id
where t.start_date <= date '2026-12-10'
  and (w.week_number <= 7 or t.archived)
on conflict (term_id, student_id, week) do nothing;

-- ------------------------------------------------------------
-- 3. Only the admin marks Absent
-- ------------------------------------------------------------

create or replace function hf_set_absent(
  p_token uuid, p_term_id int, p_student_id uuid, p_week int, p_absent boolean, p_initials text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token);
  v_initials text := upper(nullif(trim(coalesce(p_initials, '')), ''));
  v_before boolean;
begin
  if v_s.role <> 'admin' then
    raise exception 'Only the admin can mark a student absent.';
  end if;
  perform hf_check_group(v_s, hf_term_group(p_term_id));
  if hf_student_group(p_student_id) <> hf_term_group(p_term_id) then
    raise exception 'Student not in this term.';
  end if;
  select absent into v_before from hf_attendance where term_id = p_term_id and student_id = p_student_id and week = p_week;

  if p_absent then
    insert into hf_attendance (term_id, student_id, week, absent, initials, updated_by, updated_at)
    values (p_term_id, p_student_id, p_week, true, v_initials, hf_actor(v_s), now())
    on conflict (term_id, student_id, week) do update set
      absent = true, initials = excluded.initials, updated_by = excluded.updated_by, updated_at = excluded.updated_at;

    insert into hf_results (line_id, week, value, initials, updated_by, updated_at)
    select l.id, p_week, 'Absent', v_initials, hf_actor(v_s), now()
    from hf_lines l where l.term_id = p_term_id and l.student_id = p_student_id and l.has_done
    on conflict (line_id, week) do update set
      value = 'Absent', initials = excluded.initials, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  else
    delete from hf_attendance where term_id = p_term_id and student_id = p_student_id and week = p_week;
    delete from hf_results r using hf_lines l
    where r.line_id = l.id and l.term_id = p_term_id and l.student_id = p_student_id and r.week = p_week and r.value = 'Absent';
  end if;

  perform hf_log(hf_actor(v_s), 'set', 'attendance',
                 jsonb_build_object('term_id', p_term_id, 'student_id', p_student_id, 'week', p_week), p_student_id,
                 case when v_before is null then null else jsonb_build_object('absent', v_before) end,
                 jsonb_build_object('absent', p_absent));
end;
$$;

grant execute on function hf_set_absent(uuid, int, uuid, int, boolean, text) to anon;

create or replace function hf_set_result(
  p_token uuid, p_line_id uuid, p_week int, p_value text, p_initials text, p_note text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token);
  v_before hf_results;
  v_student uuid;
  v_value text := nullif(trim(coalesce(p_value, '')), '');
begin
  perform hf_check_group(v_s, hf_line_group(p_line_id));
  select student_id into v_student from hf_lines where id = p_line_id;
  select * into v_before from hf_results where line_id = p_line_id and week = p_week;

  -- Feedback 10/12/2026: only the admin records an absence, and a teacher
  -- cannot clear one the admin recorded.
  if v_s.role <> 'admin' and (lower(coalesce(v_value, '')) in ('absent', 'abs', 'a')
                              or lower(coalesce(v_before.value, '')) = 'absent') then
    raise exception 'Only the admin can mark a student absent.';
  end if;

  if v_value is null then
    delete from hf_results where line_id = p_line_id and week = p_week;
  else
    insert into hf_results (line_id, week, value, initials, note, updated_by, updated_at)
    values (p_line_id, p_week, v_value, upper(nullif(trim(coalesce(p_initials, '')), '')), nullif(trim(coalesce(p_note, '')), ''),
            hf_actor(v_s), now())
    on conflict (line_id, week) do update set
      value = excluded.value, initials = excluded.initials, note = excluded.note,
      updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  end if;

  perform hf_log(hf_actor(v_s), 'set', 'result', jsonb_build_object('line_id', p_line_id, 'week', p_week), v_student,
                 case when v_before.line_id is null then null else jsonb_build_object('value', v_before.value, 'initials', v_before.initials, 'note', v_before.note) end,
                 case when v_value is null then null else jsonb_build_object('value', v_value, 'initials', upper(p_initials), 'note', p_note) end);
end;
$$;

grant execute on function hf_set_result(uuid, uuid, int, text, text, text) to anon;
