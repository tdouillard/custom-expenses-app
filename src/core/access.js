/* App access from the Supabase access token. The platform token hook writes `app_access` into the claims:
   {"expenses":"member"} or {"expenses":"admin"}, one key per app the user may use. No key = no access.
   The decoding lives in the Hub kit (vendor/hub-kit/access.js); this file names the app. Reading the payload is not a security
   check: RLS in the database enforces access. This only decides what to show. */

export const APP_ID = 'expenses';
export { decodeJwtPayload, appAccessOf } from '../../vendor/hub-kit/access.js';
