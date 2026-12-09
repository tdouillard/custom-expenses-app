import { test, expect } from '@playwright/test';
import { fakeSupabase, fakeToken } from './fake-supabase.js';

/* Sign in with your account: the Hub kit (vendor/hub-kit) over OAuth + PKCE, with the real config.js values. Nothing reaches a
   real Supabase or the Hub: every call is fulfilled by a route. */
const SUPABASE = 'https://mjmgvomutmbvrkipszlv.supabase.co';
const HUB = 'https://hub.tdouillard.fr/';
const CLIENT_ID = '9e97b93f-a13d-415f-ae77-7f6ffbe2ea42';
const CALLBACK = 'http://localhost:3011/auth/callback.html';

/* Records every request the page makes to the Hub. The Hub pages are not served: they answer 204 (no content), so the browser
   stays on the app, as it does for a navigation that is not committed. */
async function recordHub(page) {
  const hub = [];
  page.on('request', (r) => { if (r.url().startsWith(HUB)) hub.push(r.url()); });
  await page.route(`${HUB}**`, (route) => route.fulfill({ status: 204, body: '' }));
  await page.route(`${SUPABASE}/auth/v1/oauth/authorize**`, (route) => route.fulfill({ status: 204, body: '' }));
  return hub;
}

/* A pending sign-in, as the kit leaves it in sessionStorage before the Hub redirect. */
async function pendingSignIn(page, { state = 's1', verifier = 'v1', returnTo = '/' } = {}) {
  await page.evaluate(([s, v, r]) => sessionStorage.setItem('expenses.oauth', JSON.stringify({ state: s, verifier: v, returnTo: r })), [state, verifier, returnTo]);
}

test('signed out: the login page offers the Hub sign-in only, with no password form', async ({ page }) => {
  await fakeSupabase(page, { signedIn: false });
  await page.goto('/');
  await expect(page.locator('#sso-sign-in')).toBeVisible();
  await expect(page.locator('#sso-sign-in')).toHaveText('Sign in with your account');
  await expect(page.locator('input[name=password]')).toHaveCount(0);
});

test('the sign-in button goes to the Hub authorize endpoint with PKCE, returning to auth/callback.html', async ({ page }) => {
  await fakeSupabase(page, { signedIn: false });
  await page.goto('/');
  await page.route(`${SUPABASE}/auth/v1/oauth/authorize**`, (route) => route.fulfill({ status: 204, body: '' }));
  const request = page.waitForRequest((r) => r.url().startsWith(`${SUPABASE}/auth/v1/oauth/authorize`));
  await page.click('#sso-sign-in', { noWaitAfter: true });
  const url = new URL((await request).url());
  expect(url.origin + url.pathname).toBe(`${SUPABASE}/auth/v1/oauth/authorize`);
  expect(url.searchParams.get('client_id')).toBe(CLIENT_ID);
  expect(url.searchParams.get('redirect_uri')).toBe(CALLBACK);
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  expect(url.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const pending = JSON.parse(await page.evaluate(() => sessionStorage.getItem('expenses.oauth')));
  expect(pending.state).toBe(url.searchParams.get('state'));
  expect(pending.verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
  expect(pending.returnTo).toBe('/');
});

test('the callback exchanges the code with the verifier, then returns to the page the user was on', async ({ page }) => {
  await fakeSupabase(page, { signedIn: false });
  await page.goto('/');
  await pendingSignIn(page, { state: 's1', verifier: 'v1' });
  const bodies = [];
  await page.route(`${SUPABASE}/auth/v1/oauth/token**`, (route) => {
    bodies.push(route.request().postData());
    const token = fakeToken({ sub: 'u1', email: 'me@example.com', app_access: { expenses: 'member' } });
    return route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ access_token: token, refresh_token: 'ref', expires_in: 3600, user: { id: 'u1', email: 'me@example.com' } }),
    });
  });
  await page.goto('/auth/callback.html?code=abc&state=s1');
  await expect(page).toHaveURL('http://localhost:3011/');
  await expect(page.locator('#page-events')).toBeVisible();
  expect(bodies).toHaveLength(2); // the code exchange, then the renewal when the app loads
  expect(bodies[0]).toContain('code=abc');
  expect(bodies[0]).toContain('code_verifier=v1');
  expect(bodies[0]).toContain(`redirect_uri=${encodeURIComponent(CALLBACK)}`);
  expect(await page.evaluate(() => sessionStorage.getItem('expenses.oauth'))).toBeNull();
});

