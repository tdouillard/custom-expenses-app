-- Expense-split data model, in schema `expenses` (PLAN.md phase 5). Shared project: the platform schema (infra repo:
-- supabase/ciam.sql, then shared.sql) must be applied first. Sign-in and app access come from the token claim `app_access`
-- (public.has_app / public.app_role, defined there).
-- Safe to run several times. Tables that still live in `public` are moved into `expenses` once, keeping their rows,
-- indexes, constraints, policies and triggers.

-- 0. Guard: fail early with a clear message when the platform schema is missing.
do $$
begin
  if to_regprocedure('public.has_app(text)') is null or to_regprocedure('public.app_role(text)') is null
     or to_regclass('ciam.user_app_access') is null then
    raise exception 'apply the platform identity schema first (supabase/ciam.sql): public.has_app(text) does not exist';
  end if;
  if to_regclass('public.profiles') is null or to_regprocedure('public.delete_my_account()') is null
     or pg_get_functiondef(to_regprocedure('public.delete_my_account()')) not like '%ciam.resolve_access%' then
    raise exception 'apply the platform shared schema first (supabase/shared.sql): public.profiles / delete_my_account() are missing';
  end if;
end $$;

create schema if not exists expenses;

-- 1. public.profiles, handle_new_user, the avatars bucket and delete_my_account() are owned by the platform (shared.sql).

-- 2. Move the app tables out of public (only the ones that still exist there).
do $$
declare t text;
begin
  foreach t in array array['members', 'events', 'event_access', 'expenses', 'settlements'] loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I set schema expenses', t);
    end if;
  end loop;
end $$;

-- 3. Tables (on a fresh database they are created here; on an existing one these are no-ops).
create table if not exists expenses.members (
  name text primary key,
  created_at timestamptz not null default now()
);
-- A member can be linked to the user it stands for (at most one member per user).
alter table expenses.members add column if not exists user_id uuid references auth.users (id) on delete set null;
create unique index if not exists members_user_idx on expenses.members (user_id) where user_id is not null;

