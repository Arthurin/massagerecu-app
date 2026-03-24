## Getting Started

npm run dev

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

### News

Pour éditer les news il faut modifier le fichier /data/news.ts
Il faut faire attention à ne pas mettre un titre trop long ; pour l’affichage mobile je tronque si ça fait plus de 2 lignes.
Pour les images la taille max est 800px de hauteur, mais on peut aussi mettre si besoin maximum 1200px de largeur.
Les bons outils :

https://www.iloveimg.com
Puis pour compresser
https://tinypng.com/

### Pdf

1- Script utilitaire pour calibrer les coordonnées (x,y) d'un template PDF.
Exécuter avec : npx tsx .\src\scripts\pdf-calibrator.ts

2- Script pour tester le calibrage du pdf final
Exécuter avec : npx tsx .\src\scripts\pdf_generate_test.ts

### Mail

NODEMAILER : me permet d'envoyer des mails au client depuis mon webhook en cas de paiement réussi.
Utilisation de gmail avec App Password :
https://nodemailer.com/usage/using-gmail
Pour tester l'envoi de mail :

> npx tsx .\src\scripts\test-mail.ts
> Stripe m'envoit un mail de notification de paiement réussi

### Stripe

Pour avoir les webhook de Stripe en local ouvrir un terminal et taper :
(Pour se connecter, tous les 90 jours, il faut taper : stripe login)
stripe listen --forward-to localhost:3000/api/webhook

## Tech Stack

Bootstrap 5.1.3
React 19
NextJs 15
Typescript
Fontawesome
Neon (Postgres)
API Stripe 2025-08-27.basil avec intégration avancée : API Payment Element + l'interface utilisateur Elements
Mail : Nodemailer + API Gmail + Sanitaze-html
PDF : pdf-lib
Tests : Vitest + Github Workflow

Améliorations :

- StripeErrorBoundary -> le mettre à jour et l'utiliser

## Git

### Bonnes pratiques Git

Une branche = un sujet/fonctionnalité.

Noms de branche clairs: feat/..., fix/..., chore/....

Toujours rebaser/mettre à jour ta branche avant merge si besoin:

git checkout feat/nom-du-changement
git fetch origin
git rebase origin/main

Ne travaille pas directement sur main.

### Ajouter un tag

Ouvre ton repo sur GitHub.

Va dans Releases (colonne droite ou onglet selon l’UI).

Clique Draft a new release / Create a new release.

Dans Choose a tag, saisis ton tag (ex: v1.2.0).

Sélectionne la target main (le commit merge).

Ajoute un titre (ex: v1.2.0) et éventuellement des notes.

Clique Publish release.

Tu peux le faire en 4 commandes depuis main :

git checkout main
git pull origin main
git tag -a v1.2.0 -m "Release v1.2.0"
git push origin v1.2.0

Optionnel mais utile :
Vérifier localement : git tag --list
Vérifier le commit pointé : git show v1.2.0

### Règles semver

Étant donné un numéro de version MAJEUR.MINEUR.CORRECTIF, il faut incrémenter :

le numéro de version MAJEUR quand il y a des changements non rétrocompatibles,

le numéro de version MINEUR quand il y a des ajouts de fonctionnalités rétrocompatibles,

le numéro de version de CORRECTIF quand il y a des corrections d’anomalies rétrocompatibles.
