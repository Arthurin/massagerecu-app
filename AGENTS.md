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

## Vérifications

- Dans ce projet, ne pas lancer de vérification TypeScript par défaut.
- Ne lancer `tsc` ou d'autres validations lourdes que si l'utilisateur le demande explicitement.

## Admin clients

Fichier principal : `src/app/admin/clients/page.tsx`

- La page admin ne doit pas afficher le header/footer public du site.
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
