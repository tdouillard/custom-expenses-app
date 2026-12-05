-- Rollback of the move to schema `expenses` (PLAN.md phase 5). Brings the tables back to `public`, recreates the
-- functions and policies the previous front-end relies on (public.is_admin() reads profiles.is_admin), so that version works again.
-- Run it once, in the SQL editor, as one transaction. Re-running it is harmless.
--
-- Admin flags: profiles.is_admin was not maintained after the move. Here every user with an `admin` rule for `expenses`
-- in ciam.user_app_access is flagged. Nobody is un-flagged, so review profiles.is_admin afterwards.
-- The platform schema (ciam) stays in place. The public delete_my_account() keeps its new version (it works for both fronts).

-- 1. Administrators, so the old is_admin() sees them.
update public.profiles p set is_admin = true
 where exists (select 1 from ciam.user_app_access a
                where a.user_id = p.id and a.app_id = 'expenses' and a.role = 'admin' and a.effect = 'allow');

-- 2. Policies of every table involved, then the triggers and functions of the expenses schema.
do $$
declare p record;
begin
  for p in select schemaname, tablename, policyname from pg_policies
           where (schemaname = 'public' and tablename = 'profiles')
              or (schemaname in ('public', 'expenses') and tablename in ('members', 'events', 'event_access', 'expenses', 'settlements')) loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;

-- 3. Move the tables back to public (only those still in expenses).
do $$
declare t text;
begin
  foreach t in array array['members', 'events', 'event_access', 'expenses', 'settlements'] loop
    if to_regclass('expenses.' || t) is not null and to_regclass('public.' || t) is null then
      execute format('alter table expenses.%I set schema public', t);
    end if;
  end loop;
end $$;

drop trigger if exists events_grant_creator on public.events;
drop trigger if exists expenses_touch on public.expenses;

drop function if exists expenses.user_directory();
drop function if exists expenses.has_event_access(text);
drop function if exists expenses.is_admin();
drop function if exists expenses.grant_creator_access();
drop function if exists expenses.touch_updated_at();

-- 4. The previous public functions, as they were before the move.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = (select auth.uid())), false)
$$;

create or replace function public.has_event_access(eid text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or exists (
    select 1 from public.event_access a where a.event_id = eid and a.user_id = (select auth.uid()))
$$;

create or replace function public.grant_creator_access() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null then
    insert into public.event_access (event_id, user_id) values (new.id, (select auth.uid())) on conflict do nothing;
  end if;
  return new;
end $$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

create or replace function public.user_directory()
returns table (id uuid, name text, email text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, case when public.is_admin() then p.email end
  from public.profiles p
  order by p.name, p.email
$$;

create trigger events_grant_creator after insert on public.events
  for each row execute function public.grant_creator_access();

create trigger expenses_touch before update on public.expenses
  for each row execute function public.touch_updated_at();

-- 5. Row Level Security, as before the move.
alter table public.profiles enable row level security;
alter table public.members enable row level security;
alter table public.events enable row level security;
alter table public.event_access enable row level security;
alter table public.expenses enable row level security;
alter table public.settlements enable row level security;

create policy "profiles: self or admin" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_admin());
create policy "profiles: admin update" on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "members: all" on public.members for all to authenticated using (true) with check (true);
create policy "settlements: all" on public.settlements for all to authenticated using (true) with check (true);

create policy "events: select" on public.events for select to authenticated using (public.has_event_access(id));
create policy "events: insert" on public.events for insert to authenticated with check (true);
create policy "events: update" on public.events for update to authenticated
  using (public.has_event_access(id)) with check (public.has_event_access(id));
create policy "events: delete" on public.events for delete to authenticated using (public.has_event_access(id));

create policy "access: read own or admin" on public.event_access for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());
create policy "access: admin insert" on public.event_access for insert to authenticated with check (public.is_admin());
create policy "access: admin delete" on public.event_access for delete to authenticated using (public.is_admin());

create policy "expenses: all" on public.expenses for all to authenticated
  using (public.has_event_access(event_id)) with check (public.has_event_access(event_id));

-- 6. Grants, as before the move.
revoke all on public.profiles, public.members, public.events, public.event_access, public.expenses, public.settlements from anon;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.members, public.events, public.event_access, public.expenses, public.settlements to authenticated;

revoke all on function public.user_directory() from public, anon;
grant execute on function public.user_directory() to authenticated;
