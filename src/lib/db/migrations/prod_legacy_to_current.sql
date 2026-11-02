-- One-time migration from the legacy Neon production schema to the current app schema.
-- Prerequisite: create a fresh Neon branch or logical dump before running this script.
-- Use this script only for the legacy production shape dumped in temp_test_pdf/schema_prod.sql.
-- For a fresh or reset database, continue to use src/lib/db/schema.sql.

-- Preflight audit: inspect the legacy giftcard catalog after limited syntax cleanup.
WITH normalized_giftcards AS (
  SELECT
    trim(
      regexp_replace(
        regexp_replace(title, '^[[:space:]]*[0-9]+x[[:space:]]+', ''),
        '[[:space:]]*\(x[0-9]+\)[[:space:]]*$',
        ''
      )
    ) AS cleaned_title,
    quantity
  FROM giftcards
)
SELECT
  cleaned_title AS title,
  quantity,
  COUNT(*) AS giftcard_count
FROM normalized_giftcards
GROUP BY cleaned_title, quantity
ORDER BY cleaned_title, quantity;

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

DROP VIEW IF EXISTS giftcards_not_expired;

ALTER TABLE giftcards
ADD COLUMN IF NOT EXISTS livre_recettes_id BIGINT;

ALTER TABLE giftcards
ADD COLUMN IF NOT EXISTS buyer_first_name TEXT;

ALTER TABLE giftcards
ADD COLUMN IF NOT EXISTS recipient_first_name TEXT;

ALTER TABLE giftcards
ADD COLUMN IF NOT EXISTS amount_left NUMERIC(10, 0) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'giftcards_amount_left_check'
  ) THEN
    ALTER TABLE giftcards
    ADD CONSTRAINT giftcards_amount_left_check
      CHECK (amount_left >= -999999);
  END IF;
END
$$;

ALTER TABLE giftcards
ADD COLUMN IF NOT EXISTS buyer_client_id BIGINT;

ALTER TABLE giftcards
ADD COLUMN IF NOT EXISTS recipient_client_id BIGINT;

ALTER TABLE giftcards
DROP COLUMN IF EXISTS identifiant_facture;

ALTER TABLE giftcards
DROP COLUMN IF EXISTS is_tax_collected;

DO $$
DECLARE
  unmapped_titles TEXT;
BEGIN
  WITH normalized_giftcards AS (
    SELECT
      trim(
        regexp_replace(
          regexp_replace(title, '^[[:space:]]*[0-9]+x[[:space:]]+', ''),
          '[[:space:]]*\(x[0-9]+\)[[:space:]]*$',
          ''
        )
      ) AS cleaned_title,
      quantity,
      id
    FROM giftcards
  ),
  giftcard_title_mapping AS (
    SELECT *
    FROM (
      VALUES
        ('Massage de 1h', 'Massage de 1h', 60::NUMERIC(10, 0)),
        ('Massage de 1h00', 'Massage de 1h', 60::NUMERIC(10, 0)),
        ('Massage de 1h30', 'Massage de 1h30', 80::NUMERIC(10, 0)),
        ('Massage de 2h', 'Massage de 2h', 100::NUMERIC(10, 0)),
        ('Massage de 2h00', 'Massage de 2h', 100::NUMERIC(10, 0))
    ) AS mapping(legacy_title, canonical_title, unit_amount)
  )
  SELECT string_agg(
    format('%s (qty=%s, count=%s)', cleaned_title, quantity, giftcard_count),
    '; ' ORDER BY cleaned_title, quantity
  )
  INTO unmapped_titles
  FROM (
    SELECT
      normalized_giftcards.cleaned_title,
      normalized_giftcards.quantity,
      COUNT(*) AS giftcard_count
    FROM normalized_giftcards
    LEFT JOIN giftcard_title_mapping
      ON giftcard_title_mapping.legacy_title = normalized_giftcards.cleaned_title
    WHERE giftcard_title_mapping.legacy_title IS NULL
    GROUP BY normalized_giftcards.cleaned_title, normalized_giftcards.quantity
  ) AS audit;

  IF unmapped_titles IS NOT NULL THEN
    RAISE EXCEPTION 'Legacy giftcard titles without amount mapping: %', unmapped_titles
      USING HINT = 'Complete the title -> amount mapping in src/lib/db/migrations/prod_legacy_to_current.sql and rerun the migration.';
  END IF;
END
$$;

