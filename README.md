# Expenses & reimbursements

Shared expense splitting app: static (GitHub Pages), [Alpine.js](https://alpinejs.dev) + ES modules, storage and authentication with [Supabase](https://supabase.com) (OrioleDB).

Site: https://tdouillard.github.io/custom-expenses-app/ (branch `dev`, folder `/`).

## Overview

![Dashboard](docs/dashboard.png)

**Main features:**
- 🗓️ **Events first**: the home page lists every event with its total, your share, your balance and what is still open
- 🎁 **Gift exchanges** (Christmas, birthdays): a Gifts board per event shows every recipient, their gifts, paid or not, and the delivery step (To order → Ordered → Received → Given), with one-tap updates
- ➕ **Quick add**: a short sheet (amount, label, event, date, who paid, split chips); everything else under "More options"
- 📊 **Balances per event and overall**, with suggested payments you can record in one tap
- 💸 **Payments** (reimbursements) with a date, an optional event and a note; they can be edited and deleted
- 🕒 **Activity**: every expense and payment by day, filterable by event and person
- 📤 **Sharing**: copy a summary to paste into Signal, WhatsApp, Discord…
- 🔐 **Fine-grained access**: each event can be shared with specific users
- 🌐 **Languages**: English (default), French and German · 🌓 light and dark themes

## Structure

- `index.html`: the page, assembles the components (`data-include`) inside the Pebble app shell (side menu on desktop, tab bar on phones).
- `vendor/pebble/`: CSS of the Pebble design system, copied from `shared-style-lib/pebble/src/css` (copy it again to update it). `styles/base.css` maps the older pages' variables to Pebble tokens.
- `src/components/<name>/`: one folder per component (`.html`, `.js`, `.css`).
- `src/core/`: pure logic (calculations, filters, CSV, forms, translation helper `i18n.js`), no DOM.
- `src/i18n/`: translation dictionaries (`en.js`, `fr.js`, `de.js`). English is the reference; add a language by copying `en.js` and registering it in `src/core/i18n.js`.
- `src/config/`: table columns and collections (members, events), which drive the generic rendering. Labels are translation keys.
- `src/services/`: Supabase client (fetch) and state repository.
- `src/stores/`: Alpine stores (auth, data, admin, i18n).
- `supabase/schema.sql`: the app tables (`members`, `events`, `event_access`, `expenses`, `settlements`) in schema `expenses`, with RLS. `profiles` stays in `public` (shared by every app). Needs the platform identity schema (`ciam.sql`, see [Setup](#setup)).
- `supabase/seed-expenses-access.sql`, `supabase/rollback-expenses-schema.sql`: one-off cut-over and rollback scripts (see [Upgrading](#upgrading-an-existing-database)). `supabase/backup.sql`: in-database snapshots.
- No HTML in the JS; no build step.

## Languages

- The interface is in **English** by default.
- Pick **French** or **German** from the language selector in the user menu (top right), or on the sign-in page.
- The choice is remembered on the device. When signed in, it is also saved to your account profile and applies on your other devices.
- Dates and amounts follow the selected language (for example `€12.50`, `12 May 2024`, `12,50 €`, `12. Mai 2024`).
- Text in templates uses `x-text="$t('key')"`; in JavaScript, use `t('key', { name })` from `src/core/i18n.js`. Missing keys fall back to English.
- CSV import accepts column headers in French, English and German (`Cadeau`/`Gift`/`Bezeichnung`, `Montant`/`Amount`/`Betrag`, and so on).

## One Supabase project, several apps

This app lives in the **shared Supabase project** ("project A") together with libray-app, and the project holds the platform itself:

| Where | What |
|---|---|
| schema `expenses` | this app's tables (RLS requires `app_access.expenses`) |
| schema `library` | libray-app's tables |
| schema `ciam` (not exposed to the API) | apps, groups, per-user rules, domains, `resolve_access()` and the token hook |
| `public` | shared `profiles`, `delete_my_account()`, the `avatars` bucket, the access-admin RPCs (`access_*`), `has_app()` / `app_role()` |

Access rule, evaluated when a token is issued: a user rule (allow or deny, optional expiry) wins; otherwise group rules (any deny wins, else the highest role); otherwise the app's default. The result is the `app_access` claim of the token, for example `{"expenses":"admin","library":"member"}`. Changes reach a user at their next token refresh (15 minutes with the recommended JWT expiry).

**Platform prerequisite.** The platform repo (`infra/`, to become the private `platform` repo) owns `ciam.sql`, `shared.sql` and `admin.sql`. `npm run db:setup` there applies them in that order. `supabase/schema.sql` of this repo refuses to run until they are in place.

## Setup

1. Create `.env` (see `.env.example`) with `SUPABASE_URL`, the publishable key and `SUPABASE_DB_PASSWORD`.
2. Apply the platform schema to the same Supabase project (`npm run db:setup` in the platform repo: `ciam.sql`, `shared.sql`, `admin.sql`), and enable its access token hook (Authentication → Hooks → *Customize Access Token*). This repo's `db:setup` refuses to run without it.
3. In the Supabase API settings, add `expenses` to *Exposed schemas*. Without it the API cannot reach the tables.
4. `npm install`
5. `npm run config`: generates `config.js` (URL + publishable key only, committed).
6. `npm run db:setup`: applies `supabase/schema.sql`.
7. `npm start`, then open http://localhost:3003.

The database password is only used by the local scripts; it is never sent to the browser or committed.

The app reads and writes its tables in schema `expenses` (`Accept-Profile` / `Content-Profile` headers, set once in `src/services/supabase.js`). `profiles`, the RPC `delete_my_account` and the `access_*` RPCs live in `public` (platform-owned), and the client sends them to `public` per call.

## Upgrading an existing database

### Move to schema `expenses` (PLAN.md phase 5)

The tables move from `public` to `expenses` in the same project: rows, indexes, policies and triggers move with them, so nothing is copied. Do the steps in this order; the new front-end and the schema move must go out together, because Pages serves `dev` directly.

1. Platform: `ciam.sql` and `shared.sql` (and `admin.sql`) applied, in that order, right before step 4 (`shared.sql` replaces the old profile policies and `delete_my_account()`), token hook enabled, `expenses` in *Exposed schemas* (see [Setup](#setup)).
2. Backup: run `db.yml` by hand with action `backup-only` (or `npm run db:backup -- pre-schema-move` locally). The merge in step 4 also takes a snapshot before it applies anything.
3. In the Supabase SQL editor, run `supabase/seed-expenses-access.sql`. It puts every current user in the `family` group and gives every current administrator (`profiles.is_admin`) an `admin` rule for `expenses` **and** for `platform` (so they can open the Access section). It is idempotent. Check the group in `ciam` before going on.
4. Merge to `dev`. `db.yml` applies `schema.sql` (the tables move, and the schema's guard refuses to run if step 1 is missing), and Pages publishes the new front-end within a minute or two.
5. Smoke test: events, quick add, gifts, balances and suggested payments, recording and editing a payment, activity filters, sharing, administration (access per event, names), CSV import, languages, avatar. A user without `expenses` in their token should see *No access to Expenses*.
6. Someone who was signed in during the change may still hold a token without `app_access` until it refreshes (within an hour, or sooner after signing out and back in). If they see *No access to Expenses* and should not, ask them to sign out and back in.

**Rollback:** revert the merge on `dev` (the previous front-end comes back), then run `supabase/rollback-expenses-schema.sql` in the SQL editor. It moves the tables back to `public`, restores the previous functions and policies, and sets `profiles.is_admin` for every current administrator. It only promotes: check `profiles.is_admin` afterwards. It is safe to run again. The previous front-end does not check `app_access`, so after the rollback everyone with an account can read what their event access allows, as before the move.

### Event types

This version adds an event **type** (`regular` or `gifts`). Run `npm run db:setup` once before deploying: it adds the `events.type` column (default `regular`). Other changes need no migration:

- Expenses: the former order status becomes a delivery step when loaded (waiting → Ordered, sent → Received, "not needed" → Received for gifts, nothing otherwise) and expenses get an optional date. They are saved in the new shape the next time they change.
- Payments (settlements) can carry an `event` and a `note`; payments without an event only count in the overall balances.

To turn an event into a gift exchange: **Manage events** → edit the event → Type: *Gift exchange*, and list the people receiving gifts.

## Shared access and administration

- Who may use the app is decided by the platform: the access token carries `app_access`, and this app needs an `expenses` key in it (`member` or `admin`). Without it the app shows *No access to Expenses*. The rules live in `ciam.user_app_access` and `ciam.group_app_access`.
- Row security in the database enforces access. The page only decides what to show.
- Each event (and its expenses) is only visible to users who were granted access; administrators (`app_access.expenses = 'admin'`) see everything. The author of an event automatically has access to it.
- Members and reimbursements are shared by all users who have access to the app.
- The **Administration** tab (visible to administrators) manages access per event, and lets you create / rename / delete events.
- Its **Access** section is visible only to platform administrators (`app_access.platform = 'admin'`). It calls the `access_*` RPCs of the platform (each refuses anyone else) to: set an app's default access and role; create / rename / delete groups and add or remove members; set group and per-user rules (allow or deny, role, optional expiry); list domains, add one (it shows the TXT record to create), and mark it verified by hand. After verifying a domain, run the `auth-config` sync in the platform repo. The first platform administrators come from `seed-expenses-access.sql`; later ones are set from this section (user rule `platform` = allow, role admin).
- New accounts have no access to this app until they are granted it: add them to the `family` group (granted `expenses`) in the Access section, or with SQL: `insert into ciam.group_members (group_id, user_id) select g.id, u.id from ciam.groups g, auth.users u where g.name = 'family' and u.email = '<email>' on conflict do nothing;`
- `profiles.is_admin` is kept for rollback only. Nothing reads it any more.

## Authentication

The app only offers sign-in: accounts are created directly in Supabase (Authentication → Users → Add user). To prevent any sign-up through the API, also disable *Allow new users to sign up* in Supabase → Authentication → Sign In / Providers → Email.

In Supabase → Authentication → URL Configuration, add the GitHub Pages site URL as *Site URL* / *Redirect URL*.

## Tests

- `npm test`: unit tests (`node --test`).
- `npm run test:e2e`: Playwright (simulated Supabase). First time: `npx playwright install chromium`.
- `npm run test:db`: the migration and row-security test on a real Postgres (15 or later). It is skipped unless `TEST_DATABASE_URL` is set. It drops and recreates the `public`, `expenses`, `ciam`, `auth`, `storage` and `backups` schemas, so use a throwaway **local** database only, for example `TEST_DATABASE_URL=postgres://postgres@localhost:5432/postgres npm run test:db`. The stubs in `tests/db/` stand in for Supabase's auth and storage.
