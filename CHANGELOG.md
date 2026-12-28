# Changelog

One version per change that users can notice, newest first. A feature bumps the minor version (2.x.0), a fix bumps the
patch version (2.x.y). Documentation, CI and other internal changes have no version. The version at the top is the one
in `package.json` and `package-lock.json`; the app shows it at the bottom of the settings page.

Versions before 2.25.0 were numbered afterwards from the commit history: the app showed no version until then.
`package.json` has said 2.0.0 since the first commit (`6c0fc18`); the numbers after it follow the changes in order.

## 2.27.0 - 2026-12-28

### Minor Changes

- The What's new panel shows the changes in the app's language: English, French or German.

## 2.26.0 - 2026-12-28

### Minor Changes

- The version opens a What's new panel with the changes of each version.

## 2.25.0 - 2026-12-27

### Minor Changes

- The version of the app is shown at the bottom of the settings page.

## 2.24.0 - 2026-12-21

### Minor Changes

- Every payment is shown to everyone, whoever it is between. (`5afa75a`)

## 2.23.0 - 2026-12-09

### Minor Changes

- The "include unpaid" switch is hidden when Expenses and Balances are shown together. (`cce593d`)

## 2.22.2 - 2026-12-09

### Patch Changes

- A space separates the tab row of the event page from the list below it. (`932f2c3`)

## 2.22.1 - 2026-12-09

### Patch Changes

- The Expenses, Balances and Payments tabs stay readable next to the toggle; the row scrolls instead of being cut off. (`208c504`)

## 2.22.0 - 2026-12-09

### Minor Changes

- The event page shows Expenses and Balances together, and an event can be shared. (`0cf7e01`)

## 2.21.1 - 2026-12-09

### Patch Changes

- Fixed saving of new payments and expenses. (`0fe4410`)

## 2.21.0 - 2026-12-09

### Minor Changes

- Gifts still to order show who pays and how much, per buyer. (`2790666`)

## 2.20.0 - 2026-12-09

### Minor Changes

- Gifts: a "To order" filter lists the gifts not ordered yet and the recipients without a gift. (`36e879c`)

## 2.19.0 - 2026-12-09

### Minor Changes

- The user menu and the Settings page come from the Hub, with the language and the theme. The "include unpaid expenses" switch of the balances is a setting kept on this device. (`1fd22b1`)

## 2.18.1 - 2026-12-09

### Patch Changes

- Dark mode no longer flashes white when the app opens. (`8c72f31`)

## 2.18.0 - 2026-12-06

### Minor Changes

- Sign-in, the session and sign-out go through the Hub. Password sign-in, forgot password, the account page and account creation are managed on the Hub. (`eb63789`)

## 2.17.3 - 2026-12-06

### Patch Changes

- Only admins change members. A signed-in account that is not linked to a member is told what to do. (`3454cdf`)

## 2.17.2 - 2026-12-06

### Patch Changes

- Signing out leaves for the Hub, which shows its sign-in card. (`7030d02`)

## 2.17.1 - 2026-12-06

### Patch Changes

- Signing out shows the sign-in page, instead of going back into the open Hub session. (`7083e67`)

## 2.17.0 - 2026-12-06

### Minor Changes

- Signed-out visitors are sent straight to the Hub to sign in. (`4fcdaeb`)

## 2.16.0 - 2026-12-06

### Minor Changes

- Gifts are hidden from the person receiving them. Expenses and settlements show only to the people taking part in them. (`87aa0fe`)

## 2.15.0 - 2026-12-05

### Minor Changes

- Event management is reworked: status cards, numbered edit sections, event type cards, recipient chips, and deleting an event also removes what is attached to it. (`50c6062`, `bf633dd`)

## 2.14.1 - 2026-12-05

### Patch Changes

- Gift expenses with the status "not needed" become "to do" in gift events. (`8d244ba`)

## 2.14.0 - 2026-12-05

### Minor Changes

- Anniversary events have their own view. (`363b790`)

## 2.13.0 - 2026-12-05

### Minor Changes

- Drop-down lists are rounded, in the shared design style. (`545d4bd`)

## 2.12.1 - 2026-12-05

### Patch Changes

- The link in the password reset email leads back to the app. (`35bc140`)

## 2.12.0 - 2026-12-05

### Minor Changes

- "Sign in with your account" signs in through the Hub; the email and password form stays behind a link on the sign-in page. (`399abaf`, `ee9f01a`, `d542301`, `d753439`)

## 2.11.0 - 2026-12-05

### Minor Changes

- Access is managed from an Access page for admins (defaults, groups, rules and domains). People without access see a "No access" page. (`f1bdcb6`, `466ec78`)

## 2.10.1 - 2026-12-05

### Patch Changes

- The app starts again: since the redesign it did not load. (`ab5ebe2`)

## 2.10.0 - 2026-12-05

### Minor Changes

- The app is redesigned: events first, gift exchanges with a board per recipient, dated payments, overall balances and an activity page. (`c444471`)

## 2.9.0 - 2026-11-07

### Minor Changes

- The admin page is redesigned. (`0c14b90`)

## 2.8.0 - 2026-11-07

### Minor Changes

- Settings page: profile photo, email change with a code, sign out of other devices, and account deletion. Expenses on phones are shown as cards. (`34b14ed`)

## 2.7.0 - 2026-11-07

### Minor Changes

- The app is available in English, French and German, with a language choice in the user menu and on the sign-in page. (`81afeb9`)

## 2.6.0 - 2026-11-07

### Minor Changes

- The share dialog shows how each expense is split. (`066fdf2`)

## 2.5.0 - 2026-11-07

### Minor Changes

- The expenses table groups expenses by event, sorts by column and filters by several events. Its rows are read-only and show a status bar. (`9f2f068`)

## 2.4.0 - 2026-11-07

### Minor Changes

- Members can be linked to user accounts. The admin panel shows them, with edit, save and cancel, and can create users. (`245280a`)

## 2.3.0 - 2026-11-07

### Minor Changes

- Forgotten password: the sign-in page links to a reset by email, and the account page has the same button. (`73036d8`, `d5f0a69`)

## 2.2.0 - 2026-11-07

### Minor Changes

- Several people share the same data: each event is visible to the people given access to it, and an admin page manages them. (`c7f1826`)

## 2.1.0 - 2026-11-02

### Minor Changes

- The sign-in page no longer creates accounts; accounts are created in Supabase. (`61ec9e5`)

## 2.0.0 - 2026-11-02

### Major Changes

- The app is a static site, with sign-in and data stored on Supabase. (`6c0fc18`)
