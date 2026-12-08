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
- Lors d'une modification tarifaire, mettre à jour `massage_catalogue.amount_eur` et l'ID Stripe correspondant dans `massage_catalogue.massage_price_id`. Ces deux valeurs doivent rester cohérentes, car le webhook vérifie le montant Stripe reçu.
- `can_be_purchased_as_gift_card` pilote l’affichage des cartes cadeau sur le site public.
- `is_active_for_history` conserve son rôle métier pour les massages réalisés et l’historique admin.
- Ne pas réintroduire `src/lib/catalog` ni de catalogue codé en dur pour les cartes cadeau.

## Encodage

- Les fichiers texte du projet doivent rester en UTF-8. Ne jamais réécrire un fichier avec un encodage Windows implicite ou ambigu.
- Avant de modifier un fichier contenant du texte français visible, vérifier rapidement s'il contient déjà des caractères accentués, des apostrophes typographiques, des points médians ou le symbole euro.
- Après une modification sur un fichier avec du texte visible, rechercher les séquences de mojibake typiques : `Ã`, `Â`, `â‚¬`, `â€`, `�`.
- Si ces séquences apparaissent dans un texte utilisateur comme `BÃ©nÃ©ficiaire`, corriger la chaîne en vraie UTF-8 : `Bénéficiaire`.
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
- Le menu admin contient, dans cet ordre : `Recherche`, `Historique CC`, `Vente CC en physique`, `Export livre recette`, `Export newsletter`.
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
- Dans les cartes cadeau de la fiche admin, afficher le rôle (`Acheteur`, `Bénéficiaire`, ou les deux) comme première information.
- Dans l'historique des massages, `Utilisation CC <id_carte>` ne s'affiche que pour les massages payés par carte cadeau, en première information. Le bloc conserve l'apparence neutre des massages ordinaires.
- Palette métier pour l'admin clients :
  - bleu : éléments sélectionnés (client sélectionné, carte cadeau mise en avant)
  - jaune orangé : badge `Acheteur`
  - vert : badge `Bénéficiaire` et badge `Utilisation CC <id_carte>`
  - marron : boutons d'action comme `Enregistrer`
- Couleur de fond des cartes cadeau dans les pages admin :
  - rouge discret : montant entièrement consommé
  - vert discret : aucun montant consommé
  - orange discret : montant partiellement consommé
  - si un solde reste et que la date d'expiration est antérieure à aujourd'hui, afficher toute la ligne `Expire le : ...` en rouge
  - si un solde reste et que la date d'expiration n'est pas dépassée, afficher toute la ligne `Expire le : ...` en vert
  - une carte sélectionnée conserve la mise en avant bleue, prioritaire sur sa couleur de statut

## Modèle client, relations et historique

- La table `clients` est un référentiel de regroupement et d'affichage, pas la source de vérité des documents transactionnels.
- `clients.nom_complet` est le nom affiché ; `nom_normalise` sert aux correspondances exactes sans accents ni ponctuation. `nom_normalise` est volontairement non unique : ne pas ajouter de contrainte unique sur cette colonne.
- La résolution automatique par `resolveOrCreateClientByName` n'associe automatiquement qu'un unique résultat exact. En cas de plusieurs résultats exacts, l'ambiguïté reste non bloquante et doit être visible plutôt que choisie arbitrairement.
- Les références directes vers une fiche client sont limitées à :
  - `giftcards.buyer_client_id` pour l'acheteur d'une carte cadeau
  - `giftcards.recipient_client_id` pour le bénéficiaire d'une carte cadeau
  - `livre_recettes.client_id` pour la personne associée à une facture
  - `calendar_event_ingestions.resolved_client_id` pour le client résolu depuis un événement Google Agenda
- Toute évolution qui réattribue, remplace ou retire une fiche client doit auditer et garder cohérentes ces quatre références. Ne pas se contenter des contraintes SQL `ON DELETE SET NULL`, qui évitent une erreur technique mais peuvent perdre un regroupement métier.
- `giftcard_usages` ne référence pas directement `clients` : son lien passe par `giftcard_id`. Les consommations suivent donc la carte cadeau associée.
- Les champs texte transactionnels sont des snapshots historiques. Ne pas les réécrire automatiquement lorsqu'une fiche client est corrigée ou réattribuée :
  - `giftcards.buyer_first_name`, `buyer_name`, `recipient_first_name`, `recipient_name`, email et message
  - `livre_recettes.client_nom`
  - `calendar_event_ingestions.event_summary`, `event_notes`, `parsed_client_name`, `massage_duration_raw` et `massage_title`
