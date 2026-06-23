# AGENTS.md

Ce fichier rassemble les consignes durables utiles aux agents qui interviennent sur ce dépôt.

## Portée

Ces instructions s'appliquent à tout le repository, sauf si un sous-dossier ajoute un `AGENTS.md` plus spécifique.

## Conventions de travail

- Lire le code existant avant de modifier le comportement.
- Préférer des changements ciblés et cohérents avec les patterns déjà présents.
- Lorsqu'un changement touche la base, garder alignés :
  - `src/lib/db/schema.sql`
  - le code d'accès DB dans `src/lib/db/*`
  - les écrans/admin qui lisent ces données
- Mettre à jour ce fichier lorsqu'une nouvelle convention durable est décidée avec l'utilisateur.
- Pour les placeholders, exemples visibles et noms de client de test, utiliser `Agnès Varda` par défaut quand un nom d'exemple est nécessaire.

## Prestations et cartes cadeau

- `massage_catalogue` est la source de vérité pour les prestations, titres, descriptions, prix et IDs Stripe.
- `can_be_purchased_as_gift_card` pilote l’affichage des cartes cadeau sur le site public.
- `is_active_for_history` conserve son rôle métier pour les massages réalisés et l’historique admin.
- Ne pas réintroduire `src/lib/catalog` ni de catalogue codé en dur pour les cartes cadeau.

## Encodage

- Les fichiers texte du projet doivent rester en UTF-8. Ne jamais réécrire un fichier avec un encodage Windows implicite ou ambigu.
- Avant de modifier un fichier contenant du texte français visible, vérifier rapidement s'il contient déjà des caractères accentués, des apostrophes typographiques, des points médians ou le symbole euro.
- Après une modification sur un fichier avec du texte visible, rechercher les séquences de mojibake typiques : `Ã`, `Â`, `â‚¬`, `â€`, `�`.
- Si ces séquences apparaissent dans un texte utilisateur comme `BÃ©nÃ©ficiairÂ·e`, corriger la chaîne en vraie UTF-8 : `Bénéficiair·e`.
- Ne pas remplacer des accents par des versions ASCII pour contourner le problème. Dans ce projet, les libellés français doivent rester correctement accentués.
- Pour les edits manuels, utiliser `apply_patch` et conserver les caractères existants tels quels. Éviter les scripts d'écriture qui réencodent tout un fichier sans contrôle.
- Quand un fichier a déjà été corrompu, corriger tout le fichier concerné, pas seulement la chaîne signalée, puis refaire une recherche des marqueurs `Ã|Â|â‚¬|â€|�`.

## Vérifications

- Ne pas lancer de vérification TypeScript pour les modifications purement éditoriales, CSS, libellés ou petits ajustements visuels.
- Lancer `.\node_modules\.bin\tsc.cmd --noEmit` après une modification TypeScript qui ajoute ou change de la logique applicative, une route API, un helper DB, des types partagés ou une nouvelle page.
- Si la modification est très petite mais touche du TypeScript, privilégier une seule vérification TypeScript en fin de tâche plutôt que plusieurs checks intermédiaires.
- Ne pas lancer de validations plus lourdes (`next build`, tests complets, formatters globaux) sauf demande explicite ou risque particulier.

## Exports admin

- Les exports CSV admin utilisent le secret commun `ADMIN_EXPORT_SECRET`.
- Envoyer ce secret via le header `x-admin-export-secret` ou `Authorization: Bearer ...`.
- Ne pas réintroduire `NEWSLETTER_EXPORT_SECRET` ni `x-newsletter-export-secret`.
- Pour les exports ouverts dans Excel français, privilégier un CSV UTF-8 avec BOM et séparateur `;`.

## Admin clients

Fichier principal : `src/app/admin/clients/page.tsx`

- Toutes les routes `/admin` et `/api/admin` sont protégées par Basic Auth.
- Utiliser en priorité `ADMIN_BASIC_AUTH_USER` et `ADMIN_BASIC_AUTH_PASSWORD`.
- La page admin ne doit pas afficher le header/footer public du site.
- La navigation interne admin est portée par `src/app/admin/layout.tsx` et ne doit être visible que sur les routes `/admin`.
- `/admin` doit rediriger vers `/admin/clients`.
- La fiche client peut être ouverte directement via `/admin/clients?clientId=<id>`.
- Quand on clique manuellement sur un résultat de recherche admin :
  - résultat client : écrire `/admin/clients?clientId=<id>`
  - résultat carte cadeau : écrire `/admin/clients?clientId=<id>&giftcardId=<id_carte>`
