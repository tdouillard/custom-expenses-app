import test from 'node:test';
import assert from 'node:assert/strict';
import { appAccessOf, decodeJwtPayload } from '../../src/core/access.js';

const b64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = (payload) => `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(payload)}.signature`;

test('decodes the payload of a JWT, including non-ASCII text', () => {
  const token = jwt({ sub: 'u1', email: 'zoé@example.com', app_access: { expenses: 'member' } });
  assert.equal(decodeJwtPayload(token).email, 'zoé@example.com');
});

test('reads the app_access claim, one key per app', () => {
  assert.deepEqual(appAccessOf(jwt({ app_access: { expenses: 'admin', library: 'member' } })), { expenses: 'admin', library: 'member' });
});

test('no claim, a malformed token or a claim that is not an object gives no access', () => {
  assert.deepEqual(appAccessOf(jwt({ sub: 'u1' })), {});
  assert.deepEqual(appAccessOf('not-a-token'), {});
  assert.deepEqual(appAccessOf(undefined), {});
  assert.deepEqual(appAccessOf(jwt({ app_access: ['expenses'] })), {});
  assert.equal(decodeJwtPayload('a.!!!.c'), null);
});

test('base64url output with every padding length decodes back to the same payload', () => {
  for (let n = 0; n < 8; n++) {
    const payload = { app_access: { expenses: 'admin' }, note: '?'.repeat(n) + '~~' };
    assert.deepEqual(decodeJwtPayload(jwt(payload)), payload);
  }
});
