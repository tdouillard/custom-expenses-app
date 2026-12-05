-- TEST ONLY. Stand-ins for the parts of Supabase that plain Postgres lacks: API roles, the auth schema
-- (users, sessions, auth.uid / auth.jwt), and the storage schema the avatars section needs.
-- Never run this against a Supabase project. Re-runnable.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then create role supabase_auth_admin nologin; end if;
end $$;

create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text, created_at timestamptz not null default now());
create table if not exists auth.sessions (id uuid primary key, user_id uuid, created_at timestamptz not null default now());

-- Same contract as Supabase: the request claims are in a GUC. nullif() also covers an empty GUC.
create or replace function auth.jwt() returns jsonb
language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;

create or replace function auth.uid() returns uuid
language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;

create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text
);
alter table storage.objects enable row level security;

grant usage on schema public, auth to anon, authenticated;
