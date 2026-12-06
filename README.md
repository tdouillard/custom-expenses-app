# Expenses & reimbursements

Split shared expenses with friends and family, with a dedicated board for gift exchanges.

Static site ([Alpine.js](https://alpinejs.dev), ES modules, no build step) on GitHub Pages, with storage and sign-in on [Supabase](https://supabase.com). Live: https://expenses.tdouillard.fr

![Events](docs/dashboard.png)

## Features

- **Events first**: every event with its total, your share, your balance and what is still open.
- **Gift exchanges**: one card per recipient with each gift, paid or not, and its delivery step (To order → Ordered → Received → Given).
- **Quick add**: amount, label, event, payer and split chips; the rest is under "More options".
- **Balances** per event and overall, with suggested payments you can record in one tap.
- **Payments** (reimbursements), **activity** feed, and a text summary to paste in Signal, WhatsApp or Discord.
- **English, French, German**, light and dark themes.

| Gifts board | Balances |
|---|---|
| ![Gifts](docs/gifts.png) | ![Balances](docs/balances.png) |

## What each person sees

- **You never see a gift meant for you.** Admins included.
- You only see expenses you paid or take part in, and payments where you are the payer or the receiver.
- Other members' balances are computed from what you can see, so they are a partial view (the app says so).
- Your account must be linked to a member (Manage → Members). Until then you see nothing, and the app tells you.

This is enforced by row security in the database (`supabase/schema.sql`), not only in the page. The client filter (`visibleTo`) is a second layer.

## Quick start

1. `.env` (copy `.env.example`): `SUPABASE_URL`, the publishable key, `SUPABASE_DB_PASSWORD`.
2. Apply the platform schema to the same Supabase project (see [Platform](#platform)) and enable its access-token hook.
3. In the Supabase API settings, add `expenses` to *Exposed schemas*.
4. `npm install`, `npm run config` (writes the public `config.js`), `npm run db:setup` (applies `supabase/schema.sql`).
5. `npm start`, then open http://localhost:3003.

`db:setup` is idempotent; run it again after every schema change. `npm run db:backup` takes a snapshot first. The database password stays in local scripts and is never sent to the browser.

## Platform

The app shares one Supabase project with other apps. The platform owns identity and access (schema `ciam`, shared `profiles`, `has_app()`), this repo owns schema `expenses` (`members`, `events`, `event_access`, `expenses`, `settlements`).

- A user needs an `expenses` key in the `app_access` claim of their token (`member` or `admin`). Without it the app shows *No access to Expenses*.
- New accounts have no access until added to a group or given a rule in the **Access** section (platform admins only).
- Each event is visible to the users granted access to it; its author has access automatically. Admins manage access and events in the **Administration** tab.
- Admin-only SQL functions: `rename_member()` (renames a member everywhere, hidden rows included) and `usage_counts()` (true counts for delete confirmations).

## Sign-in

Sign-in goes through the **Hub** (OAuth with PKCE, with the Hub kit). Signed-out visitors see *Sign in with your account*; it sends them to the Hub and brings them back to the page they asked for. Signing out ends the session here, then the browser goes to the Hub's sign-out page, shows the Hub sign-in card, and comes back here after sign-in. It never goes to the Hub home.

Accounts, passwords, photos, language on the account and sign-out everywhere are managed on the Hub's account page (the *Settings* item of the user menu). The app only reads its access from the token.

- `EXPENSES_OAUTH_CLIENT_ID` in `.env` is this app's client id on the Hub. It is required: without it nobody can sign in.
- **Redirect URIs** to register on the Hub client: `https://expenses.tdouillard.fr/auth/callback.html` and `http://localhost:3003/auth/callback.html`.
- **Hub kit**: `vendor/hub-kit/` is a copy of the `kit/` folder of the Hub repository (release `kit-v0.2.0`). `npm install` fetches the `hub` package and `npm run vendor` copies it, with `auth/callback.html` (the kit's callback page). Commit both after an update. Access is `app_access.expenses` in the token.
- Supabase: add the site URL as *Site URL* and *Redirect URL* (Authentication → URL Configuration), and disable *Allow new users to sign up* to block sign-ups through the API.

Code: `src/stores/auth.js` (the sign-in state the components use) and `src/core/access.js`.

## Project layout

| Path | Content |
|---|---|
| `index.html` | page shell, assembles components with `data-include` |
| `src/components/<name>/` | one folder per component (`.html`, `.js`, `.css`) |
| `src/core/` | pure logic: balances, gifts, visibility, CSV, i18n (no DOM) |
| `src/stores/`, `src/services/` | Alpine stores, repository (data calls through the Hub kit client) |
| `vendor/hub-kit/`, `auth/callback.html` | Hub kit (sign-in, session, access) and its callback page, copied by `npm run vendor` |
| `src/i18n/` | `en.js` (reference), `fr.js`, `de.js` |
| `vendor/pebble/` | Pebble design system CSS |
| `supabase/schema.sql` | tables, RLS, functions; idempotent |

Add a language by copying `src/i18n/en.js` and registering it in `src/core/i18n.js`. Missing keys fall back to English. CSV import accepts French, English and German headers.

## Upgrading

Run `npm run db:backup` then `npm run db:setup`. The schema file contains every migration (tables moved to schema `expenses`, `events.type`, `created_by`, visibility policies). Link every user to a member afterwards.

Old data keeps working: former order statuses become delivery steps when loaded, and payments without an event only count in the overall balances.

## Tests

- `npm test`: unit tests.
- `npm run test:e2e`: Playwright with a simulated Supabase (first time: `npx playwright install chromium`).
- `npm run test:all`: both.