- Les PDF de carte cadeau, factures déjà générées, emails envoyés et données Stripe sont également historiques : une correction de lien client ne doit ni les régénérer ni les modifier en silence.
- Si le nom affiché d'une fiche client est modifié, recalculer `nom_normalise` avec `normalizeClientNameForMatch` et conserver les notes/adresses existantes sauf choix explicite de l'admin.
- Une fiche fusionnée est conservée et marquée par `clients.merged_into_client_id` ; elle ne doit plus apparaître dans les recherches ni recevoir de nouvelles associations métier.
- Les anciens noms utiles doivent être conservés dans `client_name_aliases` sur la fiche active afin que les prochaines résolutions automatiques retrouvent le bon client.
- Les fusions et réattributions passent par `src/lib/db/clientManagement.ts`. Elles doivent rester transactionnelles, verrouiller les fiches et références concernées, mettre à jour toutes les clés relationnelles et créer une trace dans les tables d'audit dédiées.
- Une réattribution ponctuelle ne modifie que la clé sélectionnée. Si elle concerne l'acheteur d'une carte cadeau ou une réservation, réaligner `livre_recettes.client_id` seulement lorsque la facture est vide ou désigne la même fiche source ; ne jamais écraser une troisième fiche.
- L'attribution manuelle d'un rôle de carte cadeau non lié passe par `assignUnlinkedGiftcardClientReference`. Elle doit échouer si ce rôle a déjà été lié entre-temps et ne peut rattacher la facture de l'acheteur que si celle-ci ne désigne aucune fiche.

## Stripe et liens métier

- Stripe n'a pas de clé étrangère vers `clients`. Les rapprochements métier Stripe reposent sur `payment_intent_id`.
- `giftcards.payment_intent_id` et `livre_recettes.payment_intent_id` assurent l'idempotence et le lien entre paiement, carte cadeau et facture ; ne pas les changer pour corriger une fiche client.
- Les achats en ligne résolvent séparément l'acheteur et le bénéficiaire après le paiement, de manière non bloquante. Une erreur ou ambiguïté de résolution ne doit jamais annuler le paiement, la facture, le PDF ou l'email.
- Une vente boutique conserve `payment_intent_id = NULL` ; ne jamais lui inventer un identifiant Stripe pour l'aligner avec les ventes en ligne.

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

- carte cadeau : `<duree_ou_montant> · CC <id_carte_cadeau> [·<massage_name>]`
- massage hors carte cadeau : `<duree_ou_montant> · <Prenom Nom> [·<massage_name>]`

La durée peut être saisie avec son code (`1h`, `1h30`…) ou son libellé catalogue (`Massage de 1h`…). Le dernier séparateur `·` est accepté même si aucun nom de massage ne suit.

Règles métier :

- `massage_name` est optionnel.
- Si aucun titre libre de massage n'est présent, ne rien afficher dans l'historique admin pour ce champ.
- Ne pas réintroduire de doublon entre `massage_title` et un second libellé équivalent.
- Chaque ligne de `calendar_event_ingestions` est un snapshot versionné d'un événement Google (`calendar_event_id` et date de mise à jour). Pour corriger une association client, modifier uniquement le lien de résolution concerné : ne pas recréer l'ingestion, ni rejouer la synchronisation, ni recréer une consommation de carte cadeau ou une ligne `livre_recettes`.
- Pour un massage hors carte cadeau, `resolved_client_id` et la ligne `livre_recettes.client_id` associée doivent désigner la même personne lorsqu'ils sont tous les deux renseignés.
- Pour une consommation de carte cadeau, le client de l'ingestion correspond au bénéficiaire ; l'acheteur reste porté par `giftcards.buyer_client_id` et, pour la facture de vente, par `livre_recettes.client_id`.

## Schéma et données à ne pas réintroduire

- `giftcard_usages` ne doit pas réintroduire la colonne `prestation_label`.
- `calendar_event_ingestions` ne doit pas réintroduire la colonne `massage_type_label`.

## Factures / PDF

Règles pour `serviceLabel` :

- carte cadeau : utiliser le titre de la carte cadeau
- massage hors carte cadeau : utiliser `Massage` avec la durée si elle est connue
- ne jamais utiliser le nom libre du massage comme libellé de facture/PDF

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
