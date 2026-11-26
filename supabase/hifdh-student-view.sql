-- ============================================================
-- Student view upgrades. Run once in the Supabase SQL editor, after
-- hifdh.sql. Safe to re-run.
--
-- 1. Quran map: which mushaf pages (1-604) each student has memorised,
--    shown juz by juz on the student's record and the staff student page.
-- 2. The student's record now carries that map.
-- 3. Notes: any teacher of the group (not only the admin) can share a
--    note with the student, or hide it again.
-- ============================================================

create table if not exists hf_memorised (
  student_id uuid not null references hf_students (id) on delete cascade,
  page smallint not null check (page between 1 and 604),
  primary key (student_id, page)
);

alter table hf_memorised enable row level security;
revoke all on hf_memorised from anon, authenticated;

-- Staff: read one student's map.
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

-- Staff: replace one student's map with the given pages.
create or replace function hf_set_memorised(p_token uuid, p_student_id uuid, p_pages int[])
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token);
  v_before int;
  v_after int;
begin
  perform hf_check_group(v_s, hf_student_group(p_student_id));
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

-- The student's own record, now with their Quran map.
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

-- Notes: a teacher can share a note with the student when adding it.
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
  values (p_student_id, coalesce(v_s.initials, v_s.display_name), trim(p_text), coalesce(p_visible, false));
end;
$$;

grant execute on function hf_add_note(uuid, uuid, text, boolean) to anon;

-- Notes: any teacher of the student's group can show or hide a note.
create or replace function hf_set_note_visibility(p_token uuid, p_note_id uuid, p_visible boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token);
begin
  perform hf_check_group(v_s, hf_student_group((select student_id from hf_notes where id = p_note_id)));
  update hf_notes set visible_to_student = coalesce(p_visible, false) where id = p_note_id;
end;
$$;

grant execute on function hf_set_note_visibility(uuid, uuid, boolean) to anon;
