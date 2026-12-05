/* App access from the Supabase access token. The platform token hook writes `app_access` into the claims:
   {"expenses":"member"} or {"expenses":"admin"}, one key per app the user may use. No key = no access.
   Reading the payload here is not a security check: RLS in the database enforces access. This only decides what to show. */

export const APP_ID = 'expenses';

/* Payload (second segment) of a JWT, or null when the token is missing or malformed. Base64url, no library. */
export function decodeJwtPayload(token) {
  const part = String(token || '').split('.')[1];
  if (!part) return null;
  try {
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

/* The `app_access` claim as an object (`{}` when absent or not an object). */
export function appAccessOf(token) {
  const access = decodeJwtPayload(token)?.app_access;
  return access && typeof access === 'object' && !Array.isArray(access) ? access : {};
}
