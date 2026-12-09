import { LANGUAGES, isLanguage, setLanguage } from '../core/i18n.js';
import { getLang, setLang } from '../core/prefs.js';

/* Current interface language. The choice is the Hub kit's: saved on this device and shared by every app (core/prefs.js). */
export function createI18nStore() {
  const lang = getLang();
  setLanguage(lang);
  if (globalThis.document) document.documentElement.lang = lang;

  return {
    lang,
    languages: LANGUAGES,
    /* Saves the choice. The kit then tells the page (onPrefsChange in main.js), which calls apply(). */
    set(code) {
      if (isLanguage(code)) setLang(code);
    },
    /* Shows a language: the page's text and <html lang>. Nothing is saved. */
    apply(code) {
      if (!isLanguage(code)) return;
      this.lang = code;
      setLanguage(code);
      if (globalThis.document) document.documentElement.lang = code;
    },
  };
}
