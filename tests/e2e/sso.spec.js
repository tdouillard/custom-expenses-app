import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { fakeSupabase, fakeToken, login } from './fake-supabase.js';

/* Sign in with your account (Hub, OAuth + PKCE). Nothing reaches a real Supabase: every call is fulfilled by a route. */
const SUPABASE = 'https://fake-project.supabase.co';
const HUB = 'https://hub.tdouillard.fr/';
const CLIENT_ID = 'expenses-web';

/* Serves a config.js that enables the Hub sign-in with a test client id (fakeSupabase serves a password-only one otherwise). */
async function withSso(page) {
  page.__sso = true;
  await page.route('**/config.js', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `window.APP_CONFIG = ${JSON.stringify({ supabaseUrl: SUPABASE, supabaseKey: 'pk_test', oauthClientId: CLIENT_ID, hubUrl: HUB })};`,
  }));
}

/* Opens the app signed out: it goes straight to the Hub, and the authorize URL is returned. A 204 answer makes the
   browser stay on the app (no navigation is committed), so the pending sign-in can still be read from sessionStorage. */
async function startHubSignIn(page) {
  await page.route(`${SUPABASE}/auth/v1/oauth/authorize**`, (route) => route.fulfill({ status: 204, body: '' }));
  const request = page.waitForRequest((r) => r.url().startsWith(`${SUPABASE}/auth/v1/oauth/authorize`));
  await page.goto('/').catch(() => {});
  return new URL((await request).url());
}

async function openSettings(page) {
  await page.click('#profile-btn');
  await page.click('#nav-settings');
  await expect(page.locator('#account-profile')).toBeVisible();
}

test('without an OAuth client id only the password form is offered', async ({ page }) => {
  await fakeSupabase(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.locator('#sso-sign-in')).toHaveCount(0);
  await expect(page.locator('input[name=password]')).toBeVisible();
});

test('with an OAuth client id the login page is skipped; ?password still shows it', async ({ page }) => {
  await withSso(page);
  await fakeSupabase(page);
  await page.route(`${SUPABASE}/auth/v1/oauth/authorize**`, (route) => route.fulfill({ status: 204, body: '' }));
  const request = page.waitForRequest((r) => r.url().startsWith(`${SUPABASE}/auth/v1/oauth/authorize`));
  await page.goto('/').catch(() => {});
  await request;
  await page.unroute(`${SUPABASE}/auth/v1/oauth/authorize**`);
  await page.goto('/?password');
  await expect(page.locator('#sso-sign-in')).toBeVisible();
  await expect(page.locator('#sso-sign-in')).toHaveText('Sign in with your account');
  // `?password` opens the password form directly
  await expect(page.locator('input[name=password]')).toBeVisible();
  await expect(page.locator('#use-password')).toBeHidden();
  await expect(page.locator('.login-form button[type=submit]')).toBeVisible();
});

test('the Hub login page without ?password still hides the form behind "Use password here"', async ({ page }) => {
  await withSso(page);
  await fakeSupabase(page);
  await page.goto('/#/auth');
  await expect(page.locator('#sso-sign-in')).toBeVisible();
  await expect(page.locator('input[name=password]')).toBeHidden();
  await page.click('#use-password');
  await expect(page.locator('input[name=password]')).toBeVisible();
});

test('the Hub button sends the browser to the authorize endpoint with PKCE and keeps the verifier for the callback', async ({ page, baseURL }) => {
  await withSso(page);
  await fakeSupabase(page);
  const url = await startHubSignIn(page);

  expect(url.origin + url.pathname).toBe(`${SUPABASE}/auth/v1/oauth/authorize`);
  expect(Object.fromEntries(url.searchParams)).toEqual({
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: new URL('/auth/callback.html', baseURL).href,
    state: expect.any(String),
    code_challenge: expect.any(String),
    code_challenge_method: 'S256',
  });
  const pending = JSON.parse(await page.evaluate(() => sessionStorage.getItem('expenses.oauth')));
  expect(pending.state).toBe(url.searchParams.get('state'));
  expect(pending.verifier).toHaveLength(86);
  expect(url.searchParams.get('code_challenge')).toBe(createHash('sha256').update(pending.verifier).digest('base64url'));
});

test('the callback exchanges the code with the verifier and lands signed in on the app', async ({ page, baseURL }) => {
  await withSso(page);
  await fakeSupabase(page);
  const bodies = [];
  const hubSession = {
    access_token: fakeToken({ sub: 'u1', email: 'me@example.com', role: 'authenticated', app_access: { expenses: 'member' } }),
    refresh_token: 'hub-refresh',
    expires_in: 900,
    user: { id: 'u1', email: 'me@example.com' },
  };
  await page.route(`${SUPABASE}/auth/v1/oauth/token`, (route) => {
    bodies.push(route.request().postData());
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(hubSession) });
  });
  const authorize = await startHubSignIn(page);
  const pending = JSON.parse(await page.evaluate(() => sessionStorage.getItem('expenses.oauth')));

  await page.goto(`/auth/callback.html?code=the-code&state=${authorize.searchParams.get('state')}`);

  await expect(page.locator('#page-events')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/');
  expect(Object.fromEntries(new URLSearchParams(bodies[0]))).toEqual({
    grant_type: 'authorization_code',
    code: 'the-code',
    client_id: CLIENT_ID,
    redirect_uri: new URL('/auth/callback.html', baseURL).href,
    code_verifier: pending.verifier,
  });
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('expenses.session')));
  expect(stored.via).toBe('oauth');
  expect(stored.refresh_token).toBe('hub-refresh');
  expect(await page.evaluate(() => sessionStorage.getItem('expenses.oauth'))).toBeNull();
});

