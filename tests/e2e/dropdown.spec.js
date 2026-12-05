import { test, expect } from '@playwright/test';
import { fakeSupabase, login } from './fake-supabase.js';

/* Pebble dropdown: the rounded list that replaces the square list of a native select. It is part of the shared style
   package; these tests check it works inside this app (Alpine bindings, modal dialogs). */

const withTrip = (db) => {
  db.state = {
    members: ['Alice', 'Bob'],
    events: [{ name: 'Trip', date: '2024-05-01', recipients: ['Alice', 'Bob'] }],
    expenses: [],
    settlements: [],
  };
};

test('a select inside the expense dialog opens a rounded list above the dialog, and choosing updates the Alpine model', async ({ page }) => {
  const db = await fakeSupabase(page);
  withTrip(db);
  await login(page);
  await page.click('#add-expense');
  await expect(page.locator('#expense-dlg')).toBeVisible();

  const payer = page.locator('#expense-dlg select[name=paidBy]');
  const button = payer.locator('xpath=ancestor::span[contains(@class,"pb-dropdown")][1]').locator('.pb-dropdown__btn');
  await button.click();
  const list = page.locator('.pb-dropdown__list');
  await expect(list).toBeVisible();
  /* A modal dialog is in the top layer: the list must be inside it, or it would be drawn behind. */
  expect(await list.evaluate((el) => Boolean(el.closest('dialog')))).toBe(true);
  expect(await list.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThanOrEqual(14);
  /* The point under the list's centre belongs to the list: nothing is covering it. */
  const covered = await list.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + Math.min(r.height / 2, 20));
    return !el.contains(hit);
  });
  expect(covered).toBe(false);

  await list.getByRole('option', { name: 'Bob' }).click();
  await expect(list).toHaveCount(0);
  await expect(payer).toHaveValue('Bob');
  await expect(button).toContainText('Bob');

  await page.fill('#expense-dlg input[name=amount]', '40');
  await page.fill('#expense-dlg input[name=label]', 'Dinner');
  await page.selectOption('#expense-dlg select[name=event]', 'Trip');
  await page.click('#expense-dlg button[type=submit]');
  await expect(page.locator('#expense-dlg')).toBeHidden();
  await expect.poll(() => db.state.expenses.map((e) => e.paidBy)).toEqual(['Bob']);
});

test('options Alpine renders later still appear, and a model change from code updates the button label', async ({ page }) => {
  const db = await fakeSupabase(page);
  withTrip(db);
  await login(page);
  await page.click('#add-expense');
  const event = page.locator('#expense-dlg select[name=event]');
  const wrap = event.locator('xpath=ancestor::span[contains(@class,"pb-dropdown")][1]');
  await expect(wrap.locator('.pb-dropdown__btn')).toBeVisible();
  await event.selectOption('Trip');
  await expect(wrap.locator('.pb-dropdown__label')).toHaveText('Trip');
});

test('the language select on the sign-in page is a dropdown and changes the language', async ({ page }) => {
  await fakeSupabase(page);
  await page.goto('/');
  const select = page.locator('select[name=language]').first();
  const button = select.locator('xpath=ancestor::span[contains(@class,"pb-dropdown")][1]').locator('.pb-dropdown__btn');
  await button.click();
  await page.locator('.pb-dropdown__list').getByRole('option', { name: /Deutsch/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(button).toContainText('Deutsch');
});
