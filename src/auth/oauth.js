/* "Sign in with your account": OAuth 2.1 authorization code + PKCE through the Supabase OAuth server, whose consent
   page is the Hub. Pure logic: storage, fetch and randomness come from the caller (see tests/unit/oauth.test.js). */
import { createState, createVerifier, challengeFor } from './pkce.js';

/* sessionStorage key of the pending sign-in: { verifier, state, returnTo }. Removed as soon as the callback reads it. */
export const OAUTH_KEY = 'expenses.oauth';
export const CALLBACK_PATH = '/auth/callback.html';
/* Used when config.js has no hubUrl. Kept in step with scripts/env.js (DEFAULT_HUB_URL). */
export const DEFAULT_HUB_URL = 'https://hub.tdouillard.fr/';

/* Registered redirect URIs: https://expenses.tdouillard.fr/auth/callback.html and http://localhost:<dev port>/auth/callback.html. */
export const redirectUriFor = (origin) => origin + CALLBACK_PATH;

/* Only same-site paths may be the page to return to (never an absolute or protocol-relative URL). */
export function safeReturnTo(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') ? value : '/';
}

export function buildAuthorizeUrl({ supabaseUrl, clientId, redirectUri, state, challenge }) {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  return `${supabaseUrl.replace(/\/$/, '')}/auth/v1/oauth/authorize?${params}`;
}

/* Starts a sign-in: stores the verifier and state, returns the authorize URL to navigate to. */
export async function beginSignIn({ supabaseUrl, clientId, origin, returnTo = '/', storage, random, subtle }) {
  const verifier = createVerifier(random);
  const state = createState(random);
  const challenge = await challengeFor(verifier, subtle);
  storage.setItem(OAUTH_KEY, JSON.stringify({ verifier, state, returnTo: safeReturnTo(returnTo) }));
  return buildAuthorizeUrl({ supabaseUrl, clientId, redirectUri: redirectUriFor(origin), state, challenge });
}

/* Callback logic. `params` is the query string of the callback URL. `client` is a SupabaseClient (exchangeCode).
   Returns { ok: true, returnTo } or { ok: false, reason, returnTo, message? } where reason is:
   'state' (no pending sign-in or mismatch), 'denied' (the Hub refused access to this app), 'error' (anything else). */
export async function finishSignIn({ params, client, storage, redirectUri }) {
  let pending = null;
  try { pending = JSON.parse(storage.getItem(OAUTH_KEY)); } catch { pending = null; }
  storage.removeItem(OAUTH_KEY);
  const returnTo = safeReturnTo(pending?.returnTo);

  const state = params.get('state');
  if (!pending?.state || !state || pending.state !== state) return { ok: false, reason: 'state', returnTo };
  if (params.get('error') === 'access_denied') return { ok: false, reason: 'denied', returnTo };
  if (params.get('error')) return { ok: false, reason: 'error', returnTo, message: params.get('error_description') || params.get('error') };

  const code = params.get('code');
  if (!code) return { ok: false, reason: 'error', returnTo, message: '' };
  try {
    await client.exchangeCode({ code, verifier: pending.verifier, redirectUri });
    return { ok: true, returnTo };
  } catch (e) {
    return { ok: false, reason: 'error', returnTo, message: e.message };
  }
}
