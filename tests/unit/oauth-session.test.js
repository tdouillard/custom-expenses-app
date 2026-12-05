import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, SupabaseClient } from '../../src/services/supabase.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};
const json = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });

function client(handler, { oauthClientId = 'expenses-web' } = {}) {
  const calls = [];
  const fetchFn = async (url, opts) => { calls.push({ url, opts }); return handler(url, opts); };
  const c = new SupabaseClient({ url: 'https://p.supabase.co', key: 'pk', oauthClientId, storage: memory(), fetchFn, now: () => 1_000_000 });
  return { c, calls };
}

/* The test clock is 1_000_000 ms, i.e. 1000 s: expires_at is in seconds, as in the app. */
const oauthSession = (overrides = {}) => ({ access_token: 'old', refresh_token: 'r1', expires_at: 1600, user: { id: 'u1' }, via: 'oauth', ...overrides });
const passwordSession = (overrides = {}) => ({ access_token: 'old', refresh_token: 'r1', expires_at: 1600, user: { id: 'u1' }, ...overrides });

test('an OAuth session refreshes at the OAuth token endpoint with the client id and stays an OAuth session', async () => {
  const { c, calls } = client(() => json(200, { access_token: 'new', refresh_token: 'r2', expires_in: 900 }));
  c.session = oauthSession();
  await c.refresh();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://p.supabase.co/auth/v1/oauth/token');
  assert.equal(calls[0].opts.method, 'POST');
  assert.equal(calls[0].opts.headers['Content-Type'], 'application/x-www-form-urlencoded');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(calls[0].opts.body)), {
    grant_type: 'refresh_token', refresh_token: 'r1', client_id: 'expenses-web',
  });
  assert.equal(c.session.access_token, 'new');
  assert.equal(c.session.refresh_token, 'r2');
  assert.equal(c.session.via, 'oauth');
  assert.deepEqual(c.session.user, { id: 'u1' }, 'the user is kept when the response has none');
});

test('a password session keeps the GoTrue refresh endpoint and carries no OAuth marker', async () => {
  const { c, calls } = client(() => json(200, { access_token: 'new', refresh_token: 'r2', expires_in: 3600, user: { id: 'u1' } }));
  c.session = passwordSession();
  await c.refresh();
  assert.equal(calls[0].url, 'https://p.supabase.co/auth/v1/token?grant_type=refresh_token');
  assert.equal(calls[0].opts.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[0].opts.body), { refresh_token: 'r1' });
  assert.equal('via' in c.session, false);
});

test('an expired OAuth session is refreshed on the OAuth endpoint when its token is read', async () => {
  const { c, calls } = client(() => json(200, { access_token: 'new', refresh_token: 'r2', expires_in: 900 }));
  c.session = oauthSession({ expires_at: 900 });
  assert.equal(await c.accessToken(), 'new');
  assert.equal(calls[0].url, 'https://p.supabase.co/auth/v1/oauth/token');
});

test('a rejected OAuth refresh signs this app out', async () => {
  const { c } = client(() => json(400, { error: 'invalid_grant', error_description: 'Refresh token revoked' }));
  c.session = oauthSession();
  await assert.rejects(() => c.refresh(), (e) => e instanceof ApiError && e.status === 400);
  assert.equal(c.session, null);
});
