import { test, expect } from '@playwright/test';
import { fakeSupabase, fakeToken, login } from './fake-supabase.js';

const HUB = 'https://hub.tdouillard.fr/';

/* Ana (the signed-in user, u1) is linked to a member. Rows that row security hides from her (a gift for her, a payment between
   two other members) still exist in the database. */
const seed = () => ({
  members: ['Ana', 'Ben', 'Cyril'],
  memberUsers: { Ana: 'u1', Ben: 'u2' },
  events: [{ name: 'Noel', date: '2024-12-25', type: 'gifts', recipients: ['Ana', 'Ben', 'Cyril'] }],
  expenses: [
    { id: 'dinner', label: 'Dinner', event: 'Noel', recipient: '', paidBy: 'Ana', amount: 20, due: false, delivery: 'none', split: { Ana: 10, Ben: 10 }, comment: '' },
    { id: 'gift-ana', label: 'Book', event: 'Noel', recipient: 'Ana', paidBy: 'Ben', amount: 30, due: false, delivery: 'todo', split: { Ben: 30 }, comment: '' },
    { id: 'gift-cyril', label: 'Game', event: 'Noel', recipient: 'Cyril', paidBy: 'Ben', amount: 12, due: false, delivery: 'todo', split: { Ben: 12 }, comment: '' },
  ],
  settlements: [
    { id: 's1', from: 'Ben', to: 'Ana', amount: 5, date: '2024-12-01', event: 'Noel', note: '' },
    { id: 's2', from: 'Ben', to: 'Cyril', amount: 7, date: '2024-12-02', event: 'Noel', note: '' },
  ],
});

async function editMember(page, name) {
  await page.click('#edit-members');
  await page.locator('#manage-list li', { hasText: name }).locator('.icon-btn').click();
}

test('an administrator renames a member: hidden expenses, event recipients and payments follow, and the server does the rewrite', async ({ page }) => {
  const db = await fakeSupabase(page, { admin: true });
  db.state = seed();
  await login(page);
  await expect(page.locator('#page-events')).toBeVisible();
  // Ana cannot see the gift for her, nor the payment between Ben and Cyril
  await expect.poll(() => page.evaluate(() => window.Alpine.store('data').state.expenses.map((e) => e.id))).toEqual(['dinner']);

  await editMember(page, 'Ana');
  await page.fill('#manage-dlg input[name=name]', 'Anna');
  await page.click('#manage-dlg button[type=submit]');
  await expect.poll(() => db.state.members).toEqual(['Anna', 'Ben', 'Cyril']);

  expect(db.calls.map((c) => c.name)).toContain('rename_member');
  expect(db.calls.find((c) => c.name === 'rename_member').body).toEqual({ old_name: 'Ana', new_name: 'Anna' });
  const { expenses, events, settlements } = db.state;
  expect(expenses.find((e) => e.id === 'gift-ana').recipient).toBe('Anna'); // hidden from her
  expect(expenses.find((e) => e.id === 'dinner')).toEqual(expect.objectContaining({ paidBy: 'Anna', split: { Ben: 10, Anna: 10 } }));
  expect(events[0].recipients).toEqual(['Anna', 'Ben', 'Cyril']);
  expect(settlements.map((s) => [s.from, s.to])).toEqual([['Ben', 'Anna'], ['Ben', 'Cyril']]);
  expect(db.tables.members.find((m) => m.name === 'Anna').user_id).toBe('u1');
});

test('deleting is checked against the true counts: a member used only by hidden rows cannot be deleted', async ({ page }) => {
  const db = await fakeSupabase(page, { admin: true });
  db.state = seed();
  await login(page);
  await editMember(page, 'Cyril'); // Cyril only shows in a gift for Cyril and a payment, both hidden from Ana
  page.once('dialog', (d) => d.accept());
  await page.click('#manage-delete');
  await expect(page.locator('#manage-error')).toContainText('used by');
  expect(db.state.members).toContain('Cyril');
});

test('the event delete confirmation counts the hidden expenses and payments too', async ({ page }) => {
  const db = await fakeSupabase(page, { admin: true });
  db.state = seed();
  await login(page);
  const messages = [];
  page.on('dialog', (d) => { messages.push(d.message()); return d.dismiss(); });
  await page.click('#edit-events');
  await page.click('#manage-dlg [data-event=Noel]');
  await expect(page.locator('#manage-dlg')).toContainText('3 expenses');
  await page.click('#manage-delete');
  await expect.poll(() => messages.length).toBe(1);
  expect(messages[0]).toContain('3 expenses');
  expect(messages[0]).toContain('2 payments');
  expect(db.state.events).toHaveLength(1);
});

test('the admin page counts every expense of an event, hidden ones included', async ({ page }) => {
  const db = await fakeSupabase(page, { admin: true });
  db.state = seed();
  await login(page);
  await expect(page.locator('#page-events')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.Alpine.store('admin').events.map((e) => e.expenseCount))).toEqual([3]);
});

