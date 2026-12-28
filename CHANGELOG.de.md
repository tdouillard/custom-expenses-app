# Changelog

Die Datei CHANGELOG.md, auf Englisch, ist die Quelle dieser Übersetzung.

Eine Version pro Änderung, die man bemerkt, die neueste zuerst. Eine neue Funktion erhöht die Nebenversion (2.x.0), eine Korrektur erhöht die Patch-Version (2.x.y). Dokumentation, CI und andere interne Änderungen haben keine Version. Die oberste Version ist die aus `package.json` und `package-lock.json`; die App zeigt sie unten auf der Seite Einstellungen an.

Versionen vor 2.25.0 wurden nachträglich anhand des Commit-Verlaufs nummeriert: Die App zeigte bis dahin keine Version an. `package.json` nennt seit dem ersten Commit (`6c0fc18`) 2.0.0; die folgenden Nummern folgen der Reihenfolge der Änderungen.

## 2.27.0 - 2026-12-28

### Minor Changes

- Das Fenster „Neuigkeiten“ zeigt die Änderungen in der Sprache der App: Englisch, Französisch oder Deutsch.

## 2.26.0 - 2026-12-28

### Minor Changes

- Die Versionsnummer öffnet das Fenster „Neuigkeiten“ mit den Änderungen jeder Version.

## 2.25.0 - 2026-12-27

### Minor Changes

- Die Versionsnummer der App wird unten auf der Seite Einstellungen angezeigt.

## 2.24.0 - 2026-12-21

### Minor Changes

- Jede Rückzahlung wird allen angezeigt, egal zwischen wem sie stattfindet. (`5afa75a`)

## 2.23.0 - 2026-12-09

### Minor Changes

- Der Schalter „Offene Ausgaben einbeziehen“ ist ausgeblendet, wenn Ausgaben und Salden zusammen angezeigt werden. (`cce593d`)

## 2.22.2 - 2026-12-09

### Patch Changes

- Ein Abstand trennt die Tab-Leiste der Anlass-Seite von der Liste darunter. (`932f2c3`)

## 2.22.1 - 2026-12-09

### Patch Changes

- Die Tabs Ausgaben, Salden und Rückzahlungen bleiben neben dem Schalter lesbar; die Leiste scrollt, statt abgeschnitten zu werden. (`208c504`)

## 2.22.0 - 2026-12-09

### Minor Changes

- Die Seite eines Anlasses zeigt Ausgaben und Salden zusammen an, und ein Anlass kann geteilt werden. (`0cf7e01`)

## 2.21.1 - 2026-12-09

### Patch Changes

- Behoben: Speichern neuer Rückzahlungen und Ausgaben. (`0fe4410`)

## 2.21.0 - 2026-12-09

### Minor Changes

- Noch zu bestellende Geschenke zeigen je Käufer, wer zahlt und wie viel. (`2790666`)

## 2.20.0 - 2026-12-09

### Minor Changes

- Geschenke: Ein Filter „Zu bestellen“ zeigt die noch nicht bestellten Geschenke und die Empfänger ohne Geschenk. (`36e879c`)

## 2.19.0 - 2026-12-09

### Minor Changes

- Das Profilmenü und die Einstellungen kommen vom Hub, mit Sprache und Design. Der Schalter „Offene Ausgaben einbeziehen“ bei den Salden ist eine Einstellung, die auf diesem Gerät gespeichert bleibt. (`1fd22b1`)

## 2.18.1 - 2026-12-09

### Patch Changes

- Der dunkle Modus blitzt beim Öffnen der App nicht mehr weiß auf. (`8c72f31`)

## 2.18.0 - 2026-12-06

### Minor Changes

- Anmeldung, Sitzung und Abmeldung laufen über den Hub. Anmeldung mit Passwort, Passwort vergessen, die Kontoseite und das Anlegen von Konten werden im Hub verwaltet. (`eb63789`)

## 2.17.3 - 2026-12-06

### Patch Changes

- Nur Administratoren ändern Mitglieder. Ein angemeldetes Konto, das mit keinem Mitglied verknüpft ist, erhält einen Hinweis, was zu tun ist. (`3454cdf`)

## 2.17.2 - 2026-12-06

### Patch Changes

- Die Abmeldung führt zum Hub, der dort seine Anmeldekarte zeigt. (`7030d02`)

## 2.17.1 - 2026-12-06

### Patch Changes

- Die Abmeldung zeigt die Anmeldeseite, statt zurück in die offene Hub-Sitzung zu führen. (`7083e67`)

## 2.17.0 - 2026-12-06

### Minor Changes

- Nicht angemeldete Besucher werden direkt zum Hub geschickt, um sich anzumelden. (`4fcdaeb`)

## 2.16.0 - 2026-12-06

### Minor Changes

