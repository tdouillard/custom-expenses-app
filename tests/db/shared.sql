-- Copy of platform/supabase/shared.sql (infra PLAN.md phases 4-7), used by tests/db/migration.test.js.
-- Refresh this copy when the platform file changes. Do not edit it here.
-- Objects shared by every app, owned by the platform (PLAN.md phase 6). Applied by scripts/setup-db.js after ciam.sql.
-- Re-runnable. Do not add begin/commit here: setup-db.js wraps the files in one transaction.
-- Contents: public.profiles (+ policies), handle_new_user, handle_user_email_change, the `avatars` bucket and its
-- policies, and the single public.delete_my_account() that cleans every app schema.

do $$
begin
  if to_regprocedure('public.has_app(text)') is null or to_regclass('ciam.user_app_access') is null then
    raise exception 'apply supabase/ciam.sql first: public.has_app(text) does not exist';
  end if;
end $$;

-- 1. Shared profile (name, email). is_admin is kept only so the phase 5 rollback (and the previous expense-split
-- front-end) still works: nothing reads it any more.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.profiles add column if not exists name text not null default '';

-- Every new auth user gets a profile.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email) values (new.id, coalesce(new.email, '')) on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

insert into public.profiles (id, email)
  select u.id, coalesce(u.email, '') from auth.users u on conflict (id) do nothing;

-- Keep profiles.email in step when a user confirms an email change.
create or replace function public.handle_user_email_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end $$;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email) execute function public.handle_user_email_change();

-- 2. Row security. Users see their own row; administrators of expenses or of the platform see all.
-- Other users are listed through app functions (expenses.user_directory(): names only, no emails).
alter table public.profiles enable row level security;
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'profiles' loop
    execute format('drop policy %I on public.profiles', p.policyname);
  end loop;
end $$;

create policy "profiles: self or admin" on public.profiles for select to authenticated
  using (id = (select auth.uid())
         or coalesce(public.app_role('expenses') = 'admin' or public.app_role('platform') = 'admin', false));
create policy "profiles: admin update" on public.profiles for update to authenticated
  using (coalesce(public.app_role('expenses') = 'admin' or public.app_role('platform') = 'admin', false))
  with check (coalesce(public.app_role('expenses') = 'admin' or public.app_role('platform') = 'admin', false));

revoke all on public.profiles from anon;
grant select, update on public.profiles to authenticated;

-- 3. Profile photos: private bucket, JPEG only, 2 MB, one file per user at "<user id>/avatar.jpg".
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('avatars', 'avatars', false, 2097152, array['image/jpeg'])
  on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg'];

drop policy if exists "avatars: own read" on storage.objects;
drop policy if exists "avatars: own insert" on storage.objects;
drop policy if exists "avatars: own update" on storage.objects;
drop policy if exists "avatars: own delete" on storage.objects;

create policy "avatars: own read" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');
create policy "avatars: own insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');
create policy "avatars: own update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg')
  with check (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');
create policy "avatars: own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');

-- 4. Deletes the signed-in account. Only allowed shortly after signing in (the session must be under 10 minutes old),
-- and never for the last administrator of `expenses` or of the platform. Administrators are counted from the resolved
-- access (user rules AND group rules, expired and denied rules ignored).
-- Each app schema is cleaned only when it exists. Expenses and reimbursements keep the names they were recorded with.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  sid uuid := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
  app text;
  t text;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from auth.sessions s where s.id = sid and s.created_at > now() - interval '10 minutes') then
    raise exception 'recent_login_required';
  end if;

  foreach app in array array['expenses', 'platform'] loop
    if ciam.resolve_access(uid) ->> app = 'admin'
       and not exists (select 1 from auth.users u where u.id <> uid and ciam.resolve_access(u.id) ->> app = 'admin') then
      raise exception 'last_admin';
    end if;
  end loop;

  if to_regclass('expenses.event_access') is not null then
    execute 'delete from expenses.event_access where user_id = $1' using uid;
  end if;
  if to_regclass('expenses.members') is not null then
    execute 'update expenses.members set user_id = null where user_id = $1' using uid;
  end if;
  foreach t in array array['collection_books', 'collections', 'books', 'scan_logs', 'library_shares'] loop
    if to_regclass('library.' || t) is not null then
      execute format('delete from library.%I where user_id = $1', t) using uid;
    end if;
  end loop;

  -- Best effort: Supabase blocks direct deletes on storage.objects unless this setting is on. A failure here must
  -- not stop the account deletion (the file is then removed by hand or by the Storage API).
  begin
    perform set_config('storage.allow_delete_query', 'true', true);
    delete from storage.objects where bucket_id = 'avatars' and name = uid::text || '/avatar.jpg';
  exception when others then
    null;
  end;

  delete from auth.users where id = uid;
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
