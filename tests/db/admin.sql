-- Copy of platform/supabase/admin.sql (infra PLAN.md phases 4-7), used by tests/db/migration.test.js.
-- Refresh this copy when the platform file changes. Do not edit it here.
-- Access administration RPCs (PLAN.md phase 7). Applied by scripts/setup-db.js after ciam.sql and shared.sql.
-- Every function is security definer, has an empty search_path, and refuses callers whose token does not carry
-- app_access.platform = 'admin'. The ciam tables stay unexposed: this is the only way the front-end reaches them.
-- List functions return jsonb so the front-end gets one object per call.

create or replace function ciam.assert_platform_admin() returns void
language plpgsql stable set search_path = '' as $$
begin
  if coalesce(public.app_role('platform') = 'admin', false) is not true then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;

create or replace function ciam.assert_role(r text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if r is null or r not in ('member', 'admin') then raise exception 'invalid_role: %', r using errcode = '22023'; end if;
end $$;

-- Apps and their defaults.
create or replace function public.access_list_apps() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform ciam.assert_platform_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name,
                     'default_access', a.default_access, 'default_role', a.default_role) order by a.id)
                   from ciam.apps a), '[]'::jsonb);
end $$;

create or replace function public.access_set_app_default(app_id text, access text, role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform ciam.assert_platform_admin();
  perform ciam.assert_role(role);
  if access not in ('allow', 'deny') then raise exception 'invalid_effect: %', access using errcode = '22023'; end if;
  update ciam.apps set default_access = access, default_role = role where id = app_id;
  if not found then raise exception 'unknown_app: %', app_id using errcode = '22023'; end if;
end $$;

-- Groups, their members and their app rules.
create or replace function public.access_list_groups() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform ciam.assert_platform_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', g.id, 'name', g.name,
      'members', coalesce((select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'email', coalesce(p.email, ''), 'name', coalesce(p.name, ''))
                                             order by p.email)
                             from ciam.group_members m left join public.profiles p on p.id = m.user_id
                            where m.group_id = g.id), '[]'::jsonb),
      'rules', coalesce((select jsonb_agg(jsonb_build_object('app_id', r.app_id, 'effect', r.effect, 'role', r.role) order by r.app_id)
                           from ciam.group_app_access r where r.group_id = g.id), '[]'::jsonb)
    ) order by g.name) from ciam.groups g), '[]'::jsonb);
end $$;

create or replace function public.access_create_group(group_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  perform ciam.assert_platform_admin();
  if nullif(btrim(group_name), '') is null then raise exception 'invalid_name' using errcode = '22023'; end if;
  insert into ciam.groups (name) values (btrim(group_name)) returning id into gid;
  return gid;
end $$;

create or replace function public.access_rename_group(group_id uuid, group_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform ciam.assert_platform_admin();
  if nullif(btrim(group_name), '') is null then raise exception 'invalid_name' using errcode = '22023'; end if;
  update ciam.groups set name = btrim(group_name) where id = group_id;
  if not found then raise exception 'unknown_group' using errcode = '22023'; end if;
end $$;

create or replace function public.access_delete_group(group_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform ciam.assert_platform_admin();
  delete from ciam.groups where id = group_id;
end $$;

create or replace function public.access_add_group_member(group_id uuid, member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform ciam.assert_platform_admin();
  insert into ciam.group_members (group_id, user_id) values (group_id, member_id) on conflict do nothing;
end $$;

create or replace function public.access_remove_group_member(group_id uuid, member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform ciam.assert_platform_admin();
  delete from ciam.group_members m where m.group_id = access_remove_group_member.group_id and m.user_id = member_id;
end $$;

create or replace function public.access_set_group_rule(group_id uuid, app_id text, effect text, role text default 'member') returns void
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform ciam.assert_platform_admin();
  perform ciam.assert_role(role);
  insert into ciam.group_app_access as r (group_id, app_id, effect, role) values (group_id, app_id, effect, role)
  on conflict (group_id, app_id) do update set effect = excluded.effect, role = excluded.role;
end $$;

create or replace function public.access_remove_group_rule(group_id uuid, app_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform ciam.assert_platform_admin();
  delete from ciam.group_app_access r where r.group_id = access_remove_group_rule.group_id and r.app_id = access_remove_group_rule.app_id;
end $$;

-- Users: resolved access (what their next token will say) and their own rules.
create or replace function public.access_list_users() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform ciam.assert_platform_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'email', p.email, 'name', p.name,
      'access', ciam.resolve_access(p.id),
      'rules', coalesce((select jsonb_agg(jsonb_build_object('app_id', r.app_id, 'effect', r.effect, 'role', r.role, 'expires_at', r.expires_at) order by r.app_id)
                           from ciam.user_app_access r where r.user_id = p.id), '[]'::jsonb)
    ) order by p.email) from public.profiles p), '[]'::jsonb);
end $$;

create or replace function public.access_set_user_rule(user_id uuid, app_id text, effect text, role text default 'member', expires_at timestamptz default null) returns void
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform ciam.assert_platform_admin();
  perform ciam.assert_role(role);
  insert into ciam.user_app_access as r (user_id, app_id, effect, role, expires_at) values (user_id, app_id, effect, role, expires_at)
  on conflict (user_id, app_id) do update set effect = excluded.effect, role = excluded.role, expires_at = excluded.expires_at;
end $$;

create or replace function public.access_remove_user_rule(user_id uuid, app_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform ciam.assert_platform_admin();
  delete from ciam.user_app_access r where r.user_id = access_remove_user_rule.user_id and r.app_id = access_remove_user_rule.app_id;
end $$;

-- Domains. Verification is manual: create the TXT record, then confirm it here. No DNS lookup from SQL.
create or replace function public.access_list_domains() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform ciam.assert_platform_admin();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'hostname', d.hostname, 'app_id', d.app_id, 'kind', d.kind, 'verified_at', d.verified_at,
      'txt_name', '_platform-verify.' || d.hostname, 'txt_value', d.verify_token) order by d.hostname)
    from ciam.app_domains d), '[]'::jsonb);
end $$;

create or replace function public.access_add_domain(host text, app text default null, domain_kind text default 'app') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare h text := lower(btrim(host)); tok text;
begin
  perform ciam.assert_platform_admin();
  if h !~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' then
    raise exception 'invalid_hostname' using errcode = '22023';
  end if;
  insert into ciam.app_domains (hostname, app_id, kind) values (h, app, domain_kind)
  returning verify_token into tok;
  return jsonb_build_object('hostname', h, 'txt_name', '_platform-verify.' || h, 'txt_value', tok);
end $$;

create or replace function public.access_mark_domain_verified(host text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform ciam.assert_platform_admin();
  update ciam.app_domains set verified_at = now() where hostname = lower(btrim(host));
  if not found then raise exception 'unknown_domain' using errcode = '22023'; end if;
end $$;

-- Grants: authenticated only. The assert inside refuses everyone without the platform admin role.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname like 'access\_%' loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
