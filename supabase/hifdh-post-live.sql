-- Hifdh Portal: post-live feedback (03/12/2026). Run AFTER hifdh-classes.sql.
-- Safe to re-run. Adds one function; changes no existing data or functions.
--
-- 1. A teacher who is also a student (Teachers page: "Also a student?") can
--    write their own revision from the staff Weekly Record, the same way a
--    student does from their own record. They can only write to the student
--    record linked to them, never anyone else's.

create or replace function hf_staff_own_revision(p_token uuid, p_line_id uuid, p_week int, p_text text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token);
  v_line hf_lines;
  v_student hf_students;
  v_text text := left(nullif(trim(coalesce(p_text, '')), ''), 1000);
begin
  select * into v_line from hf_lines where id = p_line_id;
  if v_line.id is null then
    raise exception 'Not found.';
  end if;
  if v_s.teacher_id is null
     or not exists (select 1 from hf_teachers t where t.id = v_s.teacher_id and t.active and t.student_id = v_line.student_id) then
    raise exception 'You can only write your own revision.';
  end if;
  select * into v_student from hf_students where id = v_line.student_id;
  perform hf_assert_class_open(v_student.group_id);
  if not (v_line.type in ('revision', 'half_revision') or v_line.label ~* '^\s*revision'
          or lower(trim(coalesce(v_line.done_label, ''))) = 'revision done') then
    raise exception 'You can only fill in your revision.';
  end if;
  if not exists (select 1 from hf_term_weeks where term_id = v_line.term_id and week_number = p_week) then
    raise exception 'That week is not in the term.';
  end if;

  -- Exactly what hf_student_revision does, so it shows the same everywhere.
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

  perform hf_log('Student ' || v_student.code || ' (as ' || hf_actor(v_s) || ')', 'set', 'revision',
                 jsonb_build_object('line_id', p_line_id, 'week', p_week), v_student.id, null,
                 case when v_text is null then null else jsonb_build_object('text', v_text) end);
end;
$$;

grant execute on function hf_staff_own_revision(uuid, uuid, int, text) to anon;