test('the callback refuses a state that does not match before any request is sent', async ({ page }) => {
  await fakeSupabase(page, { signedIn: false });
  await page.goto('/');
  await pendingSignIn(page, { state: 's1' });
  let tokenCalls = 0;
  await page.route(`${SUPABASE}/auth/v1/oauth/token**`, (route) => { tokenCalls += 1; return route.fulfill({ status: 500, body: '{}' }); });
  await page.goto('/auth/callback.html?code=abc&state=other');
  await expect(page.locator('#sso-title')).toHaveText('Sign-in failed');
  await expect(page.locator('#sso-text')).toContainText('out of date');
  expect(tokenCalls).toBe(0);
});

test('a Hub refusal shows the no-access message with a link back to the Hub', async ({ page }) => {
  await fakeSupabase(page, { signedIn: false });
  await page.goto('/');
  await pendingSignIn(page, { state: 's1' });
  await page.goto('/auth/callback.html?error=access_denied&state=s1');
  await expect(page.locator('#sso-title')).toHaveText('No access');
  await expect(page.locator('#sso-text')).toContainText('does not have access to this app');
  await expect(page.locator('#sso-link')).toHaveAttribute('href', HUB);
});

test('sign out goes to the Hub sign-out page, which comes back to the app; never to the Hub home', async ({ page }) => {
  await fakeSupabase(page);
  const hub = await recordHub(page);
  await page.goto('/');
  await expect(page.locator('#page-events')).toBeVisible();
  await page.getByRole('button', { name: 'Profile menu' }).click();
  await page.getByRole('button', { name: '⎋ Sign out' }).click({ noWaitAfter: true });
  await expect(page.locator('#sso-sign-in')).toBeVisible();
  /* The redirect to the Hub follows the server sign-out call, so it is awaited. */
  await expect.poll(() => hub.find((u) => u.startsWith(`${HUB}signout/`))).toBeTruthy();
  const signOut = hub.find((u) => u.startsWith(`${HUB}signout/`));
  expect(hub).not.toContain(HUB);
  const back = new URL(new URL(signOut).searchParams.get('return'));
  expect(back.origin + back.pathname).toBe(`${SUPABASE}/auth/v1/oauth/authorize`);
  expect(back.searchParams.get('redirect_uri')).toBe(CALLBACK);
  expect(await page.evaluate(() => localStorage.getItem('expenses.hub-session'))).toBeNull();
});

test('the no-access page signs out the same way', async ({ page }) => {
  await fakeSupabase(page, { access: { library: 'member' } });
  const hub = await recordHub(page);
  await page.goto('/');
  await expect(page.locator('#no-access-sign-out')).toBeVisible();
  await page.click('#no-access-sign-out', { noWaitAfter: true });
  await expect(page.locator('#sso-sign-in')).toBeVisible();
  await expect.poll(() => hub.some((u) => u.startsWith(`${HUB}signout/?return=`))).toBe(true);
  expect(hub).not.toContain(HUB);
});

test('the account link opens the Hub account page, which returns to the app', async ({ page }) => {
  await fakeSupabase(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Profile menu' }).click();
  await expect(page.getByRole('link', { name: 'Account', exact: true })).toHaveAttribute('href', `${HUB}account?return=%2F`);
});
