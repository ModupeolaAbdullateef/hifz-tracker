-- Hifdh Portal: let the admin see the login codes (stakeholder, 30/11/2026).
-- Run after hifdh-classes.sql. Safe to run more than once.
--
-- The codes used to be kept only as one-way hashes, which cannot be turned
-- back into the code. From now on a readable copy is kept in hf_code_vault:
--   * whenever a code is set (Codes page, or a new class), and
--   * the next time someone logs in with an existing code, so the codes in
--     use today fill in without having to be changed.
-- The table has row level security on and no policies or grants, so the
-- website can only read it through hf_reveal_codes, which needs an admin
-- session AND the admin code typed again.

create table if not exists hf_code_vault (
  key text primary key,                      -- 'admin' or 'group:<id>'
  group_id smallint references hf_groups (id) on delete cascade,
  code text not null,
  updated_at timestamptz not null default now()
);

alter table hf_code_vault enable row level security;
revoke all on hf_code_vault from public, anon, authenticated;

create or replace function hf_vault_put(p_key text, p_group_id smallint, p_code text)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into hf_code_vault (key, group_id, code) values (p_key, p_group_id, trim(p_code))
  on conflict (key) do update set code = excluded.code, updated_at = now()
  where hf_code_vault.code is distinct from excluded.code;
$$;

revoke all on function hf_vault_put(text, smallint, text) from public, anon, authenticated;

-- Same as in hifdh-classes.sql, plus: remember the code that matched.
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
    perform hf_vault_put('admin', null, p_code);
    return jsonb_build_object('role', 'admin', 'group_id', null);
  end if;

  for v_group in select * from hf_groups order by sort_order loop
    if v_group.teacher_code_hash is not null and crypt(p_code, v_group.teacher_code_hash) = v_group.teacher_code_hash then
      perform hf_vault_put('group:' || v_group.id, v_group.id, p_code);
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

-- Change a class's teacher code (and keep the readable copy).
create or replace function hf_set_group_code(p_token uuid, p_group_id smallint, p_code text)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token, 'admin');
begin
  if length(trim(coalesce(p_code, ''))) < 6 then
    raise exception 'Codes must be at least 6 characters.';
  end if;
  update hf_groups set teacher_code_hash = crypt(trim(p_code), gen_salt('bf')) where id = p_group_id;
  perform hf_vault_put('group:' || p_group_id, p_group_id, p_code);
  perform hf_log(hf_actor(v_s), 'edit', 'group_code', jsonb_build_object('group_id', p_group_id), null, null, null);
end;
$$;

grant execute on function hf_set_group_code(uuid, smallint, text) to anon;

-- Change the admin code (and keep the readable copy).
create or replace function hf_set_admin_code(p_token uuid, p_code text)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token, 'admin');
begin
  if length(trim(coalesce(p_code, ''))) < 6 then
    raise exception 'Codes must be at least 6 characters.';
  end if;
  update settings set admin_code_hash = crypt(trim(p_code), gen_salt('bf')) where id = 1;
  perform hf_vault_put('admin', null, p_code);
  perform hf_log(hf_actor(v_s), 'edit', 'admin_code', '{}'::jsonb, null, null, null);
end;
$$;

grant execute on function hf_set_admin_code(uuid, text) to anon;

-- New classes: keep the readable copy of their first code too.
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
  if v_code is not null then
    perform hf_vault_put('group:' || v_id, v_id, v_code);
  end if;
  perform hf_log(hf_actor(v_s), 'add', 'class', jsonb_build_object('group_id', v_id), null, null, jsonb_build_object('name', v_name));
  return v_id;
end;
$$;

grant execute on function hf_add_class(uuid, text, text) to anon;

-- Show the codes: an admin session plus the admin code typed again.
-- Five wrong tries in 15 minutes locks this for that session.
create or replace function hf_reveal_codes(p_token uuid, p_admin_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_s auth_sessions := hf_session(p_token, 'admin');
  v_hash text;
  v_id text := 'codes-reveal:' || p_token::text;
  v_failures int;
begin
  select count(*) into v_failures from login_attempts
  where kind = 'staff_login' and identifier = v_id and success = false
    and attempted_at > now() - interval '15 minutes';
  if v_failures >= 5 then
    raise exception 'Too many wrong tries. Please wait 15 minutes and try again.';
  end if;

  select admin_code_hash into v_hash from settings where id = 1;
  if v_hash is null or crypt(trim(coalesce(p_admin_code, '')), v_hash) <> v_hash then
    insert into login_attempts (kind, identifier, success) values ('staff_login', v_id, false);
    raise exception 'That is not the admin code.';
  end if;

  perform hf_vault_put('admin', null, trim(p_admin_code));
  perform hf_log(hf_actor(v_s), 'view', 'codes', '{}'::jsonb, null, null, null);

  return jsonb_build_object(
    'admin', (select code from hf_code_vault where key = 'admin'),
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
               'group_id', g.id,
               'name', g.name,
               'ended_on', g.ended_on,
               'has_code', g.teacher_code_hash is not null,
               'code', v.code,
               'updated_at', v.updated_at)
             order by g.sort_order, g.id)
      from hf_groups g
      left join hf_code_vault v on v.key = 'group:' || g.id
    ), '[]'::jsonb)
  );
end;
$$;

grant execute on function hf_reveal_codes(uuid, text) to anon;
