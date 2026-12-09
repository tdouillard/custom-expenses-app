/* The app's own settings, shown on the Settings page: the Hub kit's <hub-settings> (vendor/hub-kit/elements/settings.js), described
   by a schema (vendor/hub-kit/settings-schema.js). The values are kept on this device (the kit's default store). The Account and
   Preferences sections (language, theme) come from the kit. Every text is { en, fr, de }: the kit shows the one of the language
   chosen in the preferences. */
import en from '../../i18n/en.js';
import fr from '../../i18n/fr.js';
import de from '../../i18n/de.js';
import { APP_ID } from '../../core/access.js';

const text = (key) => ({ en: en[key], fr: fr[key], de: de[key] });

export const settingsConfig = {
  appId: APP_ID,
  title: text('settings.title'),
  subtitle: text('settings.subtitle'),
  sections: [
    {
      /* The balances page: the "include unpaid expenses" switch, which is its default when the app opens. */
      id: 'balances',
      title: text('balances.title'),
      icon: '⚖️',
      fields: [
        { key: 'includeUnpaid', type: 'toggle', label: text('balances.includeUnpaid'), hint: text('balances.includeUnpaidHint'), default: false },
      ],
    },
  ],
};
