import test from 'node:test';
import assert from 'node:assert/strict';
import { base64url, challengeFor, createState, createVerifier } from '../../src/auth/pkce.js';

test('base64url uses the URL alphabet and drops padding', () => {
  assert.equal(base64url(new Uint8Array([0xfb, 0xff])), '-_8');
  assert.equal(base64url(new Uint8Array([])), '');
});

test('the S256 challenge matches the RFC 7636 appendix B vector', async () => {
  // Value verified with node:crypto (sha256 + base64url of the verifier)
  assert.equal(
    await challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),
    'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  );
});

test('a verifier is 64 random bytes: 86 characters from the unreserved set', () => {
  const random = { getRandomValues: (a) => a.fill(255) && a };
  const verifier = createVerifier(random);
  assert.equal(verifier.length, 86);
  assert.match(verifier, /^[A-Za-z0-9_-]+$/);
});

test('verifiers and states differ between calls with real randomness', () => {
  assert.notEqual(createVerifier(), createVerifier());
  assert.notEqual(createState(), createState());
  assert.match(createState(), /^[A-Za-z0-9_-]{22}$/);
});
