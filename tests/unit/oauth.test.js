import test from 'node:test';
import assert from 'node:assert/strict';
import { beginSignIn, buildAuthorizeUrl, finishSignIn, redirectUriFor, safeReturnTo, OAUTH_KEY } from '../../src/auth/oauth.js';
import { challengeFor } from '../../src/auth/pkce.js';
import { SupabaseClient } from '../../src/services/supabase.js';
import en from '../../src/i18n/en.js';
import fr from '../../src/i18n/fr.js';
import de from '../../src/i18n/de.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};
const json = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });
const fixedRandom = { getRandomValues: (a) => a.fill(7) && a };

const SUPABASE = 'https://p.supabase.co';
const CLIENT_ID = 'expenses-web';
const ORIGIN = 'https://expenses.tdouillard.fr';
const REDIRECT = ORIGIN + '/auth/callback.html';

function setup(handler) {
  const calls = [];
  const fetchFn = async (url, opts) => { calls.push({ url, opts }); return handler(url, opts); };
  const storage = memory();
  const client = new SupabaseClient({ url: SUPABASE, key: 'pk', oauthClientId: CLIENT_ID, storage, fetchFn, now: () => 1_000_000 });
  return { client, calls, storage, session: memory() };
}

/* Starts a sign-in the way the sign-in button does, and returns the authorize URL parameters. */
async function begin(session, returnTo) {
  const url = new URL(await beginSignIn({ supabaseUrl: SUPABASE, clientId: CLIENT_ID, origin: ORIGIN, storage: session, returnTo }));
  return { url, state: url.searchParams.get('state') };
}

test('the authorize URL carries the PKCE and state parameters the Hub expects', () => {
  const url = new URL(buildAuthorizeUrl({ supabaseUrl: SUPABASE + '/', clientId: CLIENT_ID, redirectUri: REDIRECT, state: 'st', challenge: 'ch' }));
  assert.equal(url.origin + url.pathname, 'https://p.supabase.co/auth/v1/oauth/authorize');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT,
    state: 'st',
    code_challenge: 'ch',
    code_challenge_method: 'S256',
  });
});

test('the redirect URI is the callback page of the origin', () => {
  assert.equal(redirectUriFor('http://localhost:3003'), 'http://localhost:3003/auth/callback.html');
});

test('beginSignIn keeps the verifier and state, and sends the matching S256 challenge', async () => {
  const session = memory();
  const { url, state } = await begin(session, '/#/events');
  const pending = JSON.parse(session.getItem(OAUTH_KEY));
  assert.equal(pending.verifier.length, 86);
  assert.equal(pending.state, state);
  assert.equal(pending.returnTo, '/#/events');
  assert.equal(url.searchParams.get('code_challenge'), await challengeFor(pending.verifier));
  assert.equal(url.searchParams.get('redirect_uri'), REDIRECT);
  // Fresh values on every attempt
  const again = await beginSignIn({ supabaseUrl: SUPABASE, clientId: CLIENT_ID, origin: ORIGIN, storage: session, random: fixedRandom });
  assert.match(again, /state=/);
});

test('only same-site paths are accepted as the page to return to', () => {
  assert.equal(safeReturnTo('/'), '/');
  assert.equal(safeReturnTo('/#/events'), '/#/events');
  for (const bad of ['//evil.example', 'https://evil.example', '/\\evil.example', 'events', undefined, null, 42]) {
    assert.equal(safeReturnTo(bad), '/', String(bad));
  }
});

test('a successful callback exchanges the code with the verifier and stores an OAuth session', async () => {
  const { client, calls, storage, session } = setup(() => json(200, {
    access_token: 'at', refresh_token: 'rt', expires_in: 3600, user: { id: 'u1', email: 'me@example.com' },
  }));
  const { state } = await begin(session, '/#/events');
  const { verifier } = JSON.parse(session.getItem(OAUTH_KEY));
  const params = new URLSearchParams({ code: 'the-code', state });

  const result = await finishSignIn({ params, client, storage: session, redirectUri: REDIRECT });

  assert.deepEqual(result, { ok: true, returnTo: '/#/events' });
  const [call] = calls;
  assert.equal(call.url, SUPABASE + '/auth/v1/oauth/token');
  assert.equal(call.opts.method, 'POST');
  assert.equal(call.opts.headers['Content-Type'], 'application/x-www-form-urlencoded');
  assert.equal(call.opts.headers.apikey, 'pk');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(call.opts.body)), {
    grant_type: 'authorization_code', code: 'the-code', client_id: CLIENT_ID, redirect_uri: REDIRECT, code_verifier: verifier,
  });
  assert.deepEqual(JSON.parse(storage.getItem('expenses.session')), {
    access_token: 'at', refresh_token: 'rt', expires_at: 1000 + 3600, user: { id: 'u1', email: 'me@example.com' }, via: 'oauth',
  });
  assert.equal(session.getItem(OAUTH_KEY), null, 'the pending sign-in is removed after use');
});

