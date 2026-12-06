import * as format from './core/format.js';
import { t } from './core/i18n.js';
import { loadIncludes, loadScript } from './core/include.js';
import { initDropdowns } from '../vendor/pebble/dropdown.js';
import { SupabaseClient, createAuth, DEFAULT_HUB_URL } from '../vendor/hub-kit/index.js';
import { APP_ID } from './core/access.js';
import { StateRepository } from './services/repository.js';
import { AdminRepository } from './services/admin.js';
import { AccessRepository, createAccessStore } from './services/access.js';
import { createAdminStore } from './stores/admin.js';
import { createI18nStore } from './stores/i18n.js';
import { adminPage } from './components/admin/admin.js';
import { accessAdmin } from './components/admin/access.js';
import { noAccessPage } from './components/no-access/no-access.js';
import { createAuthStore } from './stores/auth.js';
import { createDataStore } from './stores/data.js';
import { createNavStore } from './stores/nav.js';
import { paintIcon } from './core/icons.js';
import { initTheme } from './core/theme.js';
import { appShell } from './components/app-shell/app-shell.js';
import { expenseDialog } from './components/expense-dialog/expense-dialog.js';
import { eventsPage } from './components/events/events.js';
import { eventPage } from './components/event/event.js';
import { balancesPage } from './components/balances/balances.js';
import { activityPage } from './components/activity/activity.js';
import { rowHelpers } from './components/event/rows.js';
import { importDialog } from './components/import-dialog/import-dialog.js';
import { manageDialog } from './components/manage-dialog/manage-dialog.js';
import { shareDialog } from './components/share-dialog/share-dialog.js';
import { settleDialog } from './components/settle-dialog/settle-dialog.js';

initTheme();
const { supabaseUrl, supabaseKey, oauthClientId = '', hubUrl, storageKey, oauthStorageKey } = window.APP_CONFIG;
/* The session is the Hub kit's (sign-in through the Hub, see config.js); the tables are in the `expenses` schema. */
const client = new SupabaseClient({ url: supabaseUrl, key: supabaseKey, schema: 'expenses', oauthClientId, storageKey });
const auth = createAuth(client, { hubUrl: hubUrl || DEFAULT_HUB_URL, appId: APP_ID, oauthStorageKey });

await loadIncludes();

/* Rounded dropdowns (Pebble) over every <select>, including the ones Alpine renders later. */
initDropdowns({ selector: 'select' });

document.addEventListener('alpine:init', () => {
  const { Alpine } = window;
  Alpine.store('i18n', createI18nStore());
  /* Reading the store's language makes every binding that uses $t or $fmt re-render when it changes. */
  Alpine.magic('t', () => (key, vars) => { void Alpine.store('i18n').lang; return t(key, vars); });
  Alpine.magic('fmt', () => { void Alpine.store('i18n').lang; return format; });
  Alpine.store('data', createDataStore(new StateRepository(client)));
  Alpine.store('auth', createAuthStore(auth, client));
  /* A failed token refresh drops the client's session: the auth store then signs the user out of the page. */
  Alpine.store('data').onRequestError = () => Alpine.store('auth').checkSession();
  Alpine.store('admin', createAdminStore(new AdminRepository(client)));
  Alpine.store('access', createAccessStore(new AccessRepository(client)));
  Alpine.store('nav', createNavStore(
    (name) => Alpine.store('data').isGiftEvent(name),
    (name) => Alpine.store('data').isAnniversaryEvent(name)
  ));
  /* <svg class="pb-icon" x-icon="plus"> draws a Pebble outline icon; the expression may be dynamic. */
  Alpine.directive('icon', (el, { expression }, { effect, evaluateLater }) => {
    const known = /^[a-z-]+$/.test(expression);
    if (known) { paintIcon(el, expression); return; }
    const get = evaluateLater(expression);
    effect(() => get((name) => paintIcon(el, name)));
  });
  /* Shared helpers for expense / payment rows ($row.tags(e), $row.initials(name)…). */
  Alpine.magic('row', () => rowHelpers);
  Object.entries({ noAccessPage, adminPage, accessAdmin, appShell, activityPage, balancesPage, eventPage, eventsPage, expenseDialog, importDialog, manageDialog, shareDialog, settleDialog })
    .forEach(([name, factory]) => Alpine.data(name, factory));
});

await loadScript('vendor/alpine.min.js');
