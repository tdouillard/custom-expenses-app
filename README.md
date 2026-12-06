# Expenses & reimbursements

Split shared expenses with friends and family, with a dedicated board for gift exchanges. Live: https://expenses.tdouillard.fr

Static site ([Alpine.js](https://alpinejs.dev), ES modules, no build step) on GitHub Pages. Storage and data access on [Supabase](https://supabase.com); sign-in through the [Hub](https://github.com/tdouillard/hub).

![Events](docs/dashboard.png)

| Gifts board | Balances |
|---|---|
| ![Gifts](docs/gifts.png) | ![Balances](docs/balances.png) |

## Features

- **Events first**: every event with its total, your share, your balance and what is still open.
- **Gift exchanges**: one card per recipient, each gift paid or not, with its delivery step (To order → Ordered → Received → Given).
- **Quick add**: amount, label, event, payer and split chips; the rest is under "More options".
- **Balances** per event and overall, with suggested payments you can record in one tap.
- **Payments**, an **activity** feed, and a text summary to paste in Signal, WhatsApp or Discord.
- English, French, German; light and dark themes.

## Who sees what

- You never see a gift meant for you, admins included.
- You only see expenses you paid or take part in, and payments where you are payer or receiver. Other members' balances are therefore a partial view (the app says so).
- Your account must be linked to a member (Manage → Members), otherwise you see nothing.

This is enforced by row-level security in `supabase/schema.sql`; the client filter (`visibleTo`) is a second layer.

## Quick start

1. Copy `.env.example` to `.env`: `SUPABASE_URL`, the publishable key, `SUPABASE_DB_PASSWORD`, `EXPENSES_OAUTH_CLIENT_ID`.
2. Apply the platform schema to the same Supabase project, enable its access-token hook, and add `expenses` to *Settings → API → Exposed schemas*.
3. `npm install`, `npm run config` (writes the public `config.js`), `npm run db:setup` (applies `supabase/schema.sql`).
4. `npm start`, then open http://localhost:3003.

`db:setup` is idempotent: run it again after every schema change, and `npm run db:backup` first when upgrading. The database password stays in local scripts and never reaches the browser.

## Platform and sign-in

The app shares one Supabase project with the other apps. The platform owns identity and access (schema `ciam`, shared `profiles`, `has_app()`); this repo owns schema `expenses` (`members`, `events`, `event_access`, `expenses`, `settlements`).

- **Access**: the token needs an `expenses` key in its `app_access` claim (`member` or `admin`), otherwise the app shows *No access to Expenses*. New accounts get access through a group or a rule in the Hub's access admin. Each event is visible to the users granted access to it; its author always has it.
- **Sign-in**: OAuth 2.1 + PKCE through the Hub kit. Accounts, passwords, photo and language are managed on the Hub's account page; signing out returns to the Hub sign-in card, then back here.
- **Redirect URIs** to register on the Hub client: `https://expenses.tdouillard.fr/auth/callback.html` and `http://localhost:3003/auth/callback.html`.
- **Hub kit**: `vendor/hub-kit/` is a copy of the Hub's `kit/` folder. `npm install` then `npm run vendor` refreshes it (with `auth/callback.html`); commit both. Pebble CSS in `vendor/pebble/` comes from the same flow.
- **Supabase**: set the site URL and redirect URL (Authentication → URL Configuration) and disable *Allow new users to sign up*.

Code: `src/stores/auth.js`, `src/core/access.js`. Admin-only SQL functions: `rename_member()` and `usage_counts()`.

## Layout

| Path | Content |
|---|---|
| `index.html` | page shell, assembles components with `data-include` |
| `src/components/<name>/` | one folder per component (`.html`, `.js`, `.css`) |
| `src/core/` | pure logic: balances, gifts, visibility, CSV, i18n (no DOM) |
| `src/stores/`, `src/services/` | Alpine stores, repository (data calls through the Hub kit client) |
| `src/i18n/` | `en.js` (reference), `fr.js`, `de.js` |
| `vendor/`, `auth/callback.html` | Hub kit and Pebble, copied by `npm run vendor` |
| `supabase/schema.sql` | tables, RLS, functions, migrations; idempotent |

To add a language, copy `src/i18n/en.js` and register it in `src/core/i18n.js`; missing keys fall back to English. CSV import accepts French, English and German headers.

## Tests

```bash
npm test             # unit tests
npm run test:e2e     # Playwright against a simulated Supabase (once: npx playwright install chromium)
npm run test:all     # both
```