create table if not exists expenses.events (
  id text primary key,
  name text not null,
  date text not null default '',
  recipients jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
-- Event type: 'regular', 'gifts' for a gift exchange, or 'anniversary' for a dedicated anniversary view.
alter table expenses.events add column if not exists type text not null default 'regular';
do $$ begin
  alter table expenses.events add constraint events_type_check check (type in ('regular', 'gifts', 'anniversary'));
exception when duplicate_object then null; end $$;

create table if not exists expenses.event_access (
  event_id text not null references expenses.events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (event_id, user_id)
);
create index if not exists event_access_user_idx on expenses.event_access (user_id);

create table if not exists expenses.expenses (
  id text primary key,
  event_id text not null references expenses.events (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists expenses_event_idx on expenses.expenses (event_id);
-- Who wrote the row: its creator still sees it when they take no part in it (see expenses.sees_expense).
alter table expenses.expenses add column if not exists created_by uuid references auth.users (id) on delete set null default auth.uid();

create table if not exists expenses.settlements (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 4. Drop the policies of the tables this file owns (recreated below), then the triggers and the old public functions
--    they used. Policies go first because they depend on the functions. (The policies of public.profiles are
--    recreated by the platform's shared.sql, which therefore runs before this file.)
do $$
declare p record;
begin
  for p in select schemaname, tablename, policyname from pg_policies
           where schemaname = 'expenses' and tablename in ('members', 'events', 'event_access', 'expenses', 'settlements') loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;

drop trigger if exists events_grant_creator on expenses.events;
drop trigger if exists expenses_touch on expenses.expenses;

drop function if exists public.is_admin();
drop function if exists public.has_event_access(text);
drop function if exists public.grant_creator_access();
drop function if exists public.touch_updated_at();
drop function if exists public.user_directory();
drop function if exists public.import_state(uuid, jsonb);

-- 5. Helpers in schema expenses.
-- Administrator of this app: the token says so (app_access.expenses = 'admin'). No table lookup needed.
create or replace function expenses.is_admin() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(public.app_role('expenses') = 'admin', false)
$$;

-- security definer so policies can read event_access without recursion.
create or replace function expenses.has_event_access(eid text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.has_app('expenses') and (expenses.is_admin() or exists (
    select 1 from expenses.event_access a where a.event_id = eid and a.user_id = (select auth.uid())))
$$;

-- The creator of an event can always open it.
create or replace function expenses.grant_creator_access() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null then
    insert into expenses.event_access (event_id, user_id) values (new.id, (select auth.uid())) on conflict do nothing;
  end if;
  return new;
end $$;

create or replace function expenses.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- The member linked to the signed-in user (null when the user is not linked to a member).
create or replace function expenses.my_member() returns text
language sql stable security definer set search_path = '' as $$
  select m.name from expenses.members m where m.user_id = (select auth.uid()) limit 1
$$;

-- An expense is visible when its recipient is not the signed-in member (a gift is never shown to the person it is for),
-- and the member paid for it, takes part in its split (an amount above 0), or created it.
create or replace function expenses.sees_expense(data jsonb, creator uuid) returns boolean
language sql stable set search_path = '' as $$
  select expenses.my_member() is not null
    and (data->>'recipient') is distinct from expenses.my_member()
    and (data->>'paidBy' = expenses.my_member()
      or coalesce((data->'split'->>expenses.my_member())::numeric, 0) > 0
      or creator = (select auth.uid()))
$$;

-- A payment is visible to the two members it goes between.
create or replace function expenses.sees_settlement(data jsonb) returns boolean
language sql stable set search_path = '' as $$
  select expenses.my_member() is not null and expenses.my_member() in (data->>'from', data->>'to')
$$;

-- Users a member can be linked to: id and name for everyone, email for administrators only.
-- Only users whose resolved access includes `expenses` are listed. ciam.resolve_access is revoked from every API role,
-- so this function must keep running as its owner (postgres, the role that applies this file), which keeps EXECUTE.
-- Do not change the owner of this function.
create or replace function expenses.user_directory()
returns table (id uuid, name text, email text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, case when expenses.is_admin() then p.email end
  from public.profiles p
  where public.has_app('expenses') and (ciam.resolve_access(p.id) ? 'expenses')
  order by p.name, p.email
$$;

-- 6. Triggers on the moved tables.
create trigger events_grant_creator after insert on expenses.events
  for each row execute function expenses.grant_creator_access();

create trigger expenses_touch before update on expenses.expenses
  for each row execute function expenses.touch_updated_at();

-- 7. Row Level Security. Every policy starts with public.has_app('expenses'): no token claim, no access.
alter table expenses.members enable row level security;
alter table expenses.events enable row level security;
alter table expenses.event_access enable row level security;
alter table expenses.expenses enable row level security;
alter table expenses.settlements enable row level security;

create policy "members: all" on expenses.members for all to authenticated
  using (public.has_app('expenses')) with check (public.has_app('expenses'));
create policy "settlements: select" on expenses.settlements for select to authenticated
  using (public.has_app('expenses') and expenses.sees_settlement(data));
create policy "settlements: insert" on expenses.settlements for insert to authenticated
  with check (public.has_app('expenses'));
create policy "settlements: update" on expenses.settlements for update to authenticated
  using (public.has_app('expenses') and expenses.sees_settlement(data)) with check (public.has_app('expenses'));
create policy "settlements: delete" on expenses.settlements for delete to authenticated
  using (public.has_app('expenses') and expenses.sees_settlement(data));

create policy "events: select" on expenses.events for select to authenticated
  using (public.has_app('expenses') and expenses.has_event_access(id));
create policy "events: insert" on expenses.events for insert to authenticated
  with check (public.has_app('expenses'));
create policy "events: update" on expenses.events for update to authenticated
  using (public.has_app('expenses') and expenses.has_event_access(id))
  with check (public.has_app('expenses') and expenses.has_event_access(id));
create policy "events: delete" on expenses.events for delete to authenticated
  using (public.has_app('expenses') and expenses.has_event_access(id));

create policy "access: read own or admin" on expenses.event_access for select to authenticated
  using (public.has_app('expenses') and (user_id = (select auth.uid()) or expenses.is_admin()));
create policy "access: admin insert" on expenses.event_access for insert to authenticated
  with check (public.has_app('expenses') and expenses.is_admin());
create policy "access: admin delete" on expenses.event_access for delete to authenticated
  using (public.has_app('expenses') and expenses.is_admin());

-- Reading is narrower than writing: a row is read only when expenses.sees_expense says so (gifts for the signed-in member
-- stay hidden, and balances only count what the member takes part in). Inserts are not checked against that rule, so
-- a user can still record a gift for themselves; it just disappears from their view.
create policy "expenses: select" on expenses.expenses for select to authenticated
  using (public.has_app('expenses') and expenses.has_event_access(event_id) and expenses.sees_expense(data, created_by));
create policy "expenses: insert" on expenses.expenses for insert to authenticated
  with check (public.has_app('expenses') and expenses.has_event_access(event_id));
create policy "expenses: update" on expenses.expenses for update to authenticated
  using (public.has_app('expenses') and expenses.has_event_access(event_id) and expenses.sees_expense(data, created_by))
  with check (public.has_app('expenses') and expenses.has_event_access(event_id));
create policy "expenses: delete" on expenses.expenses for delete to authenticated
  using (public.has_app('expenses') and expenses.has_event_access(event_id) and expenses.sees_expense(data, created_by));

-- 8. Grants. Anonymous callers get nothing from this schema.
revoke all on schema expenses from public, anon;
grant usage on schema expenses to authenticated;

revoke all on expenses.members, expenses.events, expenses.event_access, expenses.expenses, expenses.settlements from anon;
grant select, insert, update, delete on expenses.members, expenses.events, expenses.event_access, expenses.expenses, expenses.settlements to authenticated;

revoke all on function expenses.is_admin(), expenses.has_event_access(text), expenses.user_directory() from public, anon;
grant execute on function expenses.is_admin(), expenses.has_event_access(text), expenses.user_directory() to authenticated;
revoke all on function expenses.my_member(), expenses.sees_expense(jsonb, uuid), expenses.sees_settlement(jsonb) from public, anon;
grant execute on function expenses.my_member(), expenses.sees_expense(jsonb, uuid), expenses.sees_settlement(jsonb) to authenticated;

-- Keep-alive: free Supabase projects pause after 7 days without activity.
-- .github/workflows/keepalive.yml calls this every 2 days with the publishable key. It only updates one row.
create table if not exists public.keepalive (
  id int primary key default 1 check (id = 1),
  pinged_at timestamptz not null default now()
);
insert into public.keepalive (id) values (1) on conflict (id) do nothing;
alter table public.keepalive enable row level security;
revoke all on public.keepalive from anon, authenticated;

create or replace function public.keepalive() returns timestamptz
language sql volatile security definer set search_path = '' as $$
  update public.keepalive set pinged_at = now() where id = 1 returning pinged_at
$$;
revoke all on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, authenticated;

-- 10. Cleanup of leftovers (safe to run repeatedly).
-- The old single-table store is gone; the app now uses the tables of schema expenses.
drop table if exists public.app_state cascade;
drop function if exists public.touch_app_state() cascade;

-- Keep the three latest in-database snapshots (the platform backup workflow holds the long-term copies).
do $$
begin
  if to_regclass('backups.snapshots') is not null then
    delete from backups.snapshots where id not in (select id from backups.snapshots order by created_at desc limit 3);
  end if;
end $$;
