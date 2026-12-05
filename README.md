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
- `supabase/schema.sql`: shared tables (`profiles`, `members`, `events`, `event_access`, `expenses`, `settlements`) + RLS.
- No HTML in the JS; no build step.

## Languages

- The interface is in **English** by default.
- Pick **French** or **German** from the language selector in the user menu (top right), or on the sign-in page.
- The choice is remembered on the device. When signed in, it is also saved to your account profile and applies on your other devices.
- Dates and amounts follow the selected language (for example `€12.50`, `12 May 2024`, `12,50 €`, `12. Mai 2024`).
- Text in templates uses `x-text="$t('key')"`; in JavaScript, use `t('key', { name })` from `src/core/i18n.js`. Missing keys fall back to English.
- CSV import accepts column headers in French, English and German (`Cadeau`/`Gift`/`Bezeichnung`, `Montant`/`Amount`/`Betrag`, and so on).

## Setup

1. Create `.env` (see `.env.example`) with `SUPABASE_URL`, the publishable key and `SUPABASE_DB_PASSWORD`.
2. `npm install`
3. `npm run config`: generates `config.js` (URL + publishable key only, committed).
4. `npm run db:setup`: applies `supabase/schema.sql`.
5. `npm start`, then open http://localhost:3003.

The database password is only used by the local scripts; it is never sent to the browser or committed.

To import existing data (the account must already exist): `npm run db:import -- <email> [state.json]`.

## Upgrading an existing database

This version adds an event **type** (`regular` or `gifts`). Run `npm run db:setup` once before deploying: it adds the `events.type` column (default `regular`). Other changes need no migration:

- Expenses: the former order status becomes a delivery step when loaded (waiting → Ordered, sent → Received, "not needed" → Received for gifts, nothing otherwise) and expenses get an optional date. They are saved in the new shape the next time they change.
- Payments (settlements) can carry an `event` and a `note`; payments without an event only count in the overall balances.

To turn an event into a gift exchange: **Manage events** → edit the event → Type: *Gift exchange*, and list the people receiving gifts.

## Shared access and administration

- Each event (and its expenses) is only visible to users who were granted access; administrators see everything. The author of an event automatically has access to it.
- Members and reimbursements are shared by all signed-in users.
- The **Administration** tab (visible to administrators) manages roles, access per event, and lets you create / rename / delete events.
- First administrator: in the Supabase SQL editor, run `update public.profiles set is_admin = true where email = '<email>';`.
- Migration: running `npm run db:setup` once migrates the old `app_state` rows (their owners become administrators). The `app_state` table is no longer used and can be dropped afterwards.

## Authentication

The app only offers sign-in: accounts are created directly in Supabase (Authentication → Users → Add user). To prevent any sign-up through the API, also disable *Allow new users to sign up* in Supabase → Authentication → Sign In / Providers → Email.

In Supabase → Authentication → URL Configuration, add the GitHub Pages site URL as *Site URL* / *Redirect URL*.

## Tests

- `npm test`: unit tests (`node --test`).
- `npm run test:e2e`: Playwright (simulated Supabase). First time: `npx playwright install chromium`.
