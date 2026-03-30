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

### Google Sheets (livre de recettes)

Google Sheets reste utilisé uniquement pour le livre de recettes.

Configuration :

1. Créer (ou choisir) un projet Google Cloud

- Ouvrir : https://console.cloud.google.com/
- Sélectionner le projet cible

2. Activer Google Sheets API

- Ouvrir : https://console.cloud.google.com/apis/library
- Activer `Google Sheets API`

3. Créer un compte de service

- Ouvrir : https://console.cloud.google.com/iam-admin/serviceaccounts
- Cliquer sur `Create service account`
- Générer une clé JSON : `Keys` -> `Add key` -> `Create new key` -> `JSON`

4. Variables d'environnement Sheets

- `GOOGLE_SHEETS_CLIENT_EMAIL` = `client_email` du JSON
- `GOOGLE_SHEETS_PRIVATE_KEY` = `private_key` du JSON (retours à la ligne en `\\n` dans `.env`)
- `GOOGLE_SHEETS_SPREADSHEET_ID` = id du Google Sheet
- `GOOGLE_SHEETS_RECIPE_SHEET_NAME` (optionnel, défaut: `LivreRecettes`)

5. Permissions

- Ouvrir le Google Sheet cible -> `Partager`
- Ajouter `GOOGLE_SHEETS_CLIENT_EMAIL` en rôle `Éditeur`

6. Initialiser une feuille vierge (sans données sensibles dans le code)

- Nom d'onglet recommandé : `LivreRecettes` (ou configurer `GOOGLE_SHEETS_RECIPE_SHEET_NAME`)
- Le script d'automatisation crée/maintient les en-têtes suivantes :
- `Date`, `Label`, `Commentaire`, `Montant`, `Moyen de paiement`, `Registre`, `PaymentIntentId`
- La colonne `PaymentIntentId` est technique (anti-doublon webhook). Tu peux la masquer dans Google Sheets.

7. Ajouter l'historique de début d'année

- Recommandé : saisie manuelle directe dans la feuille (pas dans le code)
- Conserver le format :
- `Date;Label;Commentaire;Montant;Moyen de paiement;Registre`
- Laisser `PaymentIntentId` vide pour les anciennes lignes si tu n'as pas l'id Stripe.

8. Test local (insertion automatisée)

```bash
npx tsx .\src\scripts\recipe_book_append_test.ts
```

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

Pour recevoir les webhooks Stripe en local :

```bash
stripe listen --forward-to localhost:3000/api/webhook
```

Connexion (à faire tous les 90 jours environ) :

```bash
stripe login
```

## Tech Stack

- Bootstrap 5.1.3
- React 19
- Next.js 15
- TypeScript
- Font Awesome
- Neon (Postgres)
- Stripe API 2025-08-27.basil (Payment Element + Elements)
- Mail : Nodemailer + API Gmail + sanitize-html
- PDF : pdf-lib
- Tests : Vitest + GitHub Workflow

Amélioration prévue :

- Mettre à jour et utiliser `StripeErrorBoundary`

## Git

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

### Ajouter un tag

Via GitHub : Release -> Create new release -> choisir le tag et `main`.

Ou en ligne de commande :

```bash
git checkout main
git pull origin main
git tag -a v1.2.0 -m "Release v1.2.0"
git push origin v1.2.0
```

Vérifications utiles :

```bash
git tag --list
git show v1.2.0
```

### Règles SemVer

Étant donné un numéro `MAJEUR.MINEUR.CORRECTIF` :

- incrémenter `MAJEUR` pour les changements non rétrocompatibles
- incrémenter `MINEUR` pour les ajouts rétrocompatibles
- incrémenter `CORRECTIF` pour les corrections rétrocompatibles
