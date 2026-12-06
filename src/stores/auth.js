import { avatarPath } from '../core/avatar.js';
import { APP_ID, appAccessOf } from '../core/access.js';
import { DEFAULT_HUB_URL, beginSignIn } from '../auth/oauth.js';
import { t } from '../core/i18n.js';

/* Authentication state shared by every component. `client` is a SupabaseClient. `hubUrl` is the Hub (launcher and sign-in). */
export function createAuthStore(client, { location = globalThis.location, history = globalThis.history, hubUrl = DEFAULT_HUB_URL, sessionStore = globalThis.sessionStorage, win = globalThis.window } = {}) {
  return {
    user: null,
    ready: false,
    email: '',
    password: '',
    error: '',
    busy: false,
    /* The password form is hidden behind "Use password here" when the Hub sign-in is configured. */
    passwordOpen: false,
    hubUrl,

    /* "Sign in with your account" is offered only when this app has an OAuth client id on the Hub. */
    get ssoEnabled() { return Boolean(client.oauthClientId); },
    /* Redirects to the Hub's sign-in (the Supabase authorize endpoint), which comes back to auth/callback.html and then to
       the page the user was on (path, query and hash travel in the pending sign-in kept in sessionStorage).
       `auto` (the redirect done without a click) replaces the history entry, so Back from the Hub does not land on a page
       that would redirect again. A failure shows its message and the password form instead of leaving the splash up. */
    async signInWithAccount({ auto = false } = {}) {
      this.error = '';
      try {
        const url = await beginSignIn({ supabaseUrl: client.url, clientId: client.oauthClientId, origin: location.origin, returnTo: this.returnPath(), storage: sessionStore });
        if (auto) location.replace(url); else location.assign(url);
      } catch (e) {
        this.error = e?.message || t('sso.error', { message: '' });
        this.passwordOpen = true;
      }
    },
    /* The page to come back to after the Hub: the current one, without the `?password` switch and without auth fragments. */
    returnPath() {
      const params = new URLSearchParams(location?.search || '');
      params.delete('password');
      const query = params.toString();
      const hash = location?.hash || '';
      const keepHash = hash && !/^#\/(auth|forgot-password)|access_token|error=/.test(hash);
      return (location?.pathname || '/') + (query ? `?${query}` : '') + (keepHash ? hash : '');
    },

    /* Roles per app from the access token (`{}` when signed out). Read from the token, so it follows the next refresh. */
    get appAccess() { void this.user; return appAccessOf(client.session?.access_token); },
    /* Signed in, and the token lists this app: otherwise the no-access page is shown. */
    get hasAccess() { return Object.hasOwn(this.appAccess, APP_ID); },
    get isAdmin() { return this.appAccess[APP_ID] === 'admin'; },
    /* Administrator of the platform (app_access.platform = 'admin'): may open the Access section. */
    get isPlatformAdmin() { return this.appAccess.platform === 'admin'; },

    async init() {
      /* Coming back from the Hub with the browser's Back button can restore this page from the back/forward cache, frozen on
         the splash: show the login page instead (no new redirect, which would trap the user between the two pages). */
      win?.addEventListener?.('pageshow', (event) => { if (event.persisted && !this.user) this.ready = true; });
      try {
        if (await client.consumeHashSession(location?.hash)) history?.replaceState(null, '', location.pathname + location.search);
      } catch { /* an invalid link just leaves the login form */ }
      if (client.user) {
        try { await client.accessToken(); } catch { /* expired session: fall back to the login form */ }
      }
      this.user = client.user;
      /* `?password` opens the password form directly. */
      if (new URLSearchParams(location?.search || '').has('password')) this.passwordOpen = true;
      /* An error in the link's fragment (e.g. an expired email link) is shown on the login page, not skipped. */
      const linkError = this.hashError();
      if (linkError && !this.user) {
        this.error = t('auth.linkError', { message: linkError });
        this.passwordOpen = true;
        history?.replaceState(null, '', location.pathname + location.search);
      }
      /* Signed out with the Hub configured: go straight to the Hub (the splash stays up). When that fails, the error and the
         password form are shown. */
      if (!this.user && this.wantsHub()) {
        await this.signInWithAccount({ auto: true });
        if (!this.error) return;
      }
      this.ready = true;
    },
    /* The login page is skipped, except for password-reset links, links that carry an error, and the `?password` escape hatch. */
    wantsHub() {
      const hash = location?.hash || '';
      return this.ssoEnabled && !/^#\/(auth|forgot-password)/.test(hash) && !this.hashError() && !this.error
        && !new URLSearchParams(location?.search || '').has('password');
    },
    /* `#error=access_denied&error_code=otp_expired&error_description=...` (Supabase auth links): the readable part, or ''. */
    hashError() {
      const params = new URLSearchParams(String(location?.hash || '').replace(/^#/, ''));
      if (!params.has('error') && !params.has('error_code')) return '';
      return params.get('error_description') || params.get('error_code') || params.get('error');
    },
    /* After a failed token refresh the client has dropped its session while the page still shows the user: sign the page out
       too, and go to the Hub (or show the login page) like for any signed-out visit. */
    async checkSession() {
      if (!this.user || client.user) return;
      this.user = null;
      if (this.wantsHub()) {
        await this.signInWithAccount({ auto: true });
        if (!this.error) return;
      }
      this.error ||= t('error.sessionExpired');
      this.passwordOpen = true;
    },

    async submit() {
      this.error = '';
      this.busy = true;
      try {
        await client.signIn(this.email.trim(), this.password);
        this.user = client.user;
        if (this.user) this.password = '';
      } catch (e) {
        this.error = e.message;
      } finally {
        this.busy = false;
      }
    },

    get meta() { return this.user?.user_metadata || {}; },
    get displayName() { return this.meta.username || (this.user?.email || '').split('@')[0]; },
    get initials() {
      const parts = this.displayName.split(/[._\-+\s]+/).filter(Boolean);
      return (parts.length > 1 ? parts[0][0] + parts[1][0] : this.displayName.slice(0, 2) || '?').toUpperCase();
    },

    /* Each of these throws an ApiError with a readable message on failure. */
    async saveProfile({ username, language }) {
      this.user = await client.updateUser({ data: { username: username.trim(), language } });
    },
    /* Emails a one-time code to the current address; the code must be given back to changeEmail. */
    async requestEmailCode() { await client.reauthenticate(); },
    async changeEmail(email, code) {
      this.user = await client.updateUser({ email: email.trim(), nonce: code }, { redirectTo: location?.origin + location?.pathname });
    },
    async signOutOthers() { await client.signOutOthers(); },
    async sendPasswordCode() { await client.reauthenticate(); },
    async changePassword(password, nonce) {
      this.user = await client.updateUser(nonce ? { password, nonce } : { password });
    },

    async uploadAvatar(blob) {
      await client.uploadObject('avatars', avatarPath(this.user.id), blob);
    },
    async removeAvatar() {
      await client.removeObject('avatars', avatarPath(this.user.id));
    },
    /* Short-lived link to the photo, or '' when there is none. */
    async avatarUrl() {
      if (!this.user) return '';
      try { return await client.signedUrl('avatars', avatarPath(this.user.id), 3600); } catch { return ''; }
    },

    /* Removes the photo, then the account itself (server-side checks in delete_my_account). */
    async deleteAccount() {
      await client.removeObject('avatars', avatarPath(this.user.id));
      await client.rest('/rpc/delete_my_account', { method: 'POST', schema: 'public', body: {} });
      client.forgetSession();
      this.user = null;
    },

    async resetPassword(email) {
      await client.resetPasswordForEmail(email.trim(), {
        redirectTo: location?.origin + location?.pathname + '#/auth/reset-password',
      });
    },

    async signOut() {
      await client.signOut();
      this.user = null;
      /* With the Hub configured, leave for the Hub itself (not its sign-in endpoint, which would sign the user straight
         back in while the Hub session is open). Without it, the login page is shown. */
      if (this.ssoEnabled) location.replace(this.hubUrl);
    },
  };
}
