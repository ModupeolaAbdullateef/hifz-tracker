-- Hifdh Portal: class days per group (story A11). Run AFTER hifdh.sql. Safe to re-run.
--
-- The public home page shows each group's class days and time, set by the
-- admin under Set-up › Terms, instead of a fixed "Thursdays".

alter table hf_groups add column if not exists class_days text;
alter table hf_groups add column if not exists class_time text;

-- Public: group names with their class days, for the home page.
create or replace function hf_public_groups()
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'class_days', g.class_days, 'class_time', g.class_time)
                            order by g.sort_order), '[]'::jsonb)
  from hf_groups g;
$$;

grant execute on function hf_public_groups() to anon;

-- Admin: set a group's class days (e.g. "Tuesdays and Thursdays") and time (e.g. "7pm to 8.30pm, online").
create or replace function hf_set_group_schedule(p_token uuid, p_group_id smallint, p_days text, p_time text)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token, 'admin');
begin
  update hf_groups
     set class_days = nullif(trim(coalesce(p_days, '')), ''),
         class_time = nullif(trim(coalesce(p_time, '')), '')
   where id = p_group_id;
  perform hf_log(hf_actor(v_s), 'edit', 'group_schedule', jsonb_build_object('group_id', p_group_id),
                 null, null, jsonb_build_object('class_days', p_days, 'class_time', p_time));
end;
$$;

grant execute on function hf_set_group_schedule(uuid, smallint, text, text) to anon;