- Ne pas mettre à jour l'URL sur les simples changements de texte dans la recherche.
- La recherche admin supporte :
  - la recherche par nom/prénom
  - la recherche par préfixe de numéro de carte cadeau
- Si la recherche correspond à une carte cadeau, la carte concernée doit être visuellement mise en avant dans la fiche client, même si le client sélectionné ne change pas.
- Sous l'ID client, afficher les relations cartes cadeau seulement si elles existent :
  - `Cadeaux reçus de : ...`
  - `Cadeaux offerts à : ...`
- Les noms liés à un client existant peuvent pointer vers `/admin/clients?clientId=<id>` dans un nouvel onglet.
- Dans les cartes cadeau de la fiche admin, afficher le rôle (`Acheteur·euse`, `Bénéficiair·e`, ou les deux) comme première information.
- Dans l'historique des massages, `Utilisation d'une carte cadeau` ne s'affiche que pour les massages payés par carte cadeau, en première information, avec une présentation visuellement distincte du reste des massages.
- Palette métier pour l'admin clients :
  - bleu : éléments sélectionnés (client sélectionné, carte cadeau mise en avant)
  - jaune orangé : badge `Acheteur·euse`
  - vert : badge `Bénéficiair·e` et badge `Utilisation d'une carte cadeau`
  - marron : boutons d'action comme `Enregistrer`

## Vente boutique carte cadeau

Fichiers principaux :

- `src/app/admin/cartes-cadeaux/vente-boutique/page.tsx`
- `src/app/api/admin/giftcards/offline-sale/route.ts`
- `src/lib/administration/processOfflineGiftcardAdministration.ts`

Règles métier :

- Une vente boutique doit créer une carte cadeau, une facture et une ligne `livre_recettes`.
- Ne pas utiliser Stripe ni `payment_intent_id` pour les ventes boutique ; `giftcards.payment_intent_id` reste `NULL`.
- La facture doit être générée et uploadée sur R2 comme pour les ventes en ligne.
- La carte cadeau PDF est générée et renvoyée à l'admin pour téléchargement, sans email client.
- Le prix doit toujours être recalculé côté serveur depuis le catalogue, jamais depuis un montant envoyé par le formulaire.
- L'acheteur et le bénéficiaire doivent être résolus ou créés automatiquement dans `clients` quand c'est possible.
- Une ambiguïté de résolution client ne bloque pas la vente, mais doit remonter un avertissement visible.
- Les moyens de paiement proposés sont `Carte bancaire`, `Espèces` et `Chèque`.
- La date d'expiration est calculée à partir de la date de vente avec la même règle que les ventes en ligne : `+6 mois`.

## Synchronisation Google Agenda

Fichiers principaux :

- `src/lib/calendarMassage/parseCalendarMassageTitle.ts`
- `src/lib/calendarMassage/runCalendarMassageSync.ts`

Formats attendus :

- carte cadeau : `<duree_ou_montant> / CC <id_carte_cadeau> [/<massage_name>]`
- massage hors carte cadeau : `<duree_ou_montant> / <Prenom Nom> [/<massage_name>]`

Règles métier :

- `massage_name` est optionnel.
- Si aucun titre libre de massage n'est présent, ne rien afficher dans l'historique admin pour ce champ.
- Ne pas réintroduire de doublon entre `massage_title` et un second libellé équivalent.

## Schéma et données à ne pas réintroduire

- `giftcard_usages` ne doit pas réintroduire la colonne `prestation_label`.
- `calendar_event_ingestions` ne doit pas réintroduire la colonne `massage_type_label`.

## Factures / PDF

Règles pour `serviceLabel` :

- carte cadeau : utiliser le titre de la carte cadeau
- massage hors carte cadeau : utiliser `Massage` avec la durée si elle est connue
- ne jamais utiliser le nom libre du massage comme libellé de facture/PDF
