-- Copy of platform/supabase/ciam.sql (infra PLAN.md phases 4-7), used by tests/db/migration.test.js.
-- Refresh this copy when the platform file changes. Do not edit it here.
-- Core identity schema for project A (PLAN.md phase 4). Re-runnable: every statement is idempotent.
-- Applied by scripts/setup-db.js inside one transaction. Do not add begin/commit here.

create schema if not exists ciam;

create table if not exists ciam.apps (
  id text primary key,                       -- 'expenses', 'library', 'platform'
  name text not null,
  default_access text not null default 'deny' check (default_access in ('allow','deny')),
  default_role text not null default 'member'
);

create table if not exists ciam.app_domains (
  hostname text primary key,
  app_id text references ciam.apps(id) on delete cascade,  -- null = the Auth API host
  kind text not null check (kind in ('app','auth')),
  -- 64 hex characters from two gen_random_uuid() calls. Not gen_random_bytes(): that lives in
  -- pgcrypto, which Supabase installs in schema "extensions", so it would depend on search_path.
  -- gen_random_uuid() is built in since Postgres 13 and uses the same secure random source.
  verify_token text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  verified_at timestamptz
);

create table if not exists ciam.groups (id uuid primary key default gen_random_uuid(), name text unique not null);

create table if not exists ciam.group_members (
  group_id uuid references ciam.groups(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  primary key (group_id, user_id)
);

create table if not exists ciam.group_app_access (
  group_id uuid references ciam.groups(id) on delete cascade,
  app_id text references ciam.apps(id) on delete cascade,
  effect text not null check (effect in ('allow','deny')),
  role text not null default 'member',
  primary key (group_id, app_id)
);

create table if not exists ciam.user_app_access (
  user_id uuid references auth.users(id) on delete cascade,
  app_id text references ciam.apps(id) on delete cascade,
  effect text not null check (effect in ('allow','deny')),
  role text not null default 'member',
  expires_at timestamptz,
  primary key (user_id, app_id)
);

-- Returns {"library":"member","expenses":"admin"} for one user.
-- Order: user rule, then group rules (any deny wins), then the app default. No match = no access.
create or replace function ciam.resolve_access(uid uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  u record;
  g_deny boolean;
  g_rank int;
  result jsonb := '{}'::jsonb;
begin
  for a in select * from ciam.apps loop
    -- 1. user rule (not expired)
    select x.effect, x.role into u from ciam.user_app_access x
     where x.user_id = uid and x.app_id = a.id and (x.expires_at is null or x.expires_at > now());
    if found then
      if u.effect = 'allow' then result := result || jsonb_build_object(a.id, u.role); end if;
      continue;
    end if;

    -- 2. group rules: a deny in any group wins, otherwise the highest allowed role
    select bool_or(g.effect = 'deny'),
           max(case g.role when 'admin' then 2 else 1 end) filter (where g.effect = 'allow')
      into g_deny, g_rank
      from ciam.group_app_access g join ciam.group_members m on m.group_id = g.group_id
     where m.user_id = uid and g.app_id = a.id;
    if g_deny then continue; end if;
    if g_rank is not null then
      result := result || jsonb_build_object(a.id, case g_rank when 2 then 'admin' else 'member' end);
      continue;
    end if;

    -- 3. app default
    if a.default_access = 'allow' then result := result || jsonb_build_object(a.id, a.default_role); end if;
  end loop;
  return result;
end $$;

-- Supabase Custom Access Token Hook (Authentication → Hooks). Kept in public: the dashboard lists hooks from there.
create or replace function public.custom_access_token_hook(event jsonb) returns jsonb
language plpgsql stable as $$
begin
  return jsonb_set(event, '{claims,app_access}',
                   ciam.resolve_access((event ->> 'user_id')::uuid));
end $$;

grant usage on schema ciam to supabase_auth_admin;
grant execute on function public.custom_access_token_hook(jsonb), ciam.resolve_access(uuid) to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from authenticated, anon, public;
-- resolve_access is security definer and takes any uid: only the auth hook may call it.
revoke execute on function ciam.resolve_access(uuid) from public, anon, authenticated;
revoke all on all tables in schema ciam from anon, authenticated;

-- Used by RLS in every app schema.
create or replace function public.has_app(app text) returns boolean
language sql stable as $$ select coalesce((auth.jwt() -> 'app_access') ? app, false) $$;
create or replace function public.app_role(app text) returns text
language sql stable as $$ select auth.jwt() -> 'app_access' ->> app $$;

insert into ciam.apps (id, name, default_access) values
  ('library', 'Library', 'allow'),
  ('expenses', 'Expenses', 'deny'),
  ('platform', 'Platform admin', 'deny')
on conflict (id) do nothing;
