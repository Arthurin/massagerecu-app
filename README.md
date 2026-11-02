## Getting Started

```bash
npm run dev
```

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load Geist.

### News

Pour éditer les news, modifier le fichier `/data/news.ts`.
Attention à ne pas mettre un titre trop long (affichage mobile tronqué au-delà de 2 lignes).
Pour les images, viser 800px de hauteur max (ou 1200px de largeur max si besoin).

Outils utiles :

- https://www.iloveimg.com
- https://tinypng.com/

### PDF

1. Script utilitaire pour calibrer les coordonnées (x, y) d'un template PDF

```bash
npx tsx .\src\scripts\pdf-calibrator.ts
```

2. Script pour tester le calibrage du PDF final

```bash
npx tsx .\src\scripts\pdf_generate_test.ts
```

### Mail

Nodemailer permet d'envoyer des mails au client depuis le webhook en cas de paiement réussi.
Utilisation de Gmail avec App Password :

- https://nodemailer.com/usage/using-gmail

Script de test :

```bash
npx tsx .\src\scripts\test-mail.ts
```

Notification admin des paiements (succès/erreur) :

- Variable requise : `ENV_MAIL_NOTIFICATIONS`
- Script de test :

```bash
npx tsx .\src\scripts\test-admin-notification-mail.ts
```

Que se passe t-il si un client achète une carte cadeau en ligne et utilise une adresse mail qui n’existe pas ? Techniquement c’est tout de même envoyé avec ma boîte mail, dans mes logs ça indique un succès. Pas longtemps après je vais recevoir un mail automatique pour me prévenir : "Delivery Status Notification (Failure)"

### Livre de recettes (table PostgreSQL)

Le livre de recettes est stocké en base de données dans la table `livre_recettes`.

Colonnes métier :

- `date_encaissement`
- `numero_facture` (entier métier, séquentiel, unique, sans trou)
- `client_nom`
- `nature_prestation`
- `montant_encaisse`
- `moyen_paiement`

Colonne technique :