- Geschenke sind vor der Person verborgen, die sie erhält. Ausgaben und Rückzahlungen sind nur für die Personen sichtbar, die daran beteiligt sind. (`87aa0fe`)

## 2.15.0 - 2026-12-05

### Minor Changes

- Die Verwaltung von Anlässen ist überarbeitet: Statuskarten, nummerierte Bearbeitungsabschnitte, Karten für die Anlassarten, Chips für die Empfänger, und beim Löschen eines Anlasses wird auch alles entfernt, was daran hängt. (`50c6062`, `bf633dd`)

## 2.14.1 - 2026-12-05

### Patch Changes

- Geschenkausgaben mit dem Status „Nicht nötig“ werden bei Geschenkaustauschen zu „Zu bestellen“. (`8d244ba`)

## 2.14.0 - 2026-12-05

### Minor Changes

- Anlässe vom Typ Jubiläum haben eine eigene Ansicht. (`363b790`)

## 2.13.0 - 2026-12-05

### Minor Changes

- Auswahllisten sind abgerundet, im gemeinsamen Designstil. (`545d4bd`)

## 2.12.1 - 2026-12-05

### Patch Changes

- Der Link in der E-Mail zum Zurücksetzen des Passworts führt zurück zur App. (`35bc140`)

## 2.12.0 - 2026-12-05

### Minor Changes

- „Mit deinem Konto anmelden“ läuft über den Hub; das Formular für E-Mail und Passwort bleibt hinter einem Link auf der Anmeldeseite verborgen. (`399abaf`, `ee9f01a`, `d542301`, `d753439`)

## 2.11.0 - 2026-12-05

### Minor Changes

- Der Zugriff wird auf einer Seite „Zugriff“ für Administratoren verwaltet (Standardwerte, Gruppen, Regeln und Domains). Personen ohne Zugriff sehen die Seite „Kein Zugriff auf Expenses“. (`f1bdcb6`, `466ec78`)

## 2.10.1 - 2026-12-05

### Patch Changes

- Die App startet wieder: Seit der Neugestaltung wurde sie nicht geladen. (`ab5ebe2`)

## 2.10.0 - 2026-12-05

### Minor Changes

- Die App ist neu gestaltet: Anlässe zuerst, Geschenkaustausch mit einer eigenen Tafel pro Empfänger, datierte Rückzahlungen, Gesamtsalden und eine Verlaufsseite. (`c444471`)

## 2.9.0 - 2026-11-07

### Minor Changes

- Die Seite Verwaltung ist neu gestaltet. (`0c14b90`)

## 2.8.0 - 2026-11-07

### Minor Changes

- Seite Einstellungen: Profilbild, Wechsel der E-Mail-Adresse mit einem Code, Abmeldung von anderen Geräten und Löschen des Kontos. Auf Telefonen werden Ausgaben als Karten angezeigt. (`34b14ed`)

## 2.7.0 - 2026-11-07

### Minor Changes

- Die App ist auf Englisch, Französisch und Deutsch verfügbar, mit einer Sprachauswahl im Profilmenü und auf der Anmeldeseite. (`81afeb9`)

## 2.6.0 - 2026-11-07

### Minor Changes

- Das Fenster „Teilen“ zeigt, wie jede Ausgabe aufgeteilt ist. (`066fdf2`)

## 2.5.0 - 2026-11-07

### Minor Changes

- Die Ausgabentabelle gruppiert Ausgaben nach Anlass, sortiert nach Spalte und filtert nach mehreren Anlässen. Ihre Zeilen sind schreibgeschützt und zeigen eine Statusleiste. (`9f2f068`)

## 2.4.0 - 2026-11-07

### Minor Changes

- Mitglieder können mit Benutzerkonten verknüpft werden. Die Verwaltungsseite zeigt sie mit Bearbeiten, Speichern und Abbrechen und kann Benutzer anlegen. (`245280a`)

## 2.3.0 - 2026-11-07

### Minor Changes

- Passwort vergessen: Die Anmeldeseite verlinkt auf das Zurücksetzen per E-Mail, und die Kontoseite hat dieselbe Schaltfläche. (`73036d8`, `d5f0a69`)

## 2.2.0 - 2026-11-07

### Minor Changes

- Mehrere Personen teilen dieselben Daten: Jeder Anlass ist für die Personen sichtbar, denen Zugriff darauf gegeben wurde, und eine Verwaltungsseite regelt das. (`c7f1826`)

## 2.1.0 - 2026-11-02

### Minor Changes

- Die Anmeldeseite legt keine Konten mehr an; Konten werden in Supabase erstellt. (`61ec9e5`)

## 2.0.0 - 2026-11-02

### Major Changes

- Die App ist eine statische Website; Anmeldung und Daten werden in Supabase gespeichert. (`6c0fc18`)
