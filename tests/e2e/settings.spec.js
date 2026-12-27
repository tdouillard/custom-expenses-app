import { test, expect } from '@playwright/test';
import { fakeSupabase, login } from './fake-supabase.js';

/* The Settings page: the Hub kit's page, opened from the user menu. Its Preferences (language, theme) are the kit's and are shared
   with the other apps; the "include unpaid expenses" switch is this app's own setting, kept on this device. */

const openSettings = async (page) => {
  await page.getByRole('button', { name: 'Profile menu' }).click();
  await page.getByRole('button', { name: '⚙️ Settings' }).click();
  await expect(page.locator('#page-settings')).toBeVisible();
  await expect(page.locator('#page-events')).toBeHidden();
  await expect(page.locator('#app-version')).toHaveText(/^Version \d+\.\d+\.\d+$/);
};

test('the settings page opens from the user menu; the theme and the language switch, and the choice is kept after reload', async ({ page }) => {
  await fakeSupabase(page);
  await login(page);
  await openSettings(page);

  const settings = page.locator('#app-settings');
  await settings.getByRole('button', { name: 'Dark', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await settings.getByRole('button', { name: 'Deutsch', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('#add-expense')).toHaveText('Ausgabe hinzufügen');

  await page.reload();
  await expect(page.locator('#page-events')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('#add-expense')).toHaveText('Ausgabe hinzufügen');
});

test('a theme and a language saved by the earlier version of the app are moved to the Hub preferences', async ({ page }) => {
  await fakeSupabase(page, { signedIn: false });
  /* Seeded once per tab, as an earlier version of the app left them on this device. */
  await page.addInitScript(() => {
    if (sessionStorage.getItem('legacy.seeded')) return;
    sessionStorage.setItem('legacy.seeded', '1');
    localStorage.setItem('expenses.theme', 'dark');
    localStorage.setItem('expenses.language', 'fr');
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => [
    localStorage.getItem('expenses.theme'), localStorage.getItem('expenses.language'),
    localStorage.getItem('hub.theme'), localStorage.getItem('hub.lang'),
  ])).toEqual([null, null, 'dark', 'fr']);
});

test('the "include unpaid expenses" setting applies at once to the balances, and is their default after reload', async ({ page }) => {
  await fakeSupabase(page);
  await login(page);
  await openSettings(page);

  const settings = page.locator('#app-settings');
  await settings.locator('nav').getByRole('button', { name: /Balances/ }).click();
  await settings.locator('.pb-switch').click();
  await expect(settings.locator('input[role=switch]')).toBeChecked();

  await page.locator('#nav-balances').click();
  await expect(page.locator('#proj-switch-all')).toHaveAttribute('aria-checked', 'true');

  await page.reload();
  await page.locator('#nav-balances').click();
  await expect(page.locator('#proj-switch-all')).toHaveAttribute('aria-checked', 'true');
});

test('the balances switch of the page keeps working on its own; the setting is only the default', async ({ page }) => {
  await fakeSupabase(page);
  await login(page);
  await page.locator('#nav-balances').click();
  await expect(page.locator('#proj-switch-all')).toHaveAttribute('aria-checked', 'false');
  await page.locator('#proj-switch-all').click();
  await expect(page.locator('#proj-switch-all')).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await page.locator('#nav-balances').click();
  await expect(page.locator('#proj-switch-all')).toHaveAttribute('aria-checked', 'false');
});
