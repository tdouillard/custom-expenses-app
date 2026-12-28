# AGENTS.md

## Commands
- Install: `npm install` (CI uses `npm ci --ignore-scripts`)
- Run: `npm start` (port 3003, `PORT` overrides it)
- Test: `npm test` (unit tests with coverage, writes `lcov.info`; must pass before every commit)
- E2E: `npm run test:e2e` (Playwright, fake Supabase, own server on port 3011; once: `npx playwright install chromium`)
- Lint / format: none configured; follow the style of the surrounding code.
- Public config: `npm run config` (rewrites `config.js` from `.env`)
- Version: `npm run version:write` (writes `src/version.js` from `package.json`; the settings page shows it)
- Vendored Hub kit and Pebble CSS: `npm run vendor` (after `npm install`; commit `vendor/` and `auth/callback.html`)
- Database: `npm run db:backup`, then `npm run db:setup` (needs `SUPABASE_DB_PASSWORD`; touches the real database)

## Stack and layout
- Static site, Alpine.js, ES modules, no build step; served by GitHub Pages from the root of `dev` (`CNAME`: expenses.tdouillard.fr).
- Supabase for storage (schema `expenses`, RLS in `supabase/schema.sql`); sign-in is OAuth 2.1 + PKCE through the Hub kit (`vendor/hub-kit/`).
- `index.html` assembles `src/components/<name>/` (`.html`, `.js`, `.css`) with `data-include`.
- `src/core/`: pure logic, no DOM (unit-tested). `src/stores/`, `src/services/`: Alpine stores and the repository.
- `src/i18n/en.js` is the reference; `fr.js`, `de.js` follow it.
- `scripts/`: dev/static server, config, vendor and database scripts. `tests/unit/` (node:test), `tests/e2e/` (Playwright + `fake-supabase.js`).

## Conventions
- Default branch is `dev`: branch from `dev`, open PRs into `dev` (there is no `main`).
- Conventional Commits, one topic per PR.
- No new dependency without a reason in the PR.
- Every change users can notice adds a version at the top of `CHANGELOG.md` in the same commit or PR (feature = minor, fix = patch; docs, CI and internal changes need none) and sets it in `package.json` and `package-lock.json`, then runs `npm run version:write`. CI checks the changelog.
- Each new entry is also translated into `CHANGELOG.fr.md` and `CHANGELOG.de.md` in the same commit or PR: the same versions, dates and sections, the same item count (the CI check reads them). A new language gets its `CHANGELOG.<lang>.md` and is listed in `langs` on `<hub-changelog>` in `index.html`.
- Keep `supabase/schema.sql` idempotent; RLS is the real access control, the client filter (`visibleTo`) is a second layer.
- New UI strings go into all three `src/i18n/` files.
- Don't edit `vendor/` by hand: refresh it with `npm run vendor`.

## Don't
- Don't remove the Hub badge from the README: it lists the repo on the Hub.
- Don't commit secrets: `.env`, the database password and the Supabase secret key stay local; `config.js` holds public values only.
- Don't run `db:setup` / `db:backup` against the production database unless asked.

## Verification
- `npm test` passes; for UI or flow changes, `npm run test:e2e` too.
- After a UI change: refresh `screenshots/` (1280x800 PNGs of the running app).