test('a callback with a state it did not start is refused and no code is exchanged', async ({ page }) => {
  await withSso(page);
  await fakeSupabase(page);
  const exchanges = [];
  await page.route(`${SUPABASE}/auth/v1/oauth/token`, (route) => {
    exchanges.push(route.request().url());
    return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
  });
  await page.goto('/auth/callback.html?code=x&state=forged');
  await expect(page.locator('#sso-text')).toContainText('no longer valid');
  await expect(page.locator('#sso-link')).toHaveText('Back to Expenses');
  await expect(page.locator('#sso-text')).not.toContainText('sign-in page');
  await expect(page.locator('#sso-link')).toHaveAttribute('href', '/?password');
  expect(exchanges).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('expenses.session'))).toBeNull();
});

test('access denied by the Hub shows the no-access message and stores no session', async ({ page }) => {
  await withSso(page);
  await fakeSupabase(page);
  const authorize = await startHubSignIn(page);

  await page.goto(`/auth/callback.html?error=access_denied&error_description=no+access&state=${authorize.searchParams.get('state')}`);

  await expect(page.getByRole('heading', { name: 'No access to Expenses' })).toBeVisible();
  await expect(page.locator('#sso-text')).toContainText('no access to the Expenses app');
  await expect(page.locator('#sso-link')).toHaveAttribute('href', HUB);
  expect(await page.evaluate(() => localStorage.getItem('expenses.session'))).toBeNull();
});

test('with the Hub configured, signing out goes to the Hub, not back through its sign-in', async ({ page }) => {
  await withSso(page);
  await fakeSupabase(page);
  const authorize = [];
  await page.route(`${SUPABASE}/auth/v1/oauth/authorize**`, (route) => { authorize.push(route.request().url()); return route.fulfill({ status: 204, body: '' }); });
  await page.route(`${HUB}**`, (route) => route.fulfill({ contentType: 'text/html', body: '<title>Hub</title>' }));
  await page.goto('/?password');
  await page.fill('input[name=email]', 'me@example.com');
  await page.fill('input[name=password]', 'secret123');
  await page.click('button[type=submit]');
  await expect(page.locator('#page-events')).toBeVisible();
  await page.click('#profile-btn');
  await page.click('#sign-out');
  await page.waitForURL(HUB);
  expect(authorize).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('expenses.session'))).toBeNull();
});

test('the Hub is the first entry of the user menu, with the same link when no OAuth client id is set', async ({ page }) => {
  await fakeSupabase(page);
  await login(page);
  await expect(page.locator('#page-events')).toBeVisible();
  await page.click('#profile-btn');
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem').first()).toHaveText('← Hub');
  await expect(page.getByRole('menuitem', { name: '← Hub' })).toHaveAttribute('href', HUB);
});

test('the account page links to the Hub for deleting the account everywhere, and keeps the delete button', async ({ page }) => {
  await fakeSupabase(page);
  await login(page);
  await expect(page.locator('#page-events')).toBeVisible();
  await openSettings(page);
  await expect(page.locator('#delete-hub-link')).toHaveText('You can also delete your account everywhere from the Hub');
  await expect(page.locator('#delete-hub-link')).toHaveAttribute('href', HUB);
  await expect(page.getByRole('button', { name: 'Delete my account' })).toBeVisible();
});

test('an error in the link fragment (expired email link) shows the login page with the message instead of redirecting', async ({ page }) => {
  await withSso(page);
  await fakeSupabase(page);
  const authorizes = [];
  page.on('request', (r) => r.url().startsWith(`${SUPABASE}/auth/v1/oauth/authorize`) && authorizes.push(r.url()));
  await page.goto('/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  await expect(page.locator('#sso-sign-in')).toBeVisible();
  await expect(page.locator('.login-form .form-error')).toContainText('Email link is invalid or has expired');
  await expect(page.locator('input[name=password]')).toBeVisible();
  expect(authorizes).toEqual([]);
});

test('when the automatic redirect cannot start, the login page shows the error and the password form', async ({ page }) => {
  await withSso(page);
  await fakeSupabase(page);
  await page.addInitScript(() => { crypto.subtle.digest = () => Promise.reject(new Error('crypto unavailable')); });
  await page.goto('/');
  await expect(page.locator('.login-form .form-error')).toContainText('crypto unavailable');
  await expect(page.locator('input[name=password]')).toBeVisible();
});

test('a deep link survives the Hub round trip: the pending sign-in keeps path, query and hash, and the callback restores it', async ({ page }) => {
  await withSso(page);
  await fakeSupabase(page);
  await page.route(`${SUPABASE}/auth/v1/oauth/authorize**`, (route) => route.fulfill({ status: 204, body: '' }));
  const request = page.waitForRequest((r) => r.url().startsWith(`${SUPABASE}/auth/v1/oauth/authorize`));
  await page.goto('/?event=Noel&tab=gifts#/e/12').catch(() => {});
  const authorize = new URL((await request).url());
  const pending = JSON.parse(await page.evaluate(() => sessionStorage.getItem('expenses.oauth')));
  expect(pending.returnTo).toBe('/?event=Noel&tab=gifts#/e/12');

  await page.route(`${SUPABASE}/auth/v1/oauth/token`, (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({
      access_token: fakeToken({ sub: 'u1', email: 'me@example.com', role: 'authenticated', app_access: { expenses: 'member' } }),
      refresh_token: 'r', expires_in: 900, user: { id: 'u1', email: 'me@example.com' },
    }),
  }));
  await page.goto(`/auth/callback.html?code=c&state=${authorize.searchParams.get('state')}`);
  await expect(page.locator('#page-events')).toBeVisible();
  const url = new URL(page.url());
  expect([url.pathname, url.search, url.hash]).toEqual(['/', '?event=Noel&tab=gifts', '#/e/12']);
});
