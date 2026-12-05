import { test, expect } from '@playwright/test';
import { fakeSupabase, login } from './fake-supabase.js';

/* Ana and Ben share a gift exchange: Ana's gift is paid by Ben, Ben's gift is paid by Ana. Each one must see only
   the other's gift, and the balances say they are a partial view. */
test('two members: each one sees the gift for the other, never their own', async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL;
  const ctxAna = await browser.newContext({ baseURL });
  const ctxBen = await browser.newContext({ baseURL });
  const pageAna = await ctxAna.newPage();
  const pageBen = await ctxBen.newPage();

  const db = await fakeSupabase(pageAna, { user: { id: 'u1', email: 'ana@example.com' } });
  db.state = {
    members: ['Ana', 'Ben'],
    memberUsers: { Ana: 'u1', Ben: 'u2' },
    events: [{ name: 'Noel', date: '2024-12-25', type: 'gifts', recipients: ['Ana', 'Ben'] }],
    expenses: [
      { id: 'g1', label: 'Book', event: 'Noel', recipient: 'Ana', paidBy: 'Ben', amount: 30, due: false, delivery: 'todo', split: { Ben: 30, Ana: 0 }, comment: '' },
      { id: 'g2', label: 'Game', event: 'Noel', recipient: 'Ben', paidBy: 'Ana', amount: 20, due: false, delivery: 'todo', split: { Ana: 20, Ben: 0 }, comment: '' },
    ],
    settlements: [],
  };
  await fakeSupabase(pageBen, { user: { id: 'u2', email: 'ben@example.com' }, shared: db.tables });

  await login(pageAna);
  await pageAna.click('#event-cards [data-event="Noel"]');
  await expect(pageAna.locator('#gift-board')).toContainText('Game');
  await expect(pageAna.locator('#gift-board')).not.toContainText('Book');
  await expect(pageAna.locator('#gift-board .gift-card:visible .pb-card__title')).toHaveText(['Ben']);

  // Recording a gift for herself is allowed, but the dialog warns that it disappears from her view
  await pageAna.click('#add-expense');
  await pageAna.selectOption('#expense-dlg select[name=recipient]', 'Ana');
  await expect(pageAna.locator('#expense-dlg')).toContainText('disappears from your view');

  await login(pageBen);
  await pageBen.click('#event-cards [data-event="Noel"]');
  await expect(pageBen.locator('#gift-board')).toContainText('Book');
  await expect(pageBen.locator('#gift-board')).not.toContainText('Game');
  await expect(pageBen.locator('#gift-board .gift-card:visible .pb-card__title')).toHaveText(['Ana']);

  await pageBen.click('#tab-balances');
  await expect(pageBen.locator('#page-event').getByText('Balance based on your shared expenses')).toBeVisible();

  await ctxAna.close();
  await ctxBen.close();
});
