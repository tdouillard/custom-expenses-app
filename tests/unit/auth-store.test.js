import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthStore } from '../../src/stores/auth.js';
import { OAUTH_KEY } from '../../src/auth/oauth.js';

const HUB = 'https://hub.example/';

function setup({ href = '/', user = null, oauthClientId = 'expenses-web', accessToken = async () => 'tok', random } = {}) {
  const url = new URL(href, 'https://app.example');
  const calls = { assign: [], replace: [], replaceState: [] };
  const location = {
    origin: url.origin, pathname: url.pathname, search: url.search, hash: url.hash,
    assign: (u) => calls.assign.push(u), replace: (u) => calls.replace.push(u),
  };
  const history = { replaceState: (...a) => calls.replaceState.push(a) };
  const store = new Map();
  const sessionStore = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const listeners = {};
  const win = { addEventListener: (name, fn) => { listeners[name] = fn; } };
  const client = { url: 'https://p.supabase.co', oauthClientId, user, session: user ? { access_token: 't' } : null, consumeHashSession: async () => false, accessToken };
  const auth = createAuthStore(client, { location, history, hubUrl: HUB, sessionStore, win });
  return { auth, client, calls, sessionStore, listeners, location };
}

test('signed out with the Hub configured: the redirect replaces the history entry (no back-button trap)', async () => {
  const { auth, calls } = setup();
  await auth.init();
  assert.equal(calls.replace.length, 1);
  assert.equal(calls.assign.length, 0);
  assert.match(calls.replace[0], /\/auth\/v1\/oauth\/authorize\?/);
  assert.equal(auth.ready, false); // the splash stays up while the browser leaves
});

test('the explicit button uses assign', async () => {
  const { auth, calls } = setup({ href: '/?password' });
  await auth.signInWithAccount();
  assert.equal(calls.assign.length, 1);
  assert.equal(calls.replace.length, 0);
});

test('a failing redirect shows the error and the password form instead of staying on the splash', async () => {
  const { auth, calls, sessionStore } = setup();
  sessionStore.setItem = () => { throw new Error('storage is full'); };
  await auth.init();
  assert.equal(auth.ready, true);
  assert.equal(auth.error, 'storage is full');
  assert.equal(auth.passwordOpen, true);
  assert.equal(calls.replace.length + calls.assign.length, 0);
});

test('?password opens the password form directly and does not redirect', async () => {
  const { auth, calls } = setup({ href: '/?password' });
  await auth.init();
  assert.equal(auth.ready, true);
  assert.equal(auth.passwordOpen, true);
  assert.equal(calls.replace.length, 0);
});

test('without an OAuth client id there is no redirect and the form is not behind a button', async () => {
  const { auth, calls } = setup({ oauthClientId: '' });
  await auth.init();
  assert.equal(auth.ready, true);
  assert.equal(auth.ssoEnabled, false);
  assert.equal(calls.replace.length, 0);
});

test('an error in the URL fragment (expired email link) is shown, not skipped to the Hub', async () => {
  const { auth, calls } = setup({ href: '/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired' });
  await auth.init();
  assert.equal(calls.replace.length, 0);
  assert.equal(auth.ready, true);
  assert.equal(auth.passwordOpen, true);
  assert.match(auth.error, /Email link is invalid or has expired/);
  assert.equal(calls.replaceState.length, 1); // the fragment is cleared so a reload goes to the Hub again
});

test('password reset links still skip the Hub', async () => {
  const { auth, calls } = setup({ href: '/#/auth/reset-password' });
  await auth.init();
  assert.equal(calls.replace.length, 0);
  assert.equal(auth.ready, true);
});

test('a deep link (path, query and hash) is kept as the page to come back to', async () => {
  const { auth, sessionStore } = setup({ href: '/?event=Noel&tab=gifts#/e/12' });
  await auth.init();
  assert.equal(JSON.parse(sessionStore.getItem(OAUTH_KEY)).returnTo, '/?event=Noel&tab=gifts#/e/12');
});

test('the return path drops ?password and auth fragments', () => {
  assert.equal(setup({ href: '/?password&x=1' }).auth.returnPath(), '/?x=1');
  assert.equal(setup({ href: '/#/auth/reset-password' }).auth.returnPath(), '/');
  assert.equal(setup({ href: '/#access_token=a&refresh_token=b' }).auth.returnPath(), '/');
});

test('back/forward cache restore of the frozen splash shows the login page, without a new redirect', async () => {
  const { auth, calls, listeners } = setup({ href: '/?password' });
  auth.ready = false;
  await auth.init();
  auth.ready = false;
  listeners.pageshow({ persisted: false });
  assert.equal(auth.ready, false);
  listeners.pageshow({ persisted: true });
  assert.equal(auth.ready, true);
  assert.equal(calls.replace.length + calls.assign.length, 0);
});

test('checkSession: a dropped client session signs the page out and sends it to the Hub', async () => {
  const { auth, client, calls } = setup({ user: { id: 'u1' } });
  await auth.init();
  assert.equal(auth.user.id, 'u1');
  await auth.checkSession();
  assert.equal(auth.user.id, 'u1'); // the client still has its session: nothing happens
  client.user = null;
  await auth.checkSession();
  assert.equal(auth.user, null);
  assert.equal(calls.replace.length, 1);
});

test('checkSession without the Hub shows the login form with a message', async () => {
  const { auth, client } = setup({ user: { id: 'u1' }, oauthClientId: '' });
  await auth.init();
  client.user = null;
  await auth.checkSession();
  assert.equal(auth.user, null);
  assert.equal(auth.error, 'Session expired.');
});
