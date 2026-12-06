import { appAccessOf } from '../core/access.js';
import { t } from '../core/i18n.js';

/* Authentication state shared by every component. Sign-in, the session and sign-out belong to the Hub kit (vendor/hub-kit):
   `auth` is createAuth() from the kit (sign-in through the Hub, access from the token), `client` its SupabaseClient.
   The store holds plain values and functions only: Alpine wraps stores in proxies, which would break the client's private fields. */
export function createAuthStore(auth, client) {
  return {
    user: null,
    ready: false,
    error: '',
    hubUrl: auth.hubUrl,

    /* "Sign in with your account" is offered only when this app has its OAuth client id (config.js). */
    get ssoEnabled() { return auth.ssoEnabled; },
    /* Signed in AND the token lists this app (app_access.expenses): otherwise the no-access page is shown. Read after init
       (`ready`), so the value follows the renewed token; `user` is read too, so a sign-out updates it at once. */
    get hasAccess() { void this.user; return this.ready && auth.hasAccess; },
    /* Role in this app from the token: 'admin' or 'member'. */
    get isAdmin() { return this.hasAccess && auth.role === 'admin'; },
    /* Administrator of the platform (app_access.platform = 'admin'): may open the Access section. */
    get isPlatformAdmin() { return this.hasAccess && appAccessOf(client.session?.access_token).platform === 'admin'; },

    get meta() { return this.user?.user_metadata || {}; },
    get displayName() { return auth.displayName; },
    get initials() {
      const parts = this.displayName.split(/[._\-+\s]+/).filter(Boolean);
      return (parts.length > 1 ? parts[0][0] + parts[1][0] : this.displayName.slice(0, 2) || '?').toUpperCase();
    },

    /* Runs when the store is registered (Alpine calls init). A signed-in user gets a renewed token: the token carries the app
       access, so a change made on the Hub shows at once. A refused refresh ends the session (the login page shows); a network
       failure keeps it. */
    async init() {
      if (client.user) {
        try { await client.refresh(); } catch { /* ended by the kit when refused; kept on a network error */ }
      }
      this.user = client.user;
      this.ready = true;
    },

    /* The data layer reports a refused token: the kit has dropped the session, so the page goes to the login page too. */
    checkSession() {
      if (this.user && !client.user) this.user = null;
    },

    /* Sends the browser to the Hub sign-in. It comes back to auth/callback.html, then to the page the user was on. */
    async signIn() {
      this.error = '';
      try {
        await auth.signIn();
      } catch (e) {
        this.error = e?.message || t('sso.error', { message: '' });
      }
    },

    /* Ends the session here, then the kit sends the browser to the Hub's sign-out page: the Hub sign-in card, then back to this
       app. The app never redirects anywhere else after this. */
    async signOut() {
      this.user = null;
      await auth.signOut();
    },

    /* The Hub's account page (name, photo, password, two-factor, language, sign-out everywhere, account deletion). */
    accountUrl() { return auth.accountUrl('/'); },
  };
}
