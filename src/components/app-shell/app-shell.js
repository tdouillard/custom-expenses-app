import { t } from '../../core/i18n.js';
import { toggleTheme } from '../../core/theme.js';
import * as format from '../../core/format.js';

/* Root component: loads the user's data once signed in and clears it on sign-out. */
export const appShell = () => ({
  page: 'login', // 'login' | 'forgot-password'
  theme: document.documentElement.dataset.theme || 'light',

  init() {
    const updatePage = () => {
      this.page = location.hash.includes('forgot') ? 'forgot-password' : 'login';
    };
    updatePage();
    window.addEventListener('hashchange', updatePage);

    const start = () => {
      const saved = this.$store.auth.meta.language;
      if (saved) this.$store.i18n.set(saved);
      // Without app access the no-access page is shown: there is nothing to load.
      if (!this.$store.auth.hasAccess) return;
      this.$store.data.load(); this.$store.admin.init(this.$store.auth.isAdmin);
    };
    this.$watch('$store.auth.user', (user) => {
      if (user) return start();
      this.$store.data.reset();
      this.$store.admin.reset();
      this.$store.nav.reset();
    });
    if (this.$store.auth.user) start();
  },

  /* Member name of the signed-in user ('' when no member is linked to the account). */
  get me() { return this.$store.data.memberOf(this.$store.auth.user?.id); },

  /* Title in the top bar: the event name on an event page, otherwise the page name. */
  pageTitle() {
    const nav = this.$store.nav;
    if (nav.view === 'event') return nav.event;
    return t({ events: 'nav.events', balances: 'nav.balances', activity: 'nav.activity', admin: 'nav.admin', account: 'account.title' }[nav.view] || 'app.title');
  },

  /* "You're owed €12" under the title, or the app name when the account is not linked to a member. */
  statusLine() {
    void this.$store.i18n.lang;
    if (!this.me) return t('app.title');
    const v = this.$store.data.standing('', false).balances[this.me] ?? 0;
    return t(v > 0.004 ? 'you.owed' : v < -0.004 ? 'you.owe' : 'you.settled', { amount: format.eur(Math.abs(v)) });
  },

  toggleTheme() { this.theme = toggleTheme(); },

  /* Opens the expense sheet, pre-filled with the event being viewed. */
  addExpense() {
    const nav = this.$store.nav;
    this.$dispatch('open-expense', { event: nav.view === 'event' ? nav.event : '' });
  },

  /* Language chosen in the user menu or on the sign-in page: applied at once and saved to the account when signed in. */
  async setLanguage(code) {
    this.$store.i18n.set(code);
    if (!this.$store.auth.user) return;
    try {
      await this.$store.auth.saveProfile({ username: this.$store.auth.meta.username || '', language: code });
    } catch (e) {
      this.$store.data.error = t('language.saveError', { message: e.message });
    }
  },
});
