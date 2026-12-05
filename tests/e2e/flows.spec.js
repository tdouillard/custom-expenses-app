import { test, expect } from '@playwright/test';
import { fakeSupabase, login } from './fake-supabase.js';

test('manage members and events, add expenses, then settle the event with a dated payment', async ({ page }) => {
  const db = await fakeSupabase(page);
  await login(page);
  await expect(page.locator('#page-events')).toBeVisible();

  // Members
  await page.click('#edit-members');
  for (const name of ['Alice', 'Bob']) {
    await page.click('#manage-add');
    await page.fill('input[name=name]', name);
    await page.click('#manage-dlg button[type=submit]');
  }
  await expect(page.locator('#manage-list')).toContainText('Bob');
  await page.click('#manage-close');
  await expect.poll(() => db.state.members).toEqual(['Alice', 'Bob']);

  // Event
  await page.click('#edit-events');
  await page.click('#manage-add');
  await page.fill('input[name=name]', 'Trip');
  await page.fill('#manage-dlg input[name=date]', '2024-05-01');
  await page.fill('#manage-dlg input[name=recipients-input]', 'Alice, Bob');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.click('#manage-dlg button[type=submit]');
  await page.click('#manage-close');
  await expect(page.locator('#event-cards')).toContainText('Trip');

  // Expenses, from the quick-add sheet
  for (const [label, payer, amount] of [['Hotel', 'Alice', '100'], ['Dinner', 'Bob', '40']]) {
    await page.click('#add-expense');
    await page.fill('#expense-dlg input[name=amount]', amount);
    await page.fill('#expense-dlg input[name=label]', label);
    await page.selectOption('#expense-dlg select[name=event]', 'Trip');
    await page.selectOption('#expense-dlg select[name=paidBy]', payer);
    await page.click('#expense-dlg button[type=submit]');
    await expect(page.locator('#expense-dlg')).toBeHidden();
  }
  expect(db.state.expenses).toHaveLength(2);

  await page.click('#event-cards [data-event="Trip"]');
  await expect(page.locator('#rows')).toContainText('Hotel');
  await expect(page.locator('#rows')).toContainText('Dinner');
  await expect(page.locator('#expenses-total')).toContainText('140');

  // Balances for the event, then record the suggested payment
  await page.click('#tab-balances');
  await expect(page.locator('#transfers')).toContainText('Bob → Alice');
  await page.locator('#transfers').getByRole('button', { name: 'Record' }).click();
  await expect(page.locator('#settle-dlg input[name=amount]')).toHaveValue('30');
  await page.fill('#settle-dlg input[name=date]', '2024-05-03');
  await page.fill('#settle-dlg input[name=note]', 'Bank transfer');
  await page.click('#save-payment');
  await expect.poll(() => db.state.settlements).toEqual([
    expect.objectContaining({ from: 'Bob', to: 'Alice', amount: 30, date: '2024-05-03', event: 'Trip', note: 'Bank transfer' }),
  ]);
  await expect(page.locator('#balances')).toContainText('settled up');
});

test('gift exchange: board per recipient, quick delivery and payment updates', async ({ page }) => {
  const db = await fakeSupabase(page);
  db.state = {
    members: ['Alice', 'Bob'],
    events: [{ name: 'Noel', date: '2024-12-25', type: 'gifts', recipients: ['Rita', 'Parents'] }],
    expenses: [{ id: 'g1', label: 'Scarf', event: 'Noel', recipient: 'Rita', paidBy: 'Alice', amount: 40, due: true, delivery: 'todo', split: { Alice: 20, Bob: 20 }, comment: '' }],
    settlements: [],
  };
  await login(page);
  await page.click('#event-cards [data-event="Noel"]');
  await expect(page.locator('#tab-gifts')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#gift-board')).toContainText('Scarf');
  await expect(page.locator('#gift-board')).toContainText('No gift yet');

  await page.click('[data-quick="step"][data-id="g1"]');
  await expect.poll(() => db.state.expenses[0].delivery).toBe('ordered');
  await page.click('[data-quick="paid"][data-id="g1"]');
  await expect.poll(() => db.state.expenses[0].due).toBe(false);

  // "Add gift for Parents" pre-fills the recipient
  await page.click('[data-add-gift="Parents"]');
  await expect(page.locator('#expense-dlg select[name=recipient]')).toHaveValue('Parents');
  await page.fill('#expense-dlg input[name=amount]', '60');
  await page.fill('#expense-dlg input[name=label]', 'Wine');
  await page.click('#expense-dlg button[type=submit]');
  await expect.poll(() => db.state.expenses.find((e) => e.label === 'Wine')).toEqual(expect.objectContaining({ recipient: 'Parents', delivery: 'todo', event: 'Noel' }));
  await expect(page.locator('#gift-board')).not.toContainText('No gift yet');
});

test('delete an expense from its sheet', async ({ page }) => {
  const db = await fakeSupabase(page);
  db.state = {
    members: ['Alice'], events: [{ name: 'Trip', date: '2024-05-01', recipients: ['Alice'] }],
    expenses: [{ id: 'e1', label: 'Hotel', event: 'Trip', paidBy: 'Alice', amount: 10, due: false, order: 'na', split: { Alice: 10 }, comment: '' }],
    settlements: [],
  };
  await login(page);
  await page.click('#event-cards [data-event="Trip"]');
  await expect(page.locator('#rows')).toContainText('Hotel');
  await page.click('[data-edit=e1]');
  await page.click('#delete-expense');
  await page.click('#confirm-delete-expense');
  await expect(page.locator('#page-event')).not.toContainText('Hotel');
  await expect.poll(() => db.state.expenses.length).toBe(0);
});