test('members are managed by administrators only: no button, and the database refuses a direct write', async ({ page }) => {
  const db = await fakeSupabase(page);
  db.state = seed();
  await login(page);
  await expect(page.locator('#page-events')).toBeVisible();
  await expect(page.locator('#edit-members')).toBeHidden();
  const status = await page.evaluate(async () => {
    const session = JSON.parse(localStorage.getItem('expenses.hub-session'));
    const res = await fetch(`${window.APP_CONFIG.supabaseUrl}/rest/v1/members?name=eq.Ben`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${session.access_token}`, apikey: window.APP_CONFIG.supabaseKey, 'content-profile': 'expenses' },
      body: JSON.stringify({ user_id: 'u1' }),
    });
    return res.status;
  });
  expect(status).toBe(403);
  expect(db.tables.members.find((m) => m.name === 'Ben').user_id).toBe('u2');
  // a member is not allowed to read the true counts either
  expect(db.calls).toEqual([]);
});

test('an account that is not linked to a member sees a banner and a warning in the expense and payment sheets', async ({ page }) => {
  const db = await fakeSupabase(page);
  db.state = { ...seed(), memberUsers: { Ben: 'u2' } };
  await login(page);
  await expect(page.locator('#unlinked-banner')).toBeVisible();
  await expect(page.locator('#unlinked-banner')).toContainText('not linked to a member');
  await expect(page.locator('#unlinked-banner')).toContainText('Ask an administrator');

  await page.click('#add-expense');
  await expect(page.locator('#expense-dlg')).toContainText('not linked to a member');
  await page.click('#expense-dlg .pb-close');

  await page.evaluate(() => window.dispatchEvent(new CustomEvent('open-settle', { detail: {} })));
  await expect(page.locator('#settle-hidden')).toContainText('not linked to a member');
});

test('a linked account sees no banner; a payment between two other members warns that it will vanish', async ({ page }) => {
  const db = await fakeSupabase(page);
  db.state = seed();
  await login(page);
  await expect(page.locator('#page-events')).toBeVisible();
  await expect(page.locator('#unlinked-banner')).toBeHidden();

  await page.evaluate(() => window.dispatchEvent(new CustomEvent('open-settle', { detail: { from: 'Ben', to: 'Cyril', amount: 3 } })));
  await expect(page.locator('#settle-hidden')).toContainText('neither from nor to you');
  await page.selectOption('#settle-dlg select[name=to]', 'Ana');
  await expect(page.locator('#settle-hidden')).toBeHidden();
});

test('the no-access page links to the Hub and says the Hub session stays open', async ({ page }) => {
  await fakeSupabase(page, { access: { library: 'member' } });
  await login(page);
  await expect(page.getByRole('heading', { name: 'No access to Expenses' })).toBeVisible();
  await expect(page.locator('#no-access-hub')).toHaveAttribute('href', HUB);
  await expect(page.locator('#no-access-password')).toHaveCount(0);
  await expect(page.locator('.no-access-card')).toContainText('Your Hub session stays open.');
});

test('the user menu offers the Hub, the account, Settings and sign out', async ({ page }) => {
  await fakeSupabase(page);
  await login(page);
  await page.getByRole('button', { name: 'Profile menu' }).click();
  await expect(page.getByRole('link', { name: '← Hub', exact: true })).toHaveAttribute('href', HUB);
  await expect(page.getByRole('link', { name: 'Account', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '⚙️ Settings' })).toBeVisible();
  await expect(page.getByRole('button', { name: '⎋ Sign out' })).toBeVisible();
});

test('a session the Hub refuses to renew signs the page out to the login page, instead of an app with no data', async ({ page }) => {
  await fakeSupabase(page);
  await page.route('**/auth/v1/oauth/token**', (route) => route.fulfill({
    status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'invalid_grant', error_description: 'Refresh token revoked' }),
  }));
  await login(page);
  await expect(page.locator('#sso-sign-in')).toBeVisible();
  await expect(page.locator('.pb-app')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('expenses.hub-session'))).toBeNull();
});

test('a session renewed on load shows access granted since the last visit', async ({ page }) => {
  await fakeSupabase(page, { access: { library: 'member' } });
  await page.route('**/auth/v1/oauth/token**', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ access_token: fakeToken({ sub: 'u1', app_access: { expenses: 'member' } }), refresh_token: 'ref', expires_in: 3600 }),
  }));
  await login(page);
  await expect(page.locator('.pb-app')).toBeVisible();
  await expect(page.locator('#no-access-sign-out')).toBeHidden();
});

test('the "partial view" note: always for a member, for an administrator only when some expenses are hidden', async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL;
  const open = async (opts, data) => {
    const ctx = await browser.newContext({ baseURL });
    const page = await ctx.newPage();
    const db = await fakeSupabase(page, opts);
    db.state = data;
    await login(page);
    await page.click('#nav-balances');
    return { page, ctx };
  };
  const note = 'Balance based on your shared expenses';

  const member = await open({}, seed());
  await expect(member.page.locator('#page-balances').getByText(note)).toBeVisible();
  await member.ctx.close();

  const hidden = await open({ admin: true }, seed());
  await expect(hidden.page.locator('#page-balances').getByText(note)).toBeVisible();
  await hidden.ctx.close();

  const everything = seed();
  everything.expenses = everything.expenses.slice(0, 1);
  everything.settlements = everything.settlements.slice(0, 1);
  const full = await open({ admin: true }, everything);
  await expect.poll(() => full.page.evaluate(() => window.Alpine.store('admin').events.length)).toBe(1);
  await expect(full.page.locator('#page-balances').getByText(note)).toBeHidden();
  await full.ctx.close();
});
