# Changelog

Le fichier CHANGELOG.md, en anglais, est la source de cette traduction.

Une version par modification visible par les utilisateurs, la plus récente en premier. Une fonctionnalité augmente le numéro mineur (2.x.0), une correction augmente le numéro de correctif (2.x.y). La documentation, la CI et les autres changements internes n’ont pas de version. La version en haut est celle de `package.json` et `package-lock.json` ; l’application l’affiche en bas de la page Paramètres.

Les versions antérieures à 2.25.0 ont été numérotées après coup, à partir de l’historique des commits : l’application n’affichait alors aucune version. `package.json` indique 2.0.0 depuis le premier commit (`6c0fc18`) ; les numéros suivants suivent l’ordre des modifications.

## 2.27.0 - 2026-12-28

### Minor Changes

- Le panneau « Nouveautés » affiche les modifications dans la langue de l’application : anglais, français ou allemand.

## 2.26.0 - 2026-12-28

### Minor Changes

- Le numéro de version ouvre le panneau « Nouveautés » avec les modifications de chaque version.

## 2.25.0 - 2026-12-27

### Minor Changes

- Le numéro de version de l’application s’affiche en bas de la page Paramètres.

## 2.24.0 - 2026-12-21

### Minor Changes

- Chaque remboursement est affiché à tout le monde, quelles que soient les personnes concernées. (`5afa75a`)

## 2.23.0 - 2026-12-09

### Minor Changes

- L’interrupteur « Inclure les dépenses à payer » est masqué quand Dépenses et Soldes sont affichés ensemble. (`cce593d`)

## 2.22.2 - 2026-12-09

### Patch Changes

- Un espace sépare la barre d’onglets de la page d’un évènement de la liste qui la suit. (`932f2c3`)

## 2.22.1 - 2026-12-09

### Patch Changes

- Les onglets Dépenses, Soldes et Remboursements restent lisibles à côté de l’interrupteur ; la barre défile au lieu d’être coupée. (`208c504`)

## 2.22.0 - 2026-12-09

### Minor Changes

- La page d’un évènement affiche Dépenses et Soldes ensemble, et un évènement peut être partagé. (`0cf7e01`)

## 2.21.1 - 2026-12-09

### Patch Changes

- Correction de l’enregistrement des nouveaux remboursements et des nouvelles dépenses. (`0fe4410`)

## 2.21.0 - 2026-12-09

### Minor Changes

- Les cadeaux restant à commander indiquent qui paie et combien, par acheteur. (`2790666`)

## 2.20.0 - 2026-12-09

### Minor Changes

- Cadeaux : un filtre « À commander » liste les cadeaux pas encore commandés et les destinataires sans cadeau. (`36e879c`)

## 2.19.0 - 2026-12-09

### Minor Changes

- Le menu du profil et la page Paramètres viennent du Hub, avec la langue et le thème. L’interrupteur « Inclure les dépenses à payer » des soldes est un réglage conservé sur cet appareil. (`1fd22b1`)

## 2.18.1 - 2026-12-09

### Patch Changes

- Le mode sombre ne clignote plus en blanc à l’ouverture de l’application. (`8c72f31`)

## 2.18.0 - 2026-12-06

### Minor Changes

- La connexion, la session et la déconnexion passent par le Hub. La connexion par mot de passe, le mot de passe oublié, la page du compte et la création de comptes sont gérés sur le Hub. (`eb63789`)

## 2.17.3 - 2026-12-06

### Patch Changes

- Seuls les administrateurs modifient les membres. Un compte connecté non lié à un membre reçoit un message expliquant quoi faire. (`3454cdf`)

## 2.17.2 - 2026-12-06

### Patch Changes

- La déconnexion mène au Hub, qui affiche sa carte de connexion. (`7030d02`)

## 2.17.1 - 2026-12-06

### Patch Changes

- La déconnexion affiche la page de connexion, au lieu de reprendre la session Hub encore ouverte. (`7083e67`)

## 2.17.0 - 2026-12-06

### Minor Changes

- Les visiteurs non connectés sont envoyés directement sur le Hub pour se connecter. (`4fcdaeb`)

## 2.16.0 - 2026-12-06

