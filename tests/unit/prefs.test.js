import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateLegacyPrefs, LEGACY_THEME_KEY, LEGACY_LANG_KEY } from '../../src/core/prefs.js';
import { setPrefsEnvironment, resetPrefsEnvironment, THEME_KEY, LANG_KEY } from '../../vendor/hub-kit/index.js';

/* The language and theme are the Hub kit's: the kit reads and writes its own keys (hub.lang, hub.theme) and the cookie. These tests
   check the one-time move of the choices an older version of the app saved under its own keys. */

function memory(init = {}) {
  const map = new Map(Object.entries(init));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
    dump: () => Object.fromEntries(map),
  };
}

function page() {
  const root = { dataset: {}, lang: '' };
  const doc = { documentElement: root, cookie: '' };
  return { doc, root };
}

function environment(storage, doc) {
  setPrefsEnvironment({
    storage,
    document: doc,
    location: { hostname: 'expenses.tdouillard.fr', protocol: 'https:' },
    navigator: { language: 'en-GB' },
    matchMedia: () => ({ matches: false }),
  });
}

test('moves the theme and the language of an older version to the kit keys, once, and removes the old keys', (t) => {
  const storage = memory({ [LEGACY_THEME_KEY]: 'dark', [LEGACY_LANG_KEY]: 'fr' });
  const { doc, root } = page();
  environment(storage, doc);
  t.after(resetPrefsEnvironment);

  migrateLegacyPrefs(storage);

  assert.deepEqual(storage.dump(), { [THEME_KEY]: 'dark', [LANG_KEY]: 'fr' });
  assert.equal(root.dataset.theme, 'dark', 'the kit applies the moved theme');
  assert.match(doc.cookie, /hub_prefs=/, 'the choice is mirrored in the cookie shared by the apps');

  migrateLegacyPrefs(storage);
  assert.deepEqual(storage.dump(), { [THEME_KEY]: 'dark', [LANG_KEY]: 'fr' }, 'a second run changes nothing');
});

test('a choice the kit already has is kept; the old key is still removed', (t) => {
  const storage = memory({ [THEME_KEY]: 'light', [LEGACY_THEME_KEY]: 'dark', [LEGACY_LANG_KEY]: 'de' });
  const { doc } = page();
  environment(storage, doc);
  t.after(resetPrefsEnvironment);

  migrateLegacyPrefs(storage);

  assert.deepEqual(storage.dump(), { [THEME_KEY]: 'light', [LANG_KEY]: 'de' });
});

test('an old value that is not a theme or a language is dropped without a change', (t) => {
  const storage = memory({ [LEGACY_THEME_KEY]: 'blue', [LEGACY_LANG_KEY]: 'it' });
  const { doc } = page();
  environment(storage, doc);
  t.after(resetPrefsEnvironment);

  migrateLegacyPrefs(storage);

  assert.deepEqual(storage.dump(), {});
  assert.equal(doc.cookie, '');
});

test('with nothing saved, nothing is written', (t) => {
  const storage = memory();
  const { doc } = page();
  environment(storage, doc);
  t.after(resetPrefsEnvironment);

  migrateLegacyPrefs(storage);

  assert.deepEqual(storage.dump(), {});
});
