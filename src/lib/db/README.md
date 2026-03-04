# Database setup (Neon / Postgres)

1. Créer une base Neon
2. Renseigner `DATABASE_URL` dans Vercel / `.env`
3. Exécuter le fichier `schema.sql` dans la console Neon

## Newsletter (option 2)

- Les inscriptions newsletter sont stockées dans `newsletter_subscribers`.
- Endpoint inscription: `POST /api/subscribe-newsletter` (validation serveur + anti-bot via honeypot).
- Export CSV protégé: `GET /api/admin/newsletter/export`.

Variables recommandées:
- `NEWSLETTER_EXPORT_SECRET`: secret requis pour exporter le CSV (header `x-newsletter-export-secret` ou `Authorization: Bearer ...`).