WITH normalized_giftcards AS (
  SELECT
    id,
    quantity,
    trim(
      regexp_replace(
        regexp_replace(title, '^[[:space:]]*[0-9]+x[[:space:]]+', ''),
        '[[:space:]]*\(x[0-9]+\)[[:space:]]*$',
        ''
      )
    ) AS cleaned_title
  FROM giftcards
),
giftcard_title_mapping AS (
  SELECT *
  FROM (
    VALUES
      ('Massage de 1h', 'Massage de 1h', 60::NUMERIC(10, 0)),
      ('Massage de 1h00', 'Massage de 1h', 60::NUMERIC(10, 0)),
      ('Massage de 1h30', 'Massage de 1h30', 80::NUMERIC(10, 0)),
      ('Massage de 2h', 'Massage de 2h', 100::NUMERIC(10, 0)),
      ('Massage de 2h00', 'Massage de 2h', 100::NUMERIC(10, 0))
  ) AS mapping(legacy_title, canonical_title, unit_amount)
),
resolved_giftcards AS (
  SELECT
    normalized_giftcards.id,
    normalized_giftcards.quantity,
    giftcard_title_mapping.canonical_title,
    giftcard_title_mapping.unit_amount
  FROM normalized_giftcards
  INNER JOIN giftcard_title_mapping
    ON giftcard_title_mapping.legacy_title = normalized_giftcards.cleaned_title
)
UPDATE giftcards AS g
SET
  title = resolved_giftcards.canonical_title,
  amount_left = resolved_giftcards.quantity * resolved_giftcards.unit_amount
FROM resolved_giftcards
WHERE g.id = resolved_giftcards.id;

CREATE TABLE IF NOT EXISTS clients (
  id BIGSERIAL PRIMARY KEY,
  nom_complet TEXT NOT NULL,
  nom_normalise TEXT NOT NULL,
  notes_perso TEXT,
  adresse_postale TEXT
);

ALTER TABLE clients
ADD COLUMN IF NOT EXISTS adresse_postale TEXT;

ALTER TABLE clients
ADD COLUMN IF NOT EXISTS merged_into_client_id BIGINT;

ALTER TABLE clients
ADD COLUMN IF NOT EXISTS merged_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS clients_nom_normalise_idx
  ON clients (nom_normalise);

CREATE INDEX IF NOT EXISTS clients_nom_normalise_trgm_idx
  ON clients USING gin (nom_normalise gin_trgm_ops);

CREATE INDEX IF NOT EXISTS clients_active_nom_normalise_idx
  ON clients (nom_normalise)
  WHERE merged_into_client_id IS NULL;

CREATE TABLE IF NOT EXISTS client_name_aliases (
  id BIGSERIAL PRIMARY KEY,
  client_id BIGINT NOT NULL,
  nom_complet TEXT NOT NULL,
  nom_normalise TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (client_id, nom_normalise)
);

CREATE INDEX IF NOT EXISTS client_name_aliases_nom_normalise_idx
  ON client_name_aliases (nom_normalise);

CREATE TABLE IF NOT EXISTS client_merge_audits (
  id BIGSERIAL PRIMARY KEY,
  source_client_id BIGINT NOT NULL,
  target_client_id BIGINT NOT NULL,
  note TEXT,
  moved_giftcard_buyer_count INTEGER NOT NULL DEFAULT 0,
  moved_giftcard_recipient_count INTEGER NOT NULL DEFAULT 0,
  moved_livre_recettes_count INTEGER NOT NULL DEFAULT 0,
  moved_calendar_ingestion_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (source_client_id <> target_client_id)
);

CREATE TABLE IF NOT EXISTS client_reference_reassignment_audits (
  id BIGSERIAL PRIMARY KEY,
  source_client_id BIGINT,
  target_client_id BIGINT NOT NULL,
  reference_type TEXT NOT NULL CHECK (
    reference_type IN ('giftcard_buyer', 'giftcard_recipient', 'calendar_ingestion')
  ),
  reference_id TEXT NOT NULL,
  livre_recettes_id BIGINT,
  invoice_client_status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (source_client_id <> target_client_id)
);

ALTER TABLE client_reference_reassignment_audits
ALTER COLUMN source_client_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cartecadeau_date_expiration
  ON giftcards(date_expiration);

CREATE UNIQUE INDEX IF NOT EXISTS giftcards_payment_intent_id_idx
  ON giftcards(payment_intent_id)
  WHERE payment_intent_id IS NOT NULL;

