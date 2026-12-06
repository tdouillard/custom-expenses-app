import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthStore } from '../../src/stores/auth.js';
import { SupabaseClient } from '../../vendor/hub-kit/client.js';
import { createAuth } from '../../vendor/hub-kit/auth.js';

/* The store runs on the real Hub kit (client and auth); only the browser (storage, fetch, location) is faked. */
const HUB = 'https://hub.example/';
const STORAGE_KEY = 'expenses.hub-session';
const OAUTH_STORAGE_KEY = 'expenses.oauth';
const NOW = 1_000_000_000; // ms; the session expires well after it

const b64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const tokenWith = (appAccess, extra = {}) => `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: 'u1', app_access: appAccess, ...extra })}.sig`;

const memory = (initial = {}) => {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), has: (k) => m.has(k) };
};

const json = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });

function setup({ appAccess = { expenses: 'member' }, oauthClientId = 'client-expenses', fetchReply, signedIn = true, sessionStorage = memory() } = {}) {
  const session = signedIn ? {
    access_token: tokenWith(appAccess),
    refresh_token: 'refresh-1',
    expires_at: NOW / 1000 + 3600,
    user: { id: 'u1', email: 'ana@example.com', user_metadata: { username: 'ana' } },
    via: 'oauth',
  } : null;
  const storage = memory(session ? { [STORAGE_KEY]: JSON.stringify(session) } : {});
  const requests = [];
  const fetchFn = async (url, opts) => {
    requests.push({ url, opts });
    return fetchReply ? fetchReply(url, opts) : json(500, { message: 'unexpected call' });
  };
  const client = new SupabaseClient({
    url: 'https://p.supabase.co', key: 'pk', schema: 'expenses', oauthClientId, storageKey: STORAGE_KEY, storage, fetchFn, now: () => NOW,
  });
  const location = {
    origin: 'https://app.example', pathname: '/', search: '', hash: '', href: 'https://app.example/',
    assign(url) { this.href = url; },
  };
  const auth = createAuth(client, { hubUrl: HUB, appId: 'expenses', location, sessionStore: sessionStorage, oauthStorageKey: OAUTH_STORAGE_KEY });
  const store = createAuthStore(auth, client);
  return { store, auth, client, storage, sessionStorage, requests, location };
}

test('hasAccess comes from the token: the app listed in app_access, with its role', async () => {
  const member = setup({ appAccess: { expenses: 'member' } });
  await member.store.init();
  assert.equal(member.store.hasAccess, true);
  assert.equal(member.store.isAdmin, false);

  const admin = setup({ appAccess: { expenses: 'admin', platform: 'admin' } });
  await admin.store.init();
  assert.equal(admin.store.isAdmin, true);
  assert.equal(admin.store.isPlatformAdmin, true);
});

test('a signed-in user whose token does not list the app has no access (the no-access page)', async () => {
  const { store } = setup({ appAccess: { library: 'member' } });
  await store.init();
  assert.equal(store.user.email, 'ana@example.com');
  assert.equal(store.hasAccess, false);
  assert.equal(store.isAdmin, false);
});

test('init renews the token once, so access granted since the last visit shows', async () => {
  const fresh = tokenWith({ expenses: 'admin' });
  const { store, requests } = setup({
    appAccess: { library: 'member' },
    fetchReply: () => json(200, { access_token: fresh, refresh_token: 'refresh-2', expires_in: 3600 }),
  });
  await store.init();
  const refreshes = requests.filter((r) => r.url.endsWith('/auth/v1/oauth/token'));
  assert.equal(refreshes.length, 1);
  assert.match(refreshes[0].opts.body, /grant_type=refresh_token/);
  assert.match(refreshes[0].opts.body, /client_id=client-expenses/);
  assert.equal(store.hasAccess, true);
  assert.equal(store.isAdmin, true);
  assert.equal(store.ready, true);
});

test('init keeps the session when the renewal fails on the network', async () => {
  const { store, client } = setup({
    fetchReply: () => { throw new TypeError('offline'); },
  });
  await store.init();
  assert.equal(store.user.email, 'ana@example.com');
  assert.ok(client.user);
});

test('init drops the session when the Hub refuses the renewal (the login page then shows)', async () => {
  const { store, client } = setup({
    fetchReply: () => json(400, { error: 'invalid_grant', error_description: 'Refresh token revoked' }),
  });
  await store.init();
  assert.equal(store.user, null);
  assert.equal(client.user, null);
  assert.equal(store.ready, true);
});

test('signed out: the login page offers the Hub sign-in, which sends the browser to the Hub authorize endpoint', async () => {
  const { store, location, sessionStorage } = setup({ signedIn: false });
  await store.init();
  assert.equal(store.user, null);
  assert.equal(store.ssoEnabled, true);
  await store.signIn();
  assert.match(location.href, /^https:\/\/p\.supabase\.co\/auth\/v1\/oauth\/authorize\?/);
  const params = new URL(location.href).searchParams;
  assert.equal(params.get('client_id'), 'client-expenses');
  assert.equal(params.get('redirect_uri'), 'https://app.example/auth/callback.html');
  assert.equal(params.get('code_challenge_method'), 'S256');
  const pending = JSON.parse(sessionStorage.getItem(OAUTH_STORAGE_KEY));
  assert.equal(pending.returnTo, '/');
  assert.equal(store.error, '');
});

test('sign-in without an OAuth client id shows an error and does not navigate', async () => {
  const { store, location } = setup({ signedIn: false, oauthClientId: '' });
  await store.init();
  await store.signIn();
  assert.equal(location.href, 'https://app.example/');
  assert.match(store.error, /OAuth client id/);
});

test('sign-out ends the session here and sends the browser to the Hub sign-out page, never to the Hub home', async () => {
  const { store, client, location } = setup({
    fetchReply: () => json(204, null),
  });
  await store.init();
  await store.signOut();
  assert.equal(client.user, null);
  assert.equal(store.user, null);
  assert.ok(location.href.startsWith(`${HUB}signout/?return=`), location.href);
  assert.notEqual(location.href, HUB);
  /* After the Hub's sign-out page and its sign-in card, the Hub returns to this app's sign-in (and then to the start page). */
  const back = new URL(decodeURIComponent(location.href.split('?return=')[1]));
  assert.equal(back.origin, 'https://p.supabase.co');
  assert.equal(back.pathname, '/auth/v1/oauth/authorize');
  assert.equal(back.searchParams.get('redirect_uri'), 'https://app.example/auth/callback.html');
});

test('checkSession: a session the kit dropped signs the page out', async () => {
  const { store, client } = setup();
  await store.init();
  assert.equal(store.user.email, 'ana@example.com');
  store.checkSession();
  assert.equal(store.user.email, 'ana@example.com');
  client.forgetSession();
  store.checkSession();
  assert.equal(store.user, null);
});

test('the account page is the Hub account page, returning to the app start', async () => {
  const { store } = setup();
  await store.init();
  assert.equal(store.accountUrl(), `${HUB}account?return=%2F`);
});
