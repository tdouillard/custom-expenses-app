/* Language and theme, from the Hub kit (vendor/hub-kit/prefs.js): shared by every app, so a choice made here follows the user to the
   other apps and back. This module is the one place the app imports them from. It also moves the choices an older version of this
   app saved under its own keys (expenses.theme, expenses.language) to the kit's keys. */
import {
  applyTheme, languageFromUser, LANG_KEY, onPrefsChange, readPrefsCookie, setLang, setTheme, THEME_KEY, validLang, validTheme,
  getLang, getTheme,
} from '../../vendor/hub-kit/index.js';

export { applyTheme, getLang, getTheme, languageFromUser, onPrefsChange, setLang, setTheme };

export const LEGACY_THEME_KEY = 'expenses.theme';
export const LEGACY_LANG_KEY = 'expenses.language';

/* Moves the device's old choices to the kit's keys, once. A choice the kit already has (its key, or the cookie shared with the other
   apps) is kept. setLang / setTheme also write the shared cookie. The old keys are removed either way. */
export function migrateLegacyPrefs(storage = globalThis.localStorage) {
  const read = (key) => {
    try { return storage?.getItem(key) ?? null; } catch { return null; }
  };
  const theme = read(LEGACY_THEME_KEY);
  const lang = read(LEGACY_LANG_KEY);
  const hasTheme = validTheme(read(THEME_KEY)) || Boolean(readPrefsCookie(globalThis.document).theme);
  const hasLang = validLang(read(LANG_KEY)) || Boolean(readPrefsCookie(globalThis.document).lang);

  if (validTheme(theme) && !hasTheme) setTheme(theme);
  if (validLang(lang) && !hasLang) setLang(lang);
  try {
    storage?.removeItem(LEGACY_THEME_KEY);
    storage?.removeItem(LEGACY_LANG_KEY);
  } catch { /* storage blocked: nothing to remove */ }
}