test('a token response without a user fetches the user with the new access token', async () => {
  const { client, calls, storage, session } = setup((url) => url.endsWith('/auth/v1/user')
    ? json(200, { id: 'u2', email: 'ana@example.com' })
    : json(200, { access_token: 'at', refresh_token: 'rt', expires_in: 60 }));
  const { state } = await begin(session);
  await finishSignIn({ params: new URLSearchParams({ code: 'c', state }), client, storage: session, redirectUri: REDIRECT });
  assert.equal(calls[1].url, SUPABASE + '/auth/v1/user');
  assert.equal(calls[1].opts.headers.Authorization, 'Bearer at');
  assert.equal(JSON.parse(storage.getItem('expenses.session')).user.id, 'u2');
});

test('a state mismatch is refused before anything is sent, and the pending sign-in is dropped', async () => {
  const { client, calls, storage, session } = setup(() => json(200, {}));
  await begin(session);
  const result = await finishSignIn({ params: new URLSearchParams({ code: 'c', state: 'forged' }), client, storage: session, redirectUri: REDIRECT });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'state');
  assert.equal(calls.length, 0);
  assert.equal(storage.getItem('expenses.session'), null);
  assert.equal(session.getItem(OAUTH_KEY), null);
});

test('a callback without a pending sign-in (opened directly) is refused', async () => {
  const { client, calls, storage, session } = setup(() => json(200, {}));
  const result = await finishSignIn({ params: new URLSearchParams({ code: 'c', state: 'x' }), client, storage: session, redirectUri: REDIRECT });
  assert.equal(result.reason, 'state');
  assert.equal(calls.length, 0);
  assert.equal(storage.getItem('expenses.session'), null);
});

test('access_denied from the Hub is reported as denied, with no session stored', async () => {
  const { client, calls, storage, session } = setup(() => json(200, {}));
  const { state } = await begin(session, '/');
  const result = await finishSignIn({
    params: new URLSearchParams({ error: 'access_denied', error_description: 'no access', state }), client, storage: session, redirectUri: REDIRECT,
  });
  assert.deepEqual(result, { ok: false, reason: 'denied', returnTo: '/' });
  assert.equal(calls.length, 0);
  assert.equal(storage.getItem('expenses.session'), null);
});

test('other OAuth errors are reported with their description', async () => {
  const { client, storage, session } = setup(() => json(200, {}));
  const { state } = await begin(session);
  const result = await finishSignIn({
    params: new URLSearchParams({ error: 'server_error', error_description: 'Hub unavailable', state }), client, storage: session, redirectUri: REDIRECT,
  });
  assert.equal(result.reason, 'error');
  assert.equal(result.message, 'Hub unavailable');
  assert.equal(storage.getItem('expenses.session'), null);
});

test('a rejected code is reported and no session is stored', async () => {
  const { client, storage, session } = setup(() => json(400, { error: 'invalid_grant', error_description: 'Code expired' }));
  const { state } = await begin(session);
  const result = await finishSignIn({ params: new URLSearchParams({ code: 'old', state }), client, storage: session, redirectUri: REDIRECT });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'error');
  assert.equal(result.message, 'Code expired');
  assert.equal(storage.getItem('expenses.session'), null);
});

test('the sign-in and no-access strings exist in all three languages', () => {
  const keys = ['menu.hub', 'sso.signIn', 'sso.usePassword', 'sso.deleteEverywhere', 'sso.loading', 'sso.stateError', 'sso.error', 'sso.denied', 'sso.backToApp', 'sso.backToHub'];
  for (const [name, dict] of Object.entries({ en, fr, de })) {
    for (const key of keys) assert.ok(typeof dict[key] === 'string' && dict[key].length > 0, `${name} ${key}`);
  }
});
