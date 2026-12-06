import { test, expect } from '@playwright/test';
import { fakeSupabase, login } from './fake-supabase.js';

test('a user whose token lists expenses sees the app, not the no-access page', async ({ page }) => {
  await fakeSupabase(page, { access: { expenses: 'member' } });
  await login(page);
  await expect(page.locator('.pb-app')).toBeVisible();
  await expect(page.locator('#no-access-sign-out')).toBeHidden();
});

test('a user without expenses in app_access sees the no-access page, and no data is requested', async ({ page }) => {
  const db = await fakeSupabase(page, { access: { library: 'member' } });
  await login(page);
  await expect(page.locator('#no-access-sign-out')).toBeVisible();
  await expect(page.locator('.no-access-email')).toHaveText('me@example.com');
  await expect(page.locator('.pb-app')).toBeHidden();
  expect(db.requests.filter((r) => ['events', 'expenses', 'members', 'settlements'].includes(r.table))).toEqual([]);

  await page.route('https://hub.tdouillard.fr/**', (route) => route.fulfill({ status: 204, body: '' }));
  await page.click('#no-access-sign-out', { noWaitAfter: true });
  await expect(page.locator('#sso-sign-in')).toBeVisible();
});

test('a member does not see the administration page', async ({ page }) => {
  await fakeSupabase(page, { access: { expenses: 'member' } });
  await login(page);
  await expect(page.locator('.pb-app')).toBeVisible();
  await expect(page.locator('#nav-admin')).toBeHidden();
});

test('an administrator (app_access.expenses = admin) sees the administration page', async ({ page }) => {
  await fakeSupabase(page, { admin: true });
  await login(page);
  await expect(page.locator('#nav-admin')).toBeVisible();
});

test('tables are read from schema expenses, profiles from public, the user directory RPC from expenses', async ({ page }) => {
  const db = await fakeSupabase(page, { admin: true });
  await login(page);
  await page.click('#nav-admin');
  await expect(page.locator('#admin-users')).toContainText('me@example.com');

  const profilesOf = (table, header) => db.requests.filter((r) => r.table === table).map((r) => r[header]);
  expect(new Set(profilesOf('events', 'acceptProfile'))).toEqual(new Set(['expenses']));
  expect(new Set(profilesOf('event_access', 'acceptProfile'))).toEqual(new Set(['expenses']));
  expect(new Set(profilesOf('profiles', 'acceptProfile'))).toEqual(new Set(['public']));
  expect(new Set(profilesOf('user_directory', 'contentProfile'))).toEqual(new Set(['expenses']));
});
