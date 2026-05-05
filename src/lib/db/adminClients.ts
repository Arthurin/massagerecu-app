import { pool } from "./pool";
import { normalizeClientName, normalizeClientNameForMatch } from "./clients";

export type AdminClientSearchResult = {
  id: number;
  nomComplet: string;
};

export type AdminClientProfileMassage = {
  ingestionId: number;
  eventStartDate: string | null;
  massageDurationRaw: string | null;
  massageTitle: string | null;
  eventNotes: string | null;
};

export type AdminClientProfileGiftcard = {
  id: string;
  title: string;
  buyerName: string | null;
  recipientName: string | null;
  dateCreation: string;
  dateExpiration: string;
  amountLeft: number;
  montantConsomme: number;
  montantTotal: number;
  isBuyer: boolean;
  isRecipient: boolean;
};

export type AdminClientProfile = {
  client: {
    id: number;
    nomComplet: string;
    notesPerso: string | null;
    adressePostale: string | null;
  };
  massages: AdminClientProfileMassage[];
  giftcards: AdminClientProfileGiftcard[];
};

function clampInteger(
  value: number,
  min: number,
  max: number,
  fallback: number,
): number {
  if (!Number.isInteger(value)) return fallback;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function toPositiveInt(value: unknown, fieldName: string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${fieldName} invalide`);
  }
  return parsed;
}

function toNumeric(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Number(parsed.toFixed(0));
}

function normalizeOptionalNotes(
  value: string | null | undefined,
): string | null {
  if (value === null || value === undefined) return null;
  const normalized = value.replace(/\r\n/g, "\n").trim();
  return normalized ? normalized : null;
}

function normalizeOptionalAddress(
  value: string | null | undefined,
): string | null {
  if (value === null || value === undefined) return null;
  const normalized = value.replace(/\r\n/g, "\n").trim();
  return normalized ? normalized : null;
}

export async function searchAdminClientsByName(
  rawQuery: string,
  options?: { limit?: number },
): Promise<AdminClientSearchResult[]> {
  const displayQuery = normalizeClientName(rawQuery);
  const normalizedQuery = normalizeClientNameForMatch(rawQuery);
  if (!displayQuery || !normalizedQuery) {
    return [];
  }

  const limit = clampInteger(options?.limit ?? 20, 1, 50, 20);

  const result = await pool.query<{ id: unknown; nomComplet: string }>(
    `
    SELECT
      id,
      nom_complet AS "nomComplet"
    FROM clients
    WHERE nom_normalise LIKE '%' || $1 || '%'
       OR nom_complet ILIKE '%' || $2 || '%'
    ORDER BY
      CASE
        WHEN nom_normalise = $1 THEN 0
        WHEN nom_normalise LIKE $1 || '%' THEN 1
        WHEN nom_complet ILIKE $2 || '%' THEN 2
        ELSE 3
      END,
      similarity(nom_normalise, $1) DESC,
      nom_complet ASC,
      id ASC
    LIMIT $3
    `,
    [normalizedQuery, displayQuery, limit],
  );

  return result.rows.map((row) => ({
    id: toPositiveInt(row.id, "id"),
    nomComplet: row.nomComplet,
  }));
}

export async function getAdminClientProfileById(
  clientId: number,
): Promise<AdminClientProfile | null> {
  const safeClientId = toPositiveInt(clientId, "clientId");

  const clientRow = await pool.query<{
    id: unknown;
    nomComplet: string;
    notesPerso: string | null;
    adressePostale: string | null;
  }>(
    `
    SELECT
      id,
      nom_complet AS "nomComplet",
      notes_perso AS "notesPerso",
      adresse_postale AS "adressePostale"
    FROM clients
    WHERE id = $1
    LIMIT 1
    `,
    [safeClientId],
  );

  const client = clientRow.rows[0];
  if (!client) return null;

  const massageRows = await pool.query<{
    ingestionId: unknown;
    eventStartDate: string | null;
    massageDurationRaw: string | null;
    massageTitle: string | null;
    eventNotes: string | null;
  }>(
    `
    SELECT
      id AS "ingestionId",
      event_start_date::text AS "eventStartDate",
      massage_duration_raw AS "massageDurationRaw",
      massage_title AS "massageTitle",
      event_notes AS "eventNotes"
    FROM calendar_event_ingestions
    WHERE resolved_client_id = $1
      AND status IN ('processed_massage', 'processed_cc', 'processed_cc_warning')
    ORDER BY event_start_date DESC NULLS LAST, id DESC
    LIMIT 500
    `,
    [safeClientId],
  );

  const giftcardRows = await pool.query<{
    id: string;
    title: string;
    buyerName: string | null;
    recipientName: string | null;
    dateCreation: string;
    dateExpiration: string;
    amountLeft: unknown;
    montantConsomme: unknown;
    montantTotal: unknown;
    isBuyer: boolean;
    isRecipient: boolean;
  }>(
    `
    WITH usage_totals AS (
      SELECT
        giftcard_id,
        COALESCE(SUM(montant_consomme), 0) AS montant_consomme_total
      FROM giftcard_usages
      GROUP BY giftcard_id
    )
    SELECT
      g.id,
      g.title,
      g.buyer_name AS "buyerName",
      g.recipient_name AS "recipientName",
      g.date_creation::text AS "dateCreation",
      g.date_expiration::text AS "dateExpiration",
      g.amount_left AS "amountLeft",
      COALESCE(ut.montant_consomme_total, 0) AS "montantConsomme",
      COALESCE(
        lr.montant_encaisse,
        COALESCE(ut.montant_consomme_total, 0) + g.amount_left,
        g.amount_left
      ) AS "montantTotal",
      (g.buyer_client_id = $1) AS "isBuyer",
      (g.recipient_client_id = $1) AS "isRecipient"
    FROM giftcards g
    LEFT JOIN usage_totals ut
      ON ut.giftcard_id = g.id
    LEFT JOIN livre_recettes lr
      ON lr.id = g.livre_recettes_id
    WHERE g.buyer_client_id = $1
       OR g.recipient_client_id = $1
    ORDER BY g.date_creation DESC, g.id DESC
    `,
    [safeClientId],
  );

  return {
    client: {
      id: toPositiveInt(client.id, "id"),
      nomComplet: client.nomComplet,
      notesPerso: normalizeOptionalNotes(client.notesPerso),
      adressePostale: normalizeOptionalAddress(client.adressePostale),
    },
    massages: massageRows.rows.map((row) => ({
      ingestionId: toPositiveInt(row.ingestionId, "ingestionId"),
      eventStartDate: row.eventStartDate,
      massageDurationRaw: row.massageDurationRaw,
      massageTitle: row.massageTitle,
      eventNotes: normalizeOptionalNotes(row.eventNotes),
    })),
    giftcards: giftcardRows.rows.map((row) => ({
      id: row.id,
      title: row.title,
      buyerName: row.buyerName,
      recipientName: row.recipientName,
      dateCreation: row.dateCreation,
      dateExpiration: row.dateExpiration,
      amountLeft: toNumeric(row.amountLeft),
      montantConsomme: toNumeric(row.montantConsomme),
      montantTotal: toNumeric(row.montantTotal),
      isBuyer: row.isBuyer,
      isRecipient: row.isRecipient,
    })),
  };
}

export async function updateAdminClientNotes(
  clientId: number,
  notesPerso: string | null,
): Promise<{ id: number; notesPerso: string | null } | null> {
  const safeClientId = toPositiveInt(clientId, "clientId");
  const normalizedNotes = normalizeOptionalNotes(notesPerso);

  const result = await pool.query<{ id: unknown; notesPerso: string | null }>(
    `
    UPDATE clients
    SET notes_perso = $2
    WHERE id = $1
    RETURNING
      id,
      notes_perso AS "notesPerso"
    `,
    [safeClientId, normalizedNotes],
  );

  const row = result.rows[0];
  if (!row) return null;

  return {
    id: toPositiveInt(row.id, "id"),
    notesPerso: normalizeOptionalNotes(row.notesPerso),
  };
}
