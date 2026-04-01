# Database setup (Neon / Postgres)

1. Créer une base Neon
2. Renseigner `DATABASE_URL` dans Vercel / `.env`
3. Exécuter le fichier `schema.sql` dans la console Neon

## Livre de recettes

Le livre de recettes est stocké dans la table `livre_recettes`.

Champs métier :

- `date_encaissement`
- `identifiant_facture` (numérique uniquement, ex: `000083`)
- `client_nom`
- `nature_prestation`
- `montant_encaisse`
- `moyen_paiement`

Champ technique :

- `payment_intent_id` (nullable, anti-doublon webhook)

Lien avec les cartes cadeau :

- numéro de facture affiché dérivé de `livre_recettes.id` (format 6 chiffres)
- `giftcards.livre_recettes_id` référence `livre_recettes.id`
- une ligne de `livre_recettes` peut exister sans carte cadeau

Script de test d'insertion :

- `npx tsx .\src\scripts\livre_recettes_insert_test.ts`

## Newsletter (option 2)

- Les inscriptions newsletter sont stockées dans `newsletter_subscribers`.
- Endpoint inscription: `POST /api/subscribe-newsletter` (validation serveur + anti-bot via honeypot).
- Export CSV protégé: `GET /api/admin/newsletter/export`.

Variables recommandées:

- `NEWSLETTER_EXPORT_SECRET`: secret requis pour exporter le CSV (header `x-newsletter-export-secret` ou `Authorization: Bearer ...`).
