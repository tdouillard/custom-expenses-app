import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fakeSupabase, login } from './fake-supabase.js';
import { changelogSections, parseChangelog } from '../../vendor/hub-kit/changelog.js';

/* The Settings page: the Hub kit's page, opened from the user menu. Its Preferences (language, theme) are the kit's and are shared
   with the other apps; the "include unpaid expenses" switch is this app's own setting, kept on this device.
   The version line at its bottom is the kit's <hub-changelog>: it shows the version of package.json and opens the What's new panel
   with CHANGELOG.md. The expected values are read from those files, so no release has to change this test. */

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const read = (file) => readFileSync(`${ROOT}${file}`, 'utf8');
const packageVersion = JSON.parse(read('package.json')).version;
const entries = parseChangelog(read('CHANGELOG.md')).filter((entry) => entry.version);
const [top] = entries;
const topItem = changelogSections(top)[0].items[0];
/* The first item of the top entry of a translation, read from its file: the panel shows it in the page's language. */
const topItemIn = (file) => changelogSections(parseChangelog(read(file)).filter((entry) => entry.version)[0])[0].items[0];
const topItemFr = topItemIn('CHANGELOG.fr.md');
const topItemDe = topItemIn('CHANGELOG.de.md');
const SEEN_KEY = 'hub.changelog.custom-expenses-app';

const line = (page) => page.locator('#app-version .hub-changelog-line');
const panel = (page) => page.locator('.hub-changelog-panel');

/* In a translated language the panel shows the title, the top version's list in that language (lang set on the list), and not the
   English item. */
const expectTranslatedPanel = async (page, { lang, title, item }) => {
  await line(page).click();
  await expect(panel(page).getByRole('heading', { name: title })).toBeVisible();
  const list = panel(page).locator('.hub-changelog-items').first();
  await expect(list).toHaveAttribute('lang', lang);
  await expect(list.getByText(item, { exact: true })).toBeVisible();
  await expect(panel(page).getByText(topItem, { exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
};

const openSettings = async (page) => {
  await page.getByRole('button', { name: 'Profile menu' }).click();
  await page.getByRole('button', { name: '⚙️ Settings' }).click();
  await expect(page.locator('#page-settings')).toBeVisible();
  await expect(page.locator('#page-events')).toBeHidden();
  await expect(page.locator('#app-version .hub-changelog-text')).toHaveText(`Version ${packageVersion} · What's new`);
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

test('the version line shows the version of package.json; the What\'s new panel opens with the top entry of CHANGELOG.md, and Escape gives the focus back to the line', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await fakeSupabase(page);
  await login(page);
  await openSettings(page);

  /* A new visitor has no dot: the current version is stored as seen. */
  await expect(page.locator('#app-version .hub-changelog-dot')).toBeHidden();
  await line(page).click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByRole('heading', { name: "What's new" })).toBeVisible();
  await expect(panel(page).locator('.hub-changelog-heading').first()).toContainText(`Version ${top.version}`);
  await expect(panel(page).getByText(topItem, { exact: true })).toBeVisible();
  await expect(panel(page).locator('.hub-changelog-close')).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(page.locator('.hub-changelog-panel')).toHaveCount(0);
  await expect(line(page)).toBeFocused();
  expect(errors).toEqual([]);
});

test('keys typed in the open panel do not reach the page; they do again once the panel is closed', async ({ page }) => {
  await fakeSupabase(page);
  await login(page);
  await openSettings(page);
  await page.evaluate(() => {
    window.__keys = [];
    window.addEventListener('keydown', (event) => window.__keys.push(event.key));
  });

  await line(page).click();
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('x');
  expect(await page.evaluate(() => window.__keys)).toEqual([]);

  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await page.keyboard.press('x');
  expect(await page.evaluate(() => window.__keys)).toEqual(['x']);
  await expect(page.locator('#page-settings')).toBeVisible();
});

test('a version not seen shows the dot; opening the panel stores the version as seen and removes the dot', async ({ page }) => {
  await fakeSupabase(page);
  await login(page);
  await page.evaluate((key) => localStorage.setItem(key, '0.0.0'), SEEN_KEY);
  await page.reload();
  await expect(page.locator('#page-events')).toBeVisible();
  await openSettings(page);

  const dot = page.locator('#app-version .hub-changelog-dot');
  await expect(dot).toBeVisible();
  await line(page).click();
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dot).toBeHidden();
  expect(await page.evaluate((key) => localStorage.getItem(key), SEEN_KEY)).toBe(packageVersion);
});

test('the panel shows five versions, and "Show older versions" shows the rest with the focus on the first of them', async ({ page }) => {
  await fakeSupabase(page);
  await login(page);
  await openSettings(page);
  await line(page).click();

  const headings = panel(page).locator('.hub-changelog-heading');
  await expect(headings).toHaveCount(Math.min(5, entries.length));
  if (entries.length > 5) {
    await panel(page).getByRole('button', { name: 'Show older versions' }).click();
    await expect(headings).toHaveCount(entries.length);
    await expect(headings.nth(5)).toBeFocused();
  }
});

test('the version line and the panel follow the language of the page', async ({ page }) => {
  await fakeSupabase(page);
  await login(page);
  await openSettings(page);

  await page.locator('#app-settings').getByRole('button', { name: 'Deutsch', exact: true }).click();
  await expect(line(page).locator('.hub-changelog-text')).toHaveText(`Version ${packageVersion} · Neuigkeiten`);
  await line(page).click();
  await expect(panel(page).getByRole('heading', { name: 'Neuigkeiten' })).toBeVisible();
  await expect(panel(page).locator('.hub-changelog-close')).toHaveAttribute('aria-label', 'Schließen');
  await page.keyboard.press('Escape');
});

test('the What\'s new panel shows the top entry in French, from CHANGELOG.fr.md, in a list with lang="fr"', async ({ page }) => {
  await fakeSupabase(page);
  await login(page);
  await openSettings(page);

  await page.locator('#app-settings').getByRole('button', { name: 'Français', exact: true }).click();
  await expect(line(page).locator('.hub-changelog-text')).toHaveText(`Version ${packageVersion} · Nouveautés`);
  await expectTranslatedPanel(page, { lang: 'fr', title: 'Nouveautés', item: topItemFr });
});

test('the What\'s new panel shows the top entry in German, from CHANGELOG.de.md, in a list with lang="de"', async ({ page }) => {
  await fakeSupabase(page);
  await login(page);
  await openSettings(page);

  await page.locator('#app-settings').getByRole('button', { name: 'Deutsch', exact: true }).click();
  await expect(line(page).locator('.hub-changelog-text')).toHaveText(`Version ${packageVersion} · Neuigkeiten`);
  await expectTranslatedPanel(page, { lang: 'de', title: 'Neuigkeiten', item: topItemDe });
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
