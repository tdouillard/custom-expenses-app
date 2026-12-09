import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceStore, loadAppSettings, normalizeSchema } from '../../vendor/hub-kit/settings-schema.js';
import { settingsConfig } from '../../src/components/settings/settings-config.js';
import en from '../../src/i18n/en.js';
import fr from '../../src/i18n/fr.js';
import de from '../../src/i18n/de.js';

/* The config of the Settings page: the Hub kit checks it (normalizeSchema) and the values are read at start-up (loadAppSettings). */

function memory() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
  };
}

test('the settings config is valid for the Hub kit', () => {
  const schema = normalizeSchema(settingsConfig);
  assert.equal(schema.appId, 'expenses');
  assert.equal(schema.store, 'device');
  assert.deepEqual(schema.sections.map((s) => s.id), ['balances']);
});

test('the balances switch is off by default and what is saved on the device is read back', async () => {
  const storage = memory();
  assert.deepEqual(await loadAppSettings(settingsConfig, { storage }), { includeUnpaid: false });

  createDeviceStore('expenses', storage).save({ includeUnpaid: true });
  assert.deepEqual(await loadAppSettings(settingsConfig, { storage }), { includeUnpaid: true });
});

test('every text of the Hub menu and of the settings page exists in en, fr and de', () => {
  const keys = [
    'menu.profile', 'menu.signedInAs', 'menu.notSignedIn', 'menu.hub', 'menu.account', 'language.label', 'menu.theme',
    'theme.light', 'theme.dark', 'menu.settings', 'login.submit', 'menu.signOut',
    'settings.title', 'settings.subtitle', 'balances.title', 'balances.includeUnpaid', 'balances.includeUnpaidHint',
  ];
  for (const key of keys) {
    for (const [lang, dict] of Object.entries({ en, fr, de })) {
      assert.equal(typeof dict[key], 'string', `${lang}: ${key}`);
      assert.notEqual(dict[key], '', `${lang}: ${key}`);
    }
  }
});

test('no translation of the old account page or of the old menu is left', () => {
  for (const dict of [en, fr, de]) {
    const stale = Object.keys(dict).filter((key) => key.startsWith('account.') || key.startsWith('theme.to') || key === 'role.member');
    assert.deepEqual(stale, []);
  }
});
