/* auth/callback.html: the redirect target of the Hub sign-in. Checks the state, exchanges the code (PKCE), then returns to
   the page the user wanted. Every failure is shown here with a link back; nothing is sent to the server before the state check. */
import { t } from '../core/i18n.js';
import { createI18nStore } from '../stores/i18n.js';
import { SupabaseClient } from '../services/supabase.js';
import { DEFAULT_HUB_URL, finishSignIn, redirectUriFor } from './oauth.js';

const { supabaseUrl, supabaseKey, oauthClientId = '', hubUrl } = window.APP_CONFIG;
const $ = (id) => document.getElementById(id);
/* Where the failure links go: the app with its password form open, so they never bounce straight back into the Hub. */
const RETRY_URL = '/?password';

/* Applies the language saved on this device, as the app does. */
createI18nStore();
document.title = t('app.title');
$('sso-app').textContent = '💸 ' + t('app.title');
$('sso-title').textContent = t('sso.loading');

function show(title, text, link) {
  $('sso-title').textContent = title;
  $('sso-text').textContent = text;
  if (link) {
    $('sso-link').href = link.href;
    $('sso-link').textContent = link.label;
  }
}

const client = new SupabaseClient({ url: supabaseUrl, key: supabaseKey, oauthClientId });
const result = await finishSignIn({
  params: new URLSearchParams(location.search),
  client,
  storage: sessionStorage,
  redirectUri: redirectUriFor(location.origin),
});

if (result.ok) {
  location.replace(result.returnTo);
} else if (result.reason === 'denied') {
  show(t('noAccess.title'), t('sso.denied'), { href: hubUrl || DEFAULT_HUB_URL, label: t('sso.backToHub') });
} else if (result.reason === 'state') {
  show(t('login.title'), t('sso.stateError'), { href: RETRY_URL, label: t('sso.backToApp') });
} else {
  show(t('login.title'), t('sso.error', { message: result.message || '' }), { href: RETRY_URL, label: t('sso.backToApp') });
}
