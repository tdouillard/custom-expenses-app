import { test, expect } from '@playwright/test';
import { fakeSupabase, login } from './fake-supabase.js';

const openAdmin = async (page) => {
  await login(page);
  await page.click('#nav-admin');
};

test('a platform administrator sees the Access section with apps, groups, users and domains', async ({ page }) => {
  const db = await fakeSupabase(page, { admin: true, platform: true });
  await openAdmin(page);
  const section = page.locator('#access-admin');
  await expect(section).toBeVisible();
  await expect(section.locator('#access-apps')).toContainText('Library');
  await expect(section.locator('[data-group="family"]')).toContainText('me@example.com');
  await expect(section.locator('[data-user="ana@example.com"] .resolved')).toHaveText('Library: Member');
  await expect(section.locator('[data-user="me@example.com"] .resolved')).toContainText('Expenses: Member');
  expect(new Set(db.requests.filter((r) => r.table.startsWith('access_')).map((r) => r.contentProfile))).toEqual(new Set(['public']));
  // The old "coming soon" note is gone.
  await expect(page.locator('body')).not.toContainText('coming soon');
});

test('changing an app default is written through the RPC and the list reloads', async ({ page }) => {
  const db = await fakeSupabase(page, { admin: true, platform: true });
  await openAdmin(page);
  const row = page.locator('#access-apps [data-app="expenses"]');
  await row.locator('.app-access').selectOption('allow');
  await expect.poll(() => db.rpc.some((c) => c.name === 'access_set_app_default')).toBe(true);
  expect(db.rpc.find((c) => c.name === 'access_set_app_default').body).toEqual({ app_id: 'expenses', access: 'allow', role: 'member' });
  // With the default open, Ana now resolves to Expenses too.
  await expect(page.locator('[data-user="ana@example.com"] .resolved')).toContainText('Expenses: Member');
});

test('groups: create, add a member, set a rule, remove, delete', async ({ page }) => {
  const db = await fakeSupabase(page, { admin: true, platform: true });
  page.on('dialog', (d) => d.accept());
  await openAdmin(page);
  await page.fill('input[name=new-group]', 'guests');
  await page.click('#access-create-group');
  const group = page.locator('[data-group="guests"]');
  await expect(group).toBeVisible();

  await group.locator('.member-pick').selectOption({ label: 'Ana' });
  await expect(group.locator('.member-chip')).toContainText('Ana');
  await group.locator('.rule-app').selectOption('library');
  await group.locator('.rule-effect').selectOption('deny');
  await group.locator('.rule-set').click();
  await expect(group.locator('.rule-chip')).toContainText('Library: Deny');
  // Deny from the group: Ana loses Library.
  await expect(page.locator('[data-user="ana@example.com"] .resolved')).toHaveText('No access');

  await group.locator('.rule-chip .chip-x').click();
  await expect(page.locator('[data-user="ana@example.com"] .resolved')).toHaveText('Library: Member');
  await group.locator('.group-delete').click();
  await expect(page.locator('[data-group="guests"]')).toHaveCount(0);
  expect(db.rpc.map((c) => c.name)).toEqual(expect.arrayContaining(['access_create_group', 'access_add_group_member', 'access_set_group_rule', 'access_remove_group_rule', 'access_delete_group']));
});

test('a user rule with an expiry is sent and shown', async ({ page }) => {
  const db = await fakeSupabase(page, { admin: true, platform: true });
  await openAdmin(page);
  const row = page.locator('[data-user="ana@example.com"]');
  await row.locator('.rule-app').selectOption('expenses');
  await row.locator('.rule-role').selectOption('admin');
  await row.locator('.rule-expires').fill('2030-01-31');
  await row.locator('.rule-set').click();
  await expect(row.locator('.rule-chip')).toContainText('Expenses: Allow (Administrator) · until 2030-01-31');
  await expect(row.locator('.resolved')).toContainText('Expenses: Administrator');
  const call = db.rpc.find((c) => c.name === 'access_set_user_rule');
  expect(call.body).toMatchObject({ user_id: 'u2', app_id: 'expenses', effect: 'allow', role: 'admin' });
  expect(new Date(call.body.expires_at).getFullYear()).toBe(2030);

  await row.locator('.rule-chip .chip-x').click();
  await expect(row.locator('.rule-chip')).toHaveCount(0);
});

test('domains: adding one shows the TXT record, and it can be marked verified', async ({ page }) => {
  await fakeSupabase(page, { admin: true, platform: true });
  await openAdmin(page);
  await page.fill('input[name=new-domain]', 'library.example.com');
  await page.selectOption('select[name=new-domain-app]', 'library');
  await page.click('#access-add-domain');
  const row = page.locator('[data-domain="library.example.com"]');
  await expect(row).toContainText('Pending');
  await expect(row.locator('.txt-name')).toHaveText('_platform-verify.library.example.com');
  await expect(page.locator('#access-txt')).toContainText('_platform-verify.library.example.com');
  await row.locator('.domain-verify').click();
  await expect(row).toContainText('Verified');
});

test('an RPC error is shown on the page', async ({ page }) => {
  await fakeSupabase(page, { admin: true, platform: true });
  await page.route('**/rest/v1/rpc/access_create_group', (route) => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ message: 'duplicate key' }) }));
  await openAdmin(page);
  await page.fill('input[name=new-group]', 'family');
  await page.click('#access-create-group');
  await expect(page.locator('#access-error')).toContainText('duplicate key');
});

test('an administrator of expenses who is not a platform administrator does not see Access and sends no access call', async ({ page }) => {
  const db = await fakeSupabase(page, { admin: true });
  await openAdmin(page);
  await expect(page.locator('#admin-users')).toContainText('me@example.com');
  await expect(page.locator('#access-admin')).toBeHidden();
  expect(db.requests.filter((r) => r.table.startsWith('access_'))).toEqual([]);
});

test('a member does not see Access either', async ({ page }) => {
  const db = await fakeSupabase(page, { access: { expenses: 'member', platform: 'member' } });
  await login(page);
  await expect(page.locator('#nav-admin')).toBeHidden();
  await expect(page.locator('#access-admin')).toBeHidden();
  expect(db.requests.filter((r) => r.table.startsWith('access_'))).toEqual([]);
});
