# Database setup (Neon / Postgres)

1. Créer une base Neon.
2. Renseigner `DATABASE_URL` dans Vercel / `.env`.
3. Optionnel (si reset local/pré-prod) :
   DROP TABLE IF EXISTS calendar_event_ingestions CASCADE;
   DROP TABLE IF EXISTS calendar_sync_states CASCADE;
   DROP TABLE IF EXISTS giftcard_usages CASCADE;
   DROP TABLE IF EXISTS giftcards CASCADE;
   DROP TABLE IF EXISTS livre_recettes CASCADE;
   DROP TABLE IF EXISTS clients CASCADE;
   DROP TABLE IF EXISTS massage_catalogue CASCADE;
   DROP TABLE IF EXISTS app_settings CASCADE;
   DROP TABLE IF EXISTS facture_counter CASCADE;

4. Exécuter `schema.sql` dans la console Neon.

Si vous migrez l'ancienne base de production Neon (schéma legacy avec principalement `giftcards`, `newsletter_subscribers` et `app_logs`) :

- ne pas exécuter `schema.sql` directement sur cette base legacy
- faire d'abord un backup Neon
- exécuter `src/lib/db/migrations/prod_legacy_to_current.sql`
- déployer ensuite la branche applicative courante

`schema.sql` reste le schéma cible pour une base neuve ou réinitialisée.

## Livre de recettes

Le livre de recettes est stocké dans `livre_recettes`.

Champs métier :

- `date_encaissement`
- `numero_facture` (entier métier, séquentiel, unique, sans trou)
- `client_nom` (texte saisi lors du traitement)
- `nature_prestation`
- `montant_encaisse`
- `moyen_paiement`

Champs techniques :

- `client_id` (nullable, lien vers `clients`, non bloquant)
- `payment_intent_id` (nullable, anti-doublon webhook)

## Clients

La table `clients` sert aux statistiques et au regroupement d'historique.

- `id` : clé technique (`BIGSERIAL`).
- `nom_complet` : valeur d'affichage (ex: `Agnès Varda`).
- `nom_normalise` : forme normalisée (minuscule, sans accents, espaces nettoyés) pour faire les correspondances automatiques.
- `notes_perso` : champ libre.
- `adresse_postale` : adresse connue du client (principalement issue des achats carte cadeau en ligne).

Pourquoi `nom_normalise` est non unique :

- Cela évite de bloquer la production si deux fiches ont le même nom.
- En cas de doublon, la résolution client reste non bloquante et peut remonter une ambiguïté.

## Cartes cadeau

- `giftcards.livre_recettes_id` référence `livre_recettes.id`.
- `giftcards.buyer_client_id` et `giftcards.recipient_client_id` sont des liens facultatifs vers `clients`.
- `giftcards.amount_left` suit le solde restant.
- `giftcards_not_expired` n'affiche que les cartes avec `amount_left > 0`.
- à l'achat d'une carte cadeau (webhook Stripe), une résolution client acheteur/bénéficiaire est tentée en non bloquant.
- en cas d'ambiguïté ou d'erreur de résolution client, le traitement paiement/facture/mail client continue.

Chaque consommation est historisée dans `giftcard_usages` (sans duplication de nom client, le lien se fait via `giftcard_id`).

## Synchronisation agenda

`calendar_event_ingestions` conserve l'audit de traitement des événements Google Calendar :

- statut métier (`processed_*`, `ignored_*`, `error`, etc.)
- références créées (`giftcard_usage_id`, `livre_recettes_id`)
- résolution client (`parsed_client_name`, `resolved_client_id`, `client_resolution_status`, suggestions, fingerprint)
- snapshot de parsing (`massage_duration_raw`, `massage_title`) pour afficher l'historique sans re-parser les titres

Le curseur de sync est stocké dans `calendar_sync_states`.

## Configuration en base

- `massage_catalogue` : source de vérité des prestations (`code`, `label`, `description`, `massage_price_id`, `amount_eur`, `can_be_purchased_as_gift_card`, `is_active_for_history`).
- `can_be_purchased_as_gift_card` pilote l’affichage des cartes cadeau sur le site public.
- `is_active_for_history` garde son rôle pour les massages réalisés et l’historique admin.
- `massage_price_id` doit être renseigné pour qu’une prestation soit proposée à la vente en ligne.
- `app_settings` : paramètres globaux (ex: `calendar_description_ignore_prefix`).

## Compteur de numérotation facture

`facture_counter` est utilisé en transaction atomique pour générer `numero_facture` sans trou.

Initialisation :

- `id = 1`
- `value = 0`

Si besoin d'ajuster la prochaine facture :

```sql
UPDATE facture_counter
SET value = 80
WHERE id = 1;
```

## Scripts utiles

- Test insertion livre recettes : `npx tsx .\src\scripts\livre_recettes_insert_test.ts`

## Exports admin

- Les inscriptions newsletter sont stockées dans `newsletter_subscribers`.
- Endpoint inscription : `POST /api/subscribe-newsletter`.
- Export CSV newsletter protégé : `GET /api/admin/newsletter/export`.
- Page export newsletter : `/admin/newsletter/export`.
- Export CSV livre de recettes protégé : `GET /api/admin/livre-recettes/export?year=2026`.
- Page export livre de recettes : `/admin/livre-recettes/export`.

Variables recommandées :

- `ADMIN_EXPORT_SECRET` : secret requis pour les exports admin CSV (header `x-admin-export-secret` ou `Authorization: Bearer ...`).
-

## comment testen en intégration le script de migration

### importer la branche de prod

Pour cela il faut aller sur le projet d’integration, cliquer sur dashboard, puis en haut à droite sur le bouton import data. Récupérer l’adresse de la bdd de prod dans .env.prod à la ligne :
"Recommended for most uses
DATABASE_URL=postgresql://neondb_owner"
Il faut ensuite la définir comme branche par défaut (ou actualiser) pour la voir dans la liste des branches "import-2026-08..."
