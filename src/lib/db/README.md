# Database setup (Neon / Postgres)

1. Créer une base Neon
2. Renseigner `DATABASE_URL` dans Vercel / `.env`
3. Optionnel (si reset local/pré-prod):
   - `DROP TABLE IF EXISTS livre_recettes CASCADE;`
   - `DROP TABLE IF EXISTS facture_counter;`
4. Exécuter le fichier `schema.sql` dans la console Neon

## Livre de recettes

Le livre de recettes est stocké dans la table `livre_recettes`.

Champs métier :

- `date_encaissement`
- `numero_facture` (entier métier, séquentiel, unique, sans trou)
- `client_nom`
- `nature_prestation`
- `montant_encaisse`
- `moyen_paiement`

Champ technique :

- `payment_intent_id` (nullable, anti-doublon webhook)

Lien avec les cartes cadeau :

- numéro de facture stocké dans `livre_recettes.numero_facture`
- format `000123` appliqué seulement dans le code (nom fichier PDF / affichage)
- `giftcards.livre_recettes_id` référence `livre_recettes.id`
- une ligne de `livre_recettes` peut exister sans carte cadeau
- `giftcards.amount_left` suit le montant restant de la carte cadeau
- chaque consommation est historisée dans `giftcard_usages`
- les événements Google Calendar traités sont suivis dans `calendar_event_ingestions`
- le curseur de sync Google Calendar est stocké dans `calendar_sync_states`

Compteur de numérotation :

- table `facture_counter` utilisée pour incrémenter `numero_facture` en transaction atomique

Si besoin de changer la valeur de la prochaine facture
`UPDATE facture_counter
SET value = 80
WHERE id = 1;  `

Si tu dois vraiment corriger un numéro du livre de recettes:

`BEGIN;

UPDATE livre_recettes
SET numero_facture = 80
WHERE numero_facture = 1;

COMMIT;

Puis obligatoirement :

UPDATE facture_counter
SET value = (
SELECT MAX(numero_facture)
FROM livre_recettes
)
WHERE id = 1;`

Toujours faire les opérations sensibles dans une transaction (BEGIN / COMMIT)!

Script de test d'insertion :

- `npx tsx .\src\scripts\livre_recettes_insert_test.ts`

## Newsletter

- Les inscriptions newsletter sont stockées dans `newsletter_subscribers`.
- Endpoint inscription: `POST /api/subscribe-newsletter` (validation serveur + anti-bot via honeypot).
- Export CSV protégé: `GET /api/admin/newsletter/export`.

Variables recommandées:

- `NEWSLETTER_EXPORT_SECRET`: secret requis pour exporter le CSV (header `x-newsletter-export-secret` ou `Authorization: Bearer ...`).
