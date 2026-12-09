-- ============================================================
-- Page feedback from anyone (feedback 09/12/2026). Run AFTER page-feedback.sql.
-- Safe to re-run. Adds one column and one function; changes and deletes no
-- existing feedback or functions.
--
-- Anyone can now send feedback on any page: staff, students and visitors who
-- are not logged in. Staff send it under their own name; anyone else may type
-- a name or leave it blank. Reading the feedback stays with logged-in staff,
-- and only the admin can delete it (both unchanged).
--
-- To remove later (with the rest of the feedback feature):
--   drop function if exists add_page_feedback(uuid, text, text, text);
-- ============================================================

alter table page_feedback add column if not exists from_staff boolean not null default true;

create or replace function add_page_feedback(p_token uuid, p_page text, p_message text, p_name text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session auth_sessions;
  v_name text;
begin
  if p_message is null or trim(p_message) = '' then
    raise exception 'Please write some feedback.';
  end if;
  if length(p_message) > 2000 or length(coalesce(p_page, '')) > 200 or length(coalesce(p_name, '')) > 80 then
    raise exception 'That feedback is too long.';
  end if;

  if p_token is not null then
    select * into v_session from auth_sessions where token = p_token and expires_at > now();
  end if;

  if v_session.token is not null then
    insert into page_feedback (page, message, created_by, from_staff)
    values (p_page, trim(p_message), v_session.display_name, true);
    return;
  end if;

  -- Not logged in as staff: a simple limit so the open form cannot be flooded.
  if (select count(*) from page_feedback where not from_staff and created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'A lot of feedback has just been sent. Please try again in a few minutes.';
  end if;

  v_name := nullif(trim(coalesce(p_name, '')), '');
  insert into page_feedback (page, message, created_by, from_staff)
  values (p_page, trim(p_message), coalesce(v_name, 'Anonymous') || ' (not staff)', false);
end;
$$;

grant execute on function add_page_feedback(uuid, text, text, text) to anon;