CREATE VIEW giftcards_not_expired AS
SELECT
  id,
  title,
  amount_left,
  buyer_first_name,
  buyer_name,
  recipient_first_name,
  recipient_name,
  date_creation,
  date_expiration,
  date_massage_done,
  quantity,
  email,
  message,
  (date_expiration < CURRENT_DATE) AS is_expired
FROM giftcards
WHERE amount_left > 0;

CREATE TABLE IF NOT EXISTS giftcard_usages (
  id BIGSERIAL PRIMARY KEY,
  giftcard_id TEXT NOT NULL,
  calendar_event_id TEXT NOT NULL,
  massage_date DATE NOT NULL,
  montant_consomme NUMERIC(10, 0) NOT NULL CHECK (montant_consomme > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE giftcard_usages
DROP COLUMN IF EXISTS client_nom;

ALTER TABLE giftcard_usages
DROP COLUMN IF EXISTS prestation_label;

CREATE UNIQUE INDEX IF NOT EXISTS giftcard_usages_calendar_event_id_idx
  ON giftcard_usages(calendar_event_id);

CREATE INDEX IF NOT EXISTS giftcard_usages_giftcard_id_idx
  ON giftcard_usages(giftcard_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'clients_merged_into_client_id_fk'
  ) THEN
    ALTER TABLE clients
    ADD CONSTRAINT clients_merged_into_client_id_fk
      FOREIGN KEY (merged_into_client_id)
      REFERENCES clients(id)
      ON UPDATE CASCADE
      ON DELETE SET NULL;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'client_reference_reassignment_audits_source_client_id_fk'
  ) THEN
    ALTER TABLE client_reference_reassignment_audits
    ADD CONSTRAINT client_reference_reassignment_audits_source_client_id_fk
      FOREIGN KEY (source_client_id)
      REFERENCES clients(id)
      ON UPDATE CASCADE
      ON DELETE RESTRICT;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'client_reference_reassignment_audits_target_client_id_fk'
  ) THEN
    ALTER TABLE client_reference_reassignment_audits
    ADD CONSTRAINT client_reference_reassignment_audits_target_client_id_fk
      FOREIGN KEY (target_client_id)
      REFERENCES clients(id)
      ON UPDATE CASCADE
      ON DELETE RESTRICT;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'client_name_aliases_client_id_fk'
  ) THEN
    ALTER TABLE client_name_aliases
    ADD CONSTRAINT client_name_aliases_client_id_fk
      FOREIGN KEY (client_id)
      REFERENCES clients(id)
      ON UPDATE CASCADE
      ON DELETE CASCADE;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'client_merge_audits_source_client_id_fk'
  ) THEN
    ALTER TABLE client_merge_audits
    ADD CONSTRAINT client_merge_audits_source_client_id_fk
      FOREIGN KEY (source_client_id)
      REFERENCES clients(id)
      ON UPDATE CASCADE
      ON DELETE RESTRICT;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'client_merge_audits_target_client_id_fk'
  ) THEN
    ALTER TABLE client_merge_audits
    ADD CONSTRAINT client_merge_audits_target_client_id_fk
      FOREIGN KEY (target_client_id)
      REFERENCES clients(id)
      ON UPDATE CASCADE
      ON DELETE RESTRICT;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'giftcard_usages_giftcard_id_fk'
  ) THEN
    ALTER TABLE giftcard_usages
    ADD CONSTRAINT giftcard_usages_giftcard_id_fk
      FOREIGN KEY (giftcard_id)
      REFERENCES giftcards(id)
      ON UPDATE CASCADE
      ON DELETE CASCADE;
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS livre_recettes (
  id BIGSERIAL PRIMARY KEY,
  numero_facture INT NOT NULL UNIQUE CHECK (numero_facture > 0),
  date_encaissement DATE NOT NULL,
  client_nom TEXT NOT NULL,
  client_id BIGINT,
  nature_prestation TEXT NOT NULL,
  montant_encaisse NUMERIC(10, 0) NOT NULL CHECK (montant_encaisse > 0),
  moyen_paiement TEXT NOT NULL,
  payment_intent_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE livre_recettes
DROP COLUMN IF EXISTS identifiant_facture;

ALTER TABLE livre_recettes
ADD COLUMN IF NOT EXISTS client_nom TEXT;

ALTER TABLE livre_recettes
ADD COLUMN IF NOT EXISTS client_id BIGINT;

CREATE UNIQUE INDEX IF NOT EXISTS livre_recettes_payment_intent_id_idx
  ON livre_recettes(payment_intent_id)
  WHERE payment_intent_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS livre_recettes_date_encaissement_idx
  ON livre_recettes(date_encaissement DESC);

CREATE TABLE IF NOT EXISTS facture_counter (
  id INT PRIMARY KEY,
  value INT NOT NULL CHECK (value >= 0)
);

INSERT INTO facture_counter (id, value)
VALUES (1, 0)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS massage_catalogue (
  code TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  massage_price_id TEXT,
  amount_eur NUMERIC(10, 0) NOT NULL CHECK (amount_eur > 0),
  can_be_purchased_as_gift_card BOOLEAN NOT NULL DEFAULT FALSE,
  is_active_for_history BOOLEAN NOT NULL DEFAULT TRUE
);

ALTER TABLE massage_catalogue
ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';

ALTER TABLE massage_catalogue
ADD COLUMN IF NOT EXISTS massage_price_id TEXT;

ALTER TABLE massage_catalogue
ADD COLUMN IF NOT EXISTS can_be_purchased_as_gift_card BOOLEAN NOT NULL DEFAULT FALSE;

INSERT INTO massage_catalogue (code, label, amount_eur, is_active_for_history)
VALUES
  ('45min', 'Massage de 45min', 60, TRUE),
  ('1h', 'Massage de 1h', 75, TRUE),
  ('1h30', 'Massage de 1h30', 100, TRUE),
  ('2h', 'Massage de 2h', 120, TRUE)
ON CONFLICT (code) DO NOTHING;

UPDATE massage_catalogue
SET
  amount_eur = CASE code
    WHEN '45min' THEN 60
    WHEN '1h' THEN 75
    WHEN '1h30' THEN 100
    WHEN '2h' THEN 120
    ELSE amount_eur
  END,
  description = CASE code
    WHEN '45min' THEN 'Massage de 45min.'
    WHEN '1h' THEN 'Carte cadeau pour un massage de 1h.'
    WHEN '1h30' THEN 'Carte cadeau pour un massage de 1h30.'
    WHEN '2h' THEN 'Carte cadeau pour un massage de 2h.'
    ELSE description
  END,
  can_be_purchased_as_gift_card = CASE
    WHEN code IN ('1h', '1h30', '2h') THEN TRUE
    ELSE FALSE
  END
WHERE code IN ('45min', '1h', '1h30', '2h');

CREATE UNIQUE INDEX IF NOT EXISTS massage_catalogue_massage_price_id_idx
  ON massage_catalogue(massage_price_id)
  WHERE massage_price_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT INTO app_settings (key, value)
VALUES ('calendar_description_ignore_prefix', 'Massage')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS calendar_sync_states (
  source TEXT PRIMARY KEY,
  sync_token TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS calendar_event_ingestions (
  id BIGSERIAL PRIMARY KEY,
  calendar_id TEXT NOT NULL,
  calendar_event_id TEXT NOT NULL,
  calendar_event_updated TIMESTAMPTZ NOT NULL,
  event_start_date DATE,
  event_summary TEXT,
  event_notes TEXT,
  massage_duration_raw TEXT,
  massage_title TEXT,
  parsed_client_name TEXT,
  resolved_client_id BIGINT,
  client_resolution_status TEXT,
  client_resolution_suggestions JSONB,
  client_resolution_fingerprint TEXT,
  event_kind TEXT,
  status TEXT NOT NULL,
  message TEXT,
  giftcard_id TEXT,
  giftcard_usage_id BIGINT,
  livre_recettes_id BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE calendar_event_ingestions
ADD COLUMN IF NOT EXISTS event_notes TEXT;

ALTER TABLE calendar_event_ingestions
ADD COLUMN IF NOT EXISTS massage_duration_raw TEXT;

ALTER TABLE calendar_event_ingestions
ADD COLUMN IF NOT EXISTS massage_title TEXT;

ALTER TABLE calendar_event_ingestions
ADD COLUMN IF NOT EXISTS parsed_client_name TEXT;

ALTER TABLE calendar_event_ingestions
ADD COLUMN IF NOT EXISTS resolved_client_id BIGINT;

ALTER TABLE calendar_event_ingestions
ADD COLUMN IF NOT EXISTS client_resolution_status TEXT;

ALTER TABLE calendar_event_ingestions
ADD COLUMN IF NOT EXISTS client_resolution_suggestions JSONB;

ALTER TABLE calendar_event_ingestions
ADD COLUMN IF NOT EXISTS client_resolution_fingerprint TEXT;

ALTER TABLE calendar_event_ingestions
DROP COLUMN IF EXISTS massage_type_label;

CREATE UNIQUE INDEX IF NOT EXISTS calendar_event_ingestions_event_version_idx
  ON calendar_event_ingestions(calendar_event_id, calendar_event_updated);

CREATE INDEX IF NOT EXISTS calendar_event_ingestions_event_id_idx
  ON calendar_event_ingestions(calendar_event_id);

CREATE INDEX IF NOT EXISTS calendar_event_ingestions_created_at_idx
  ON calendar_event_ingestions(created_at DESC);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'calendar_event_ingestions_giftcard_id_fk'
  ) THEN
    ALTER TABLE calendar_event_ingestions
    ADD CONSTRAINT calendar_event_ingestions_giftcard_id_fk
      FOREIGN KEY (giftcard_id)
      REFERENCES giftcards(id)
      ON UPDATE CASCADE
      ON DELETE SET NULL;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'calendar_event_ingestions_giftcard_usage_id_fk'
  ) THEN
    ALTER TABLE calendar_event_ingestions
    ADD CONSTRAINT calendar_event_ingestions_giftcard_usage_id_fk
      FOREIGN KEY (giftcard_usage_id)
      REFERENCES giftcard_usages(id)
      ON UPDATE CASCADE
      ON DELETE SET NULL;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'calendar_event_ingestions_livre_recettes_id_fk'
  ) THEN
    ALTER TABLE calendar_event_ingestions
    ADD CONSTRAINT calendar_event_ingestions_livre_recettes_id_fk
      FOREIGN KEY (livre_recettes_id)
      REFERENCES livre_recettes(id)
      ON UPDATE CASCADE
      ON DELETE SET NULL;
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS giftcards_livre_recettes_id_idx
  ON giftcards(livre_recettes_id)
  WHERE livre_recettes_id IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'giftcards_livre_recettes_id_fk'
  ) THEN
    ALTER TABLE giftcards
    ADD CONSTRAINT giftcards_livre_recettes_id_fk
      FOREIGN KEY (livre_recettes_id)
      REFERENCES livre_recettes(id)
      ON UPDATE CASCADE
      ON DELETE SET NULL;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'giftcards_buyer_client_id_fk'
  ) THEN
    ALTER TABLE giftcards
    ADD CONSTRAINT giftcards_buyer_client_id_fk
      FOREIGN KEY (buyer_client_id)
      REFERENCES clients(id)
      ON UPDATE CASCADE
      ON DELETE SET NULL;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'giftcards_recipient_client_id_fk'
  ) THEN
    ALTER TABLE giftcards
    ADD CONSTRAINT giftcards_recipient_client_id_fk
      FOREIGN KEY (recipient_client_id)
      REFERENCES clients(id)
      ON UPDATE CASCADE
      ON DELETE SET NULL;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'livre_recettes_client_id_fk'
  ) THEN
    ALTER TABLE livre_recettes
    ADD CONSTRAINT livre_recettes_client_id_fk
      FOREIGN KEY (client_id)
      REFERENCES clients(id)
      ON UPDATE CASCADE
      ON DELETE SET NULL;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'calendar_event_ingestions_resolved_client_id_fk'
  ) THEN
    ALTER TABLE calendar_event_ingestions
    ADD CONSTRAINT calendar_event_ingestions_resolved_client_id_fk
      FOREIGN KEY (resolved_client_id)
      REFERENCES clients(id)
      ON UPDATE CASCADE
      ON DELETE SET NULL;
  END IF;
END
$$;

COMMIT;

-- Post-migration checks to run manually if needed:
-- SELECT COUNT(*) AS giftcards_count FROM giftcards;
-- SELECT COUNT(*) AS newsletter_subscribers_count FROM newsletter_subscribers;
-- SELECT COUNT(*) AS zero_or_null_amount_left
-- FROM giftcards
-- WHERE amount_left IS NULL OR amount_left <= 0;
-- SELECT title, quantity, amount_left FROM giftcards ORDER BY date_creation DESC LIMIT 20;
-- SELECT table_name
-- FROM information_schema.tables
-- WHERE table_schema = 'public'
--   AND table_name IN (
--     'clients',
--     'giftcard_usages',
--     'livre_recettes',
--     'facture_counter',
--     'massage_catalogue',
--     'app_settings',
--     'calendar_sync_states',
--     'calendar_event_ingestions'
--   )
-- ORDER BY table_name;
