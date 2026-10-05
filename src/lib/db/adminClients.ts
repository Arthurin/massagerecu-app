import { pool } from "./pool";
import { normalizeClientName, normalizeClientNameForMatch } from "./clients";

export type AdminClientSearchResult = {
  id: number;
  nomComplet: string;
  matchedGiftcardId?: string | null;
  searchKind?: "name" | "giftcard";
};

export type AdminClientProfileMassage = {
  ingestionId: number;
  eventStartDate: string | null;
  eventKind: string | null;
  giftcardId: string | null;
  massageDurationRaw: string | null;
  massageTitle: string | null;
  eventNotes: string | null;
};

export type AdminClientGiftcardUsage = {
  massageDate: string;
  montantConsomme: number;
};

export type AdminClientProfileGiftcard = {
  id: string;
  title: string;
  lastErrorCode: string | null;
  quantity: number;
  message: string | null;
  buyerFirstName: string | null;
  buyerName: string | null;
  buyerClientId: number | null;
  recipientFirstName: string | null;
  recipientName: string | null;
  recipientClientId: number | null;
  dateCreation: string;
  dateExpiration: string;
  amountLeft: number;
  montantConsomme: number;
  montantTotal: number;
  isBuyer: boolean;
  isRecipient: boolean;
  massagesRealises: AdminClientGiftcardUsage[];
};

export type AdminClientProfile = {
  client: {
    id: number;
    nomComplet: string;
    notesPerso: string | null;
    adressePostale: string | null;
    mergedIntoClientId: number | null;
  };
  massages: AdminClientProfileMassage[];
  giftcards: AdminClientProfileGiftcard[];
};

