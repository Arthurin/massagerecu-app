CREATE TABLE IF NOT EXISTS giftcards (
  id TEXT PRIMARY KEY, -- ex: 260127.1
  payment_intent_id TEXT UNIQUE, -- idempotence Stripe, nullable (vente physique possible)
  identifiant_facture TEXT,
  buyer_name TEXT,
  recipient_name TEXT,
  date_creation DATE NOT NULL,
  date_expiration DATE NOT NULL,
  date_massage_done DATE, -- nullable
  title TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  email TEXT,
  message TEXT,
  is_tax_collected BOOLEAN NOT NULL DEFAULT FALSE,
  is_expired BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'processing',
  last_error_code TEXT,
  last_error_message TEXT,
  last_error_at TIMESTAMPTZ,
  failure_count INTEGER NOT NULL DEFAULT 0 CHECK (failure_count >= 0)
);

ALTER TABLE giftcards
ADD COLUMN IF NOT EXISTS identifiant_facture TEXT;

-- Index pour vérifications d’expiration
CREATE INDEX IF NOT EXISTS idx_cartecadeau_date_expiration
ON giftcards(date_expiration);

-- Index pour l'idempotence Stripe
CREATE UNIQUE INDEX IF NOT EXISTS giftcards_payment_intent_id_idx
  ON giftcards(payment_intent_id)
  WHERE payment_intent_id IS NOT NULL;

CREATE VIEW giftcards_not_expired AS
SELECT id, payment_intent_id, buyer_name, recipient_name, date_creation, date_expiration, date_massage_done, title, quantity, email, message, status, is_tax_collected,
  (date_expiration < CURRENT_DATE) AS is_expired
FROM giftcards;

-- Logs applicatifs compacts pour Neon (conserver peu de volume)
CREATE TABLE IF NOT EXISTS app_logs (
  id BIGSERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  level TEXT NOT NULL CHECK (level IN ('debug', 'info', 'warn', 'error', 'audit')),
  source TEXT NOT NULL,
  event TEXT NOT NULL,
  message TEXT,
  payment_intent_id TEXT,
  giftcard_id TEXT,
  dedupe_key TEXT,
  context JSONB
);

CREATE INDEX IF NOT EXISTS app_logs_created_at_idx ON app_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS app_logs_level_created_at_idx ON app_logs (level, created_at DESC);
CREATE INDEX IF NOT EXISTS app_logs_event_created_at_idx ON app_logs (event, created_at DESC);

-- Purge: a executer en cron (ex: 14 ou 30 jours)
CREATE OR REPLACE FUNCTION purge_old_app_logs(days_to_keep INTEGER DEFAULT 30)
RETURNS BIGINT
LANGUAGE plpgsql
AS $$
DECLARE
  deleted_count BIGINT;
BEGIN
  DELETE FROM app_logs
  WHERE created_at < NOW() - make_interval(days => days_to_keep);

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id BIGSERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL DEFAULT 'website',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (char_length(email) BETWEEN 3 AND 254)
);

CREATE INDEX IF NOT EXISTS newsletter_subscribers_created_at_idx
  ON newsletter_subscribers (created_at DESC);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'livre_recette'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'livre_recettes'
  ) THEN
    ALTER TABLE livre_recette RENAME TO livre_recettes;
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS livre_recettes (
  id BIGSERIAL PRIMARY KEY,
  date_encaissement DATE NOT NULL,
  identifiant_facture TEXT NOT NULL UNIQUE,
  client_nom TEXT NOT NULL,
  nature_prestation TEXT NOT NULL,
  montant_encaisse NUMERIC(10, 2) NOT NULL CHECK (montant_encaisse > 0),
  moyen_paiement TEXT NOT NULL,
  payment_intent_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE SEQUENCE IF NOT EXISTS livre_recettes_identifiant_facture_seq
  START WITH 1
  INCREMENT BY 1
  MINVALUE 1;

DO $$
DECLARE
  max_identifiant BIGINT;
  sequence_last_value BIGINT;
  target_value BIGINT;
BEGIN
  SELECT COALESCE(MAX(CAST(identifiant_facture AS BIGINT)), 0)
  INTO max_identifiant
  FROM livre_recettes
  WHERE identifiant_facture ~ '^[0-9]+$';

  SELECT last_value
  INTO sequence_last_value
  FROM livre_recettes_identifiant_facture_seq;

  target_value := GREATEST(max_identifiant, sequence_last_value);

  IF target_value <= 0 THEN
    PERFORM setval('livre_recettes_identifiant_facture_seq', 1, false);
  ELSE
    PERFORM setval('livre_recettes_identifiant_facture_seq', target_value, true);
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS livre_recette_payment_intent_id_idx
  ON livre_recettes(payment_intent_id)
  WHERE payment_intent_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS livre_recette_date_encaissement_idx
  ON livre_recettes(date_encaissement DESC);

CREATE UNIQUE INDEX IF NOT EXISTS giftcards_identifiant_facture_idx
  ON giftcards(identifiant_facture)
  WHERE identifiant_facture IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'giftcards_identifiant_facture_fk'
  ) THEN
    ALTER TABLE giftcards
    ADD CONSTRAINT giftcards_identifiant_facture_fk
      FOREIGN KEY (identifiant_facture)
      REFERENCES livre_recettes(identifiant_facture)
      ON UPDATE CASCADE
      ON DELETE SET NULL;
  END IF;
END
$$;
