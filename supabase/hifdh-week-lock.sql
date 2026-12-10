-- Hifdh Portal: teachers enter only this week's class (feedback 10/12/2026).
-- Run AFTER hifdh-week-done.sql. Safe to re-run. Deletes and changes no data.
--
-- Some entries went into a previous week by mistake. A teacher can now
-- change a week only from its class day until 2 days after it (a late test,
-- catching up the next day). Other weeks are read only for teachers; the
-- admin can still change any week.
--
-- Covers results (hf_set_result), Mark as done (hf_set_week_done) and the
-- teacher's note for the week (hf_set_week_note). Targets, Current juz and
-- test scheduling are not affected (they are planned ahead). Students writing
-- their own revision are not affected.

-- Open from the class day until 2 days after it (London time).
create or replace function hf_week_open_for_teachers(p_term_id int, p_week int)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from hf_term_weeks w
    where w.term_id = p_term_id and w.week_number = p_week
      and w.class_date <= (now() at time zone 'Europe/London')::date
      and (now() at time zone 'Europe/London')::date <= w.class_date + 2);
$$;

create or replace function hf_assert_week_open(p_session auth_sessions, p_term_id int, p_week int)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if p_session.role <> 'admin' and not hf_week_open_for_teachers(p_term_id, p_week) then
    raise exception 'Week % is closed: teachers can change a week from its class day until 2 days after it. Please ask the admin to change it.', p_week;
  end if;
end;
$$;

revoke all on function hf_week_open_for_teachers(int, int) from public, anon, authenticated;
revoke all on function hf_assert_week_open(auth_sessions, int, int) from public, anon, authenticated;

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
  perform hf_assert_week_open(v_s, (select term_id from hf_lines where id = p_line_id), p_week);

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
  perform hf_assert_week_open(v_s, p_term_id, p_week);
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
  perform hf_assert_week_open(v_s, p_term_id, p_week);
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