export type CreatedAdminClient = {
  id: number;
  nomComplet: string;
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

function toPositiveIntOrNull(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return null;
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

export async function createAdminClient(
  rawName: string,
): Promise<CreatedAdminClient> {
  const nomComplet = normalizeClientName(rawName);
  const nomNormalise = normalizeClientNameForMatch(nomComplet);

  if (!nomComplet || !nomNormalise) {
    throw new Error("Nom du client invalide");
  }

  const result = await pool.query<{ id: unknown; nomComplet: string }>(
    `
    INSERT INTO clients (nom_complet, nom_normalise)
    VALUES ($1, $2)
    RETURNING
      id,
      nom_complet AS "nomComplet"
    `,
    [nomComplet, nomNormalise],
  );

  const client = result.rows[0];
  if (!client) {
    throw new Error("Création client impossible");
  }

  return {
    id: toPositiveInt(client.id, "id"),
    nomComplet: client.nomComplet,
  };
}

function toNonNegativeInt(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    return 0;
  }
  return parsed;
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
    WITH client_names AS (
      SELECT
        id,
        nom_complet AS "nomComplet",
        nom_normalise AS "matchName",
        nom_complet AS "displayName"
      FROM clients
      WHERE merged_into_client_id IS NULL

      UNION ALL

      SELECT
        client.id,
        client.nom_complet AS "nomComplet",
        alias.nom_normalise AS "matchName",
        alias.nom_complet AS "displayName"
      FROM client_name_aliases alias
      INNER JOIN clients client
        ON client.id = alias.client_id
      WHERE client.merged_into_client_id IS NULL
    ),
    ranked_clients AS (
      SELECT
        id,
        "nomComplet",
        MIN(
          CASE
            WHEN "matchName" = $1 THEN 0
            WHEN "matchName" LIKE $1 || '%' THEN 1
            WHEN "displayName" ILIKE $2 || '%' THEN 2
            ELSE 3
          END
        ) AS match_rank,
        MAX(similarity("matchName", $1)) AS match_similarity
      FROM client_names
      WHERE "matchName" LIKE '%' || $1 || '%'
         OR "displayName" ILIKE '%' || $2 || '%'
      GROUP BY id, "nomComplet"
    )
    SELECT
      id,
      "nomComplet"
    FROM ranked_clients
    ORDER BY
      match_rank ASC,
      match_similarity DESC,
      "nomComplet" ASC,
      id ASC
    LIMIT $3
    `,
    [normalizedQuery, displayQuery, limit],
  );

  return result.rows.map((row) => ({
    id: toPositiveInt(row.id, "id"),
    nomComplet: row.nomComplet,
    matchedGiftcardId: null,
    searchKind: "name",
  }));
}

export async function searchAdminClientsByGiftcardPrefix(
  rawQuery: string,
  options?: { limit?: number },
): Promise<AdminClientSearchResult[]> {
  const giftcardQuery = normalizeClientName(rawQuery);
  if (!giftcardQuery) {
    return [];
  }

  const limit = clampInteger(options?.limit ?? 20, 1, 50, 20);
  const result = await pool.query<{
    id: unknown;
    nomComplet: string;
    matchedGiftcardId: string;
  }>(
    `
    SELECT
      c.id,
      c.nom_complet AS "nomComplet",
      g.id AS "matchedGiftcardId"
    FROM giftcards g
    INNER JOIN clients c
      ON c.id = g.recipient_client_id
    WHERE g.recipient_client_id IS NOT NULL
      AND c.merged_into_client_id IS NULL
      AND g.id ILIKE $1 || '%'
    ORDER BY
      CASE WHEN g.id = $1 THEN 0 ELSE 1 END,
      g.id ASC
    LIMIT $2
    `,
    [giftcardQuery, limit],
  );

  return result.rows.map((row) => ({
    id: toPositiveInt(row.id, "id"),
    nomComplet: row.nomComplet,
    matchedGiftcardId: row.matchedGiftcardId,
    searchKind: "giftcard",
  }));
}

export async function searchAdminClientsByNameOrGiftcard(
  rawQuery: string,
  options?: { limit?: number },
): Promise<AdminClientSearchResult[]> {
  const limit = clampInteger(options?.limit ?? 20, 1, 50, 20);

  const [giftcardResults, nameResults] = await Promise.all([
    searchAdminClientsByGiftcardPrefix(rawQuery, { limit }),
    searchAdminClientsByName(rawQuery, { limit }),
  ]);

  return [...giftcardResults, ...nameResults].slice(0, limit);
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
    mergedIntoClientId: unknown;
  }>(
    `
    SELECT
      id,
      nom_complet AS "nomComplet",
      notes_perso AS "notesPerso",
      adresse_postale AS "adressePostale",
      merged_into_client_id AS "mergedIntoClientId"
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
    eventKind: string | null;
    giftcardId: string | null;
    massageDurationRaw: string | null;
    massageTitle: string | null;
    eventNotes: string | null;
  }>(
    `
    SELECT
      id AS "ingestionId",
      event_start_date::text AS "eventStartDate",
      event_kind AS "eventKind",
      giftcard_id AS "giftcardId",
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
    lastErrorCode: string | null;
    quantity: unknown;
    message: string | null;
    buyerFirstName: string | null;
    buyerName: string | null;
    buyerClientId: unknown;
    recipientFirstName: string | null;
    recipientName: string | null;
    recipientClientId: unknown;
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
      g.last_error_code AS "lastErrorCode",
      g.quantity,
      g.message,
      g.buyer_first_name AS "buyerFirstName",
      g.buyer_name AS "buyerName",
      g.buyer_client_id AS "buyerClientId",
      g.recipient_first_name AS "recipientFirstName",
      g.recipient_name AS "recipientName",
      g.recipient_client_id AS "recipientClientId",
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

  const giftcardIds = giftcardRows.rows.map((row) => row.id);
  const usagesByGiftcardId = new Map<string, AdminClientGiftcardUsage[]>();

  if (giftcardIds.length > 0) {
    const usageRows = await pool.query<{
      giftcardId: string;
      massageDate: string | null;
      montantConsomme: unknown;
    }>(
      `
      SELECT
        giftcard_id AS "giftcardId",
        massage_date::text AS "massageDate",
        montant_consomme AS "montantConsomme"
      FROM giftcard_usages
      WHERE giftcard_id = ANY($1::text[])
      ORDER BY massage_date ASC, id ASC
      `,
      [giftcardIds],
    );

    for (const row of usageRows.rows) {
      if (!row.giftcardId || !row.massageDate) continue;
      const usages = usagesByGiftcardId.get(row.giftcardId) ?? [];
      usages.push({
        massageDate: row.massageDate,
        montantConsomme: toNonNegativeInt(row.montantConsomme),
      });
      usagesByGiftcardId.set(row.giftcardId, usages);
    }
  }

  return {
    client: {
      id: toPositiveInt(client.id, "id"),
      nomComplet: client.nomComplet,
      notesPerso: normalizeOptionalNotes(client.notesPerso),
      adressePostale: normalizeOptionalAddress(client.adressePostale),
      mergedIntoClientId: toPositiveIntOrNull(client.mergedIntoClientId),
    },
    massages: massageRows.rows.map((row) => ({
      ingestionId: toPositiveInt(row.ingestionId, "ingestionId"),
      eventStartDate: row.eventStartDate,
      eventKind: row.eventKind,
      giftcardId: row.giftcardId,
      massageDurationRaw: row.massageDurationRaw,
      massageTitle: row.massageTitle,
      eventNotes: normalizeOptionalNotes(row.eventNotes),
    })),
    giftcards: giftcardRows.rows.map((row) => ({
      id: row.id,
      title: row.title,
      lastErrorCode: row.lastErrorCode,
      quantity: toPositiveInt(row.quantity, "quantity"),
      message: normalizeOptionalNotes(row.message),
      buyerFirstName: row.buyerFirstName,
      buyerName: row.buyerName,
      buyerClientId: toPositiveIntOrNull(row.buyerClientId),
      recipientFirstName: row.recipientFirstName,
      recipientName: row.recipientName,
      recipientClientId: toPositiveIntOrNull(row.recipientClientId),
      dateCreation: row.dateCreation,
      dateExpiration: row.dateExpiration,
      amountLeft: toNumeric(row.amountLeft),
      montantConsomme: toNumeric(row.montantConsomme),
      montantTotal: toNumeric(row.montantTotal),
      isBuyer: row.isBuyer,
      isRecipient: row.isRecipient,
      massagesRealises: usagesByGiftcardId.get(row.id) ?? [],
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