- `payment_intent_id` (nullable, utilisée pour l'idempotence webhook)

Liaison avec les cartes cadeau :

- le numéro de facture est stocké dans `livre_recettes.numero_facture` (entier)
- le format `000123` est appliqué uniquement dans le code lors du nommage PDF/affichage
- la table `giftcards` utilise `livre_recettes_id` (FK vers `livre_recettes.id`)
- cela relie explicitement chaque carte cadeau en ligne à son entrée comptable
- des entrées `livre_recettes` peuvent exister sans carte cadeau (ex: prestation massage plus tard)

Compteur de numérotation facture :

- table `facture_counter` (ligne `id=1`) utilisée dans une transaction SQL atomique pour générer `numero_facture`

Initialisation :

1. Vérifier que `DATABASE_URL` est bien renseigné
2. Si tu veux repartir de zéro (pré-prod/local), exécuter :

```sql
DROP TABLE IF EXISTS livre_recettes CASCADE;
DROP TABLE IF EXISTS facture_counter;
```

3. Exécuter `src/lib/db/schema.sql` dans Neon/PostgreSQL
4. Vérifier que les tables `livre_recettes` et `facture_counter` existent

Insertion automatisée (test local) :

```bash
npx tsx .\src\scripts\livre_recettes_insert_test.ts
```

Ajout manuel de l'historique (recommandé) :

- Faire l'ajout directement dans Neon SQL Editor ou dans ton client SQL
- Avantage : aucune donnée client sensible dans le code versionné

### Automatisation massages via Google Calendar (V1)

Un agenda Google dédié peut servir de source pour déclarer les massages réalisés.

Format strict du titre d'événement :

- carte cadeau : `<massage_duration||montant_custom> · CC <id_carte_cadeau> [·<massage_name>]`
- hors carte cadeau : `<massage_duration||montant_custom> · <Prénom Nom> [·<massage_name>]`

La durée peut être saisie avec son code (`1h`, `1h30`…) ou son libellé catalogue (`Massage de 1h`…). Le dernier séparateur `·` est accepté même si aucun nom de massage ne suit. Le montant `<montant_custom>` est en euros, sans le sigle €.

Prestations reconnues par défaut :

- `45min` -> `60 €`
- `1h` -> `75 €`
- `1h30` -> `100 €`
- `2h` -> `120 €`

Flux métier :

- `CC ...` : consommation de la carte cadeau (`amount_left`) + ajout d'un historique dans `giftcard_usages`
- hors `CC` : création facture PDF + upload R2 + insertion `livre_recettes` (`nature_prestation = prestation massage`) + facture envoyée en pièce jointe du mail admin quotidien
- idempotence : suivi des versions d'événements dans `calendar_event_ingestions`
- les notes saisies dans la description de l'événement Google Calendar sont stockées en base dans `calendar_event_ingestions.event_notes`

Cron :

- endpoint sécurisé : `GET /api/cron/calendar-massages-sync`
- auth : `Authorization: Bearer <CRON_SECRET>` ou header `x-cron-secret`
- mail admin quotidien envoyé seulement si au moins un événement est détecté ou si une erreur survient
- test local (PowerShell) :

```powershell
$headers = @{ "x-cron-secret" = $env:CRON_SECRET }
Invoke-RestMethod -Method GET -Uri "http://localhost:3000/api/cron/calendar-massages-sync" -Headers $headers
```

- test local (curl, dans une invite de commande) :

```bash
curl -H "x-cron-secret: $CRON_SECRET" "http://localhost:3000/api/cron/calendar-massages-sync"
```

Variables d'environnement Google :

- `GOOGLE_CALENDAR_MASSAGE_CALENDAR_ID`
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`
- `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`
- `GOOGLE_CALENDAR_TIMEZONE` (optionnel, défaut : `Europe/Paris`)

Service account :

- créer un service account dans Google Cloud
- partager l'agenda dédié avec l'email du service account (lecture)

### Cloudflare R2 (stockage factures)

Les factures PDF sont uploadées vers Cloudflare R2 (S3-compatible), ce qui évite les limites de quota Google Drive pour les service accounts.

Configuration Cloudflare (site web) :

1. Créer le bucket R2

- Ouvrir Cloudflare Dashboard -> R2
- Créer un bucket (ex: `mr-stockage`)

2. Récupérer l'Account ID

- Cloudflare Dashboard -> Workers & Pages (ou page d'accueil du compte)
- Copier `Account ID`

3. Créer des credentials S3 pour R2

- R2 -> `Manage R2 API tokens` -> `Create API token`
- Donner au minimum `Object Read & Write` sur le bucket facture
- Récupérer :
- `Access Key ID`
- `Secret Access Key`

4. Variables d'environnement R2

- `CLOUDFLARE_R2_ACCOUNT_ID`
- `CLOUDFLARE_R2_BUCKET_NAME`
- `CLOUDFLARE_R2_ACCESS_KEY_ID`
- `CLOUDFLARE_R2_SECRET_ACCESS_KEY`
- `CLOUDFLARE_R2_REGION` (optionnel, défaut: `auto`)
- `CLOUDFLARE_R2_INVOICES_PREFIX` (optionnel, défaut: `invoices`)
- `CLOUDFLARE_R2_ENDPOINT` (optionnel, défaut: `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`)
- `CLOUDFLARE_R2_PUBLIC_BASE_URL` (optionnel, URL publique/custom domain)

5. Test local

```bash
npx tsx .\src\scripts\r2_upload_test.ts
npx tsx .\src\scripts\pdf_generate_test.ts
```

Dépannage rapide R2 :

- `403 AccessDenied`
- Vérifier les permissions du token R2 (`Object Read/Write`)
- Vérifier le bucket cible

- `404 Not Found`
- Vérifier `CLOUDFLARE_R2_BUCKET_NAME`
- Vérifier `CLOUDFLARE_R2_ACCOUNT_ID`

- `401 Unauthorized`
- Vérifier `CLOUDFLARE_R2_ACCESS_KEY_ID`
- Vérifier `CLOUDFLARE_R2_SECRET_ACCESS_KEY`

- `objectUrl: null`
- Normal si `CLOUDFLARE_R2_PUBLIC_BASE_URL` n'est pas défini
- L'objet est bien stocké, mais pas exposé publiquement

### Stripe

J’ai deux environnements de test.
Il y a Turquoise Tunnel qui me sert en préprod=intégration=preview.
Il y a Local-dev qui est utilisé en local.

Pour simuler un paiement réussi en local et en préprod : 4242424242424242

Pour recevoir les webhooks Stripe en local :

```bash
stripe listen --forward-to localhost:3000/api/webhook
```

et si jamais il y a besoin de changer d’environnement de test pour aller sur Turquoise Tunnel par exemple il faut se relogger mais normalement en local on va tester uniquement avec Verdigris Beam.

Connexion (à faire tous les 90 jours environ) :

```bash
stripe login
```

- Il faut bien faire attention à sélectionner le bon compte depuis l’interface web de stripe lorsqu’on veut confirmer l’authentification.
- Il faut ensuite mettre à jour la variable d’environnement STRIPE_WEBHOOK_SECRET. On le récupère en effectuant la commande d’écoute du webhook dans le terminal (voir plus haut "stripe listen")

## Tech Stack

- React 19
- Next.js 15 : serveur avec App router et Server Side Rendering + middleware pour faire proxy
- Bootstrap 5.1.3
- TypeScript
- Neon (PostgresSQL)
- Stripe API 2025-08-27.basil (Payment Element + Elements)
- Mail : Nodemailer + API Gmail + sanitize-html
- Calendrier : API Google Calendar
- Stockage sur le cloud : Cloudflare
- PDF : pdf-lib
- Font Awesome
- Tests : Vitest + GitHub Workflow

Amélioration prévue :

- Mettre à jour et utiliser `StripeErrorBoundary`

# Publier mon code

### Lancer les tests Vitest

npm run test

### Bonnes pratiques Git

- Une branche = un sujet/fonctionnalité
- Noms de branche clairs : `feat/...`, `fix/...`, `chore/...`
- Ne pas travailler directement sur `main`

Mise à jour/rebase :

```bash
git checkout feat/nom-du-changement
git fetch origin
git rebase origin/main
```

### Pour publier en préprod

Il faut donc se placer sur la branche preprod, puis fusionner ma feature (ex: feat-declaration) dans preprod (Branch → Merge into current branch). Penser à push à chaque étape.

### Comment faire une mise en prod en partant d’une bdd vide

- lancer le script schema.sql, éventuellement modifier les valeurs pour que ça corresponde aux noms des massages que l’on souhaite.
- renseigner dans facture_counter la bonne valeur de la dernière facture renseignée dans mon ancien système de facturation
- renseigner dans la table massage_catalogue les ids stripe pour les achats des cartes cadeaux
- dans app setting le champ "calendar_description_ignore_prefix" doit contenir, pour fonctionner avec cal.com, la valeur "Quoi:"
- eventuellement tester l’achat d’une giftcard qui coûte 1 euro, pour cela il faut l’ajouter dans la base (avec l’id correspondant sur stripe)

### Pour publier en prod

Dans github, onglet Pull requests
il faut que la branche (compare)preprod aille dans (base:main)

- une fois que les tests automatisés sont validés par github il suffit d’approuver la pull request pour
  la merge. Vercel devrait deployer automatiquement en production.

### Après la publication en prod, création du tag de version

Pour avoir un suivi de version propre, je vais dans l’onglet Code de github > releases > new release, je fais un nouveau tag et je génère la release note avec toutes les dernières pull request qui ont été faite depuis la dernière fois.

Étant donné un numéro `MAJEUR.MINEUR.CORRECTIF` :

- incrémenter `MAJEUR` pour les changements non rétrocompatibles
- incrémenter `MINEUR` pour les ajouts rétrocompatibles
- incrémenter `CORRECTIF` pour les corrections rétrocompatibles
