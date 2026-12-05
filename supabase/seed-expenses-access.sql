-- One-off, before the schema move (PLAN.md phase 5): nobody loses access when the tables move to schema `expenses`.
--   * group `family` is allowed on `expenses` (role member);
--   * every user with a profile joins `family`;
--   * every user with profiles.is_admin = true gets an `admin` rule for `expenses` and for `platform` (see the end).
-- Idempotent: every insert is `on conflict do nothing`. Needs the platform schema (ciam.sql) and the token hook enabled,
-- otherwise the new tokens carry no app_access. Run it in the SQL editor, or with `npm run db:setup` after the platform step.

insert into ciam.groups (name) values ('family') on conflict (name) do nothing;

insert into ciam.group_app_access (group_id, app_id, effect, role)
  select g.id, 'expenses', 'allow', 'member' from ciam.groups g where g.name = 'family'
  on conflict (group_id, app_id) do nothing;

insert into ciam.group_members (group_id, user_id)
  select g.id, p.id from ciam.groups g cross join public.profiles p where g.name = 'family'
  on conflict (group_id, user_id) do nothing;

insert into ciam.user_app_access (user_id, app_id, effect, role)
  select p.id, 'expenses', 'allow', 'admin' from public.profiles p where p.is_admin
  on conflict (user_id, app_id) do nothing;

-- Phase 7: whoever administers expenses today also administers the platform (the Access section of the Administration
-- page, app `platform`). Without this nobody could open it. Review the list afterwards: remove the rule for anyone who
-- should not manage access (ciam.user_app_access, app_id = 'platform').
insert into ciam.user_app_access (user_id, app_id, effect, role)
  select p.id, 'platform', 'allow', 'admin' from public.profiles p where p.is_admin
  on conflict (user_id, app_id) do nothing;
