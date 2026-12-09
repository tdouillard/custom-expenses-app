import { test, expect } from '@playwright/test';
import { fakeSupabase, login } from './fake-supabase.js';

test('signed out, the login page is the Hub sign-in', async ({ page }) => {
  await fakeSupabase(page, { signedIn: false });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.locator('#sso-sign-in')).toBeVisible();
});

test('switches the interface language from the sign-in page and remembers it', async ({ page }) => {
  await fakeSupabase(page, { signedIn: false });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.selectOption('select[name=language]', 'fr');
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
});

test('changes the language from the user menu and keeps it on reload', async ({ page }) => {
  await fakeSupabase(page);
  await login(page);
  await expect(page.locator('#page-events')).toBeVisible();
  await page.getByRole('button', { name: 'Profile menu' }).click();
  await page.locator('hub-profile-menu select').selectOption('de');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('#add-expense')).toHaveText('Ausgabe hinzufügen');
  await expect(page.locator('#nav-events')).toContainText('Anlässe');
  await page.reload();
  await expect(page.locator('#page-events')).toBeVisible();
  await expect(page.locator('#add-expense')).toHaveText('Ausgabe hinzufügen');
});

test('logs in to an empty dashboard and loads without console errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await fakeSupabase(page);
  await login(page);
  await expect(page.locator('#page-events')).toBeVisible();
  await expect(page.locator('#event-cards')).toBeVisible();
  await expect(page.locator('#new-event')).toBeVisible();
  expect(errors).toEqual([]);
});

test('imports data persisted in storage', async ({ page }) => {
  const db = await fakeSupabase(page);
  db.state = {
    members: ['Alice', 'Bob'], events: [{ name: 'Trip', date: '2024-05-01', recipients: ['Alice', 'Bob'] }],
    expenses: [{ id: 'e1', label: 'Hotel', event: 'Trip', paidBy: 'Alice', amount: 100, due: false, order: 'waiting', split: { Alice: 50, Bob: 50 }, comment: '' }],
    settlements: [],
  };
  await login(page);
  await page.click('#event-cards [data-event="Trip"]');
  await expect(page.locator('#rows')).toContainText('Hotel');
  // The former order status is shown as a delivery step
  await expect(page.locator('#rows')).toContainText('Ordered');
  await page.click('#tab-balances');
  await expect(page.locator('.bal').first()).toBeVisible();
});