### Minor Changes

- Les cadeaux sont masqués à la personne qui les reçoit. Les dépenses et les remboursements ne sont visibles que des personnes qui y participent. (`87aa0fe`)

## 2.15.0 - 2026-12-05

### Minor Changes

- La gestion des évènements est repensée : cartes de statut, sections de modification numérotées, cartes des types d’évènement, pastilles des destinataires, et la suppression d’un évènement supprime aussi ce qui y est rattaché. (`50c6062`, `bf633dd`)

## 2.14.1 - 2026-12-05

### Patch Changes

- Les dépenses de cadeaux au statut « Non nécessaire » passent à « À commander » dans les échanges de cadeaux. (`8d244ba`)

## 2.14.0 - 2026-12-05

### Minor Changes

- Les évènements de type Anniversaire ont leur propre vue. (`363b790`)

## 2.13.0 - 2026-12-05

### Minor Changes

- Les listes déroulantes sont arrondies, dans le style graphique commun. (`545d4bd`)

## 2.12.1 - 2026-12-05

### Patch Changes

- Le lien de l’email de réinitialisation du mot de passe ramène à l’application. (`35bc140`)

## 2.12.0 - 2026-12-05

### Minor Changes

- « Se connecter avec votre compte » passe par le Hub ; le formulaire email et mot de passe reste derrière un lien sur la page de connexion. (`399abaf`, `ee9f01a`, `d542301`, `d753439`)

## 2.11.0 - 2026-12-05

### Minor Changes

- Les accès se gèrent depuis une page Accès réservée aux administrateurs (par défaut, groupes, règles et domaines). Les personnes sans accès voient la page « Aucun accès à Expenses ». (`f1bdcb6`, `466ec78`)

## 2.10.1 - 2026-12-05

### Patch Changes

- L’application démarre de nouveau : depuis la refonte, elle ne se chargeait plus. (`ab5ebe2`)

## 2.10.0 - 2026-12-05

### Minor Changes

- L’application est repensée : les évènements d’abord, les échanges de cadeaux avec un tableau par destinataire, les remboursements datés, les soldes globaux et une page Activité. (`c444471`)

## 2.9.0 - 2026-11-07

### Minor Changes

- La page Administration est repensée. (`0c14b90`)

## 2.8.0 - 2026-11-07

### Minor Changes

- Page Paramètres : photo de profil, changement d’email avec un code, déconnexion des autres appareils et suppression du compte. Sur téléphone, les dépenses s’affichent sous forme de cartes. (`34b14ed`)

## 2.7.0 - 2026-11-07

### Minor Changes

- L’application est disponible en anglais, en français et en allemand, avec un choix de langue dans le menu du profil et sur la page de connexion. (`81afeb9`)

## 2.6.0 - 2026-11-07

### Minor Changes

- La fenêtre Partager montre comment chaque dépense est répartie. (`066fdf2`)

## 2.5.0 - 2026-11-07

### Minor Changes

- Le tableau des dépenses regroupe les dépenses par évènement, trie par colonne et filtre sur plusieurs évènements. Ses lignes sont en lecture seule et affichent une barre de statut. (`9f2f068`)

## 2.4.0 - 2026-11-07

### Minor Changes

- Les membres peuvent être liés à des comptes utilisateurs. La page Administration les affiche, avec Modifier, Enregistrer et Annuler, et peut créer des utilisateurs. (`245280a`)

## 2.3.0 - 2026-11-07

### Minor Changes

- Mot de passe oublié : la page de connexion renvoie vers une réinitialisation par email, et la page du compte a le même bouton. (`73036d8`, `d5f0a69`)

## 2.2.0 - 2026-11-07

### Minor Changes

- Plusieurs personnes partagent les mêmes données : chaque évènement est visible des personnes qui y ont accès, et une page Administration gère ces accès. (`c7f1826`)

## 2.1.0 - 2026-11-02

### Minor Changes

- La page de connexion ne crée plus de comptes ; les comptes sont créés dans Supabase. (`61ec9e5`)

## 2.0.0 - 2026-11-02

### Major Changes

- L’application est un site statique, avec la connexion et les données stockées sur Supabase. (`6c0fc18`)
