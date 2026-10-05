import { pool } from "./pool";

export type AdminGiftcardHistoryUsage = {
  massageDate: string;
  montantConsomme: number;
};

export type AdminGiftcardHistoryItem = {
  id: string;
  title: string;
  lastErrorCode: string | null;
  quantity: number;
  buyerFirstName: string | null;
  buyerName: string | null;
  buyerClientId: number | null;
  buyerAssignedClientName: string | null;
  recipientFirstName: string | null;
  recipientName: string | null;
  recipientClientId: number | null;
  recipientAssignedClientName: string | null;
  dateCreation: string;
  dateExpiration: string;
  amountLeft: number;
  montantConsomme: number;
  montantTotal: number;
  massagesRealises: AdminGiftcardHistoryUsage[];
};

function toPositiveInt(value: unknown, fieldName: string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${fieldName} invalide`);
  }
  return parsed;
}

function toPositiveIntOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function toAmount(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? Number(parsed.toFixed(0)) : 0;
}

export async function listAdminGiftcardHistory(): Promise<
  AdminGiftcardHistoryItem[]
> {
  const giftcardRows = await pool.query<{
    id: string;
    title: string;
    lastErrorCode: string | null;
    quantity: unknown;
    buyerFirstName: string | null;
    buyerName: string | null;
    buyerClientId: unknown;
    buyerAssignedClientName: string | null;
    recipientFirstName: string | null;
    recipientName: string | null;
    recipientClientId: unknown;
    recipientAssignedClientName: string | null;
    dateCreation: string;
    dateExpiration: string;
    amountLeft: unknown;
    montantConsomme: unknown;
    montantTotal: unknown;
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
      g.buyer_first_name AS "buyerFirstName",
      g.buyer_name AS "buyerName",
      g.buyer_client_id AS "buyerClientId",
      buyer_client.nom_complet AS "buyerAssignedClientName",
      g.recipient_first_name AS "recipientFirstName",
      g.recipient_name AS "recipientName",
      g.recipient_client_id AS "recipientClientId",
      recipient_client.nom_complet AS "recipientAssignedClientName",
      g.date_creation::text AS "dateCreation",
      g.date_expiration::text AS "dateExpiration",
      g.amount_left AS "amountLeft",
      COALESCE(usage_totals.montant_consomme_total, 0) AS "montantConsomme",
      COALESCE(
        livre_recettes.montant_encaisse,
        COALESCE(usage_totals.montant_consomme_total, 0) + g.amount_left,
        g.amount_left
      ) AS "montantTotal"
    FROM giftcards g
    LEFT JOIN usage_totals
      ON usage_totals.giftcard_id = g.id
    LEFT JOIN livre_recettes
      ON livre_recettes.id = g.livre_recettes_id
    LEFT JOIN clients buyer_client
      ON buyer_client.id = g.buyer_client_id
    LEFT JOIN clients recipient_client
      ON recipient_client.id = g.recipient_client_id
    ORDER BY g.date_creation DESC, g.id DESC
    `,
  );
  console.log("2 - giftcardRows OK", giftcardRows.rows.length);
  const giftcardIds = giftcardRows.rows.map((row) => row.id);
  const usagesByGiftcardId = new Map<string, AdminGiftcardHistoryUsage[]>();

  if (giftcardIds.length > 0) {
    console.log("3 - avant usageRows");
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
        montantConsomme: toAmount(row.montantConsomme),
      });
      usagesByGiftcardId.set(row.giftcardId, usages);
    }
  }
  console.log("5 - avant return");
  return giftcardRows.rows.map((row) => ({
    id: row.id,
    title: row.title,
    lastErrorCode: row.lastErrorCode,
    quantity: toPositiveInt(row.quantity, "quantity"),
    buyerFirstName: row.buyerFirstName,
    buyerName: row.buyerName,
    buyerClientId: toPositiveIntOrNull(row.buyerClientId),
    buyerAssignedClientName: row.buyerAssignedClientName,
    recipientFirstName: row.recipientFirstName,
    recipientName: row.recipientName,
    recipientClientId: toPositiveIntOrNull(row.recipientClientId),
    recipientAssignedClientName: row.recipientAssignedClientName,
    dateCreation: row.dateCreation,
    dateExpiration: row.dateExpiration,
    amountLeft: toAmount(row.amountLeft),
    montantConsomme: toAmount(row.montantConsomme),
    montantTotal: toAmount(row.montantTotal),
    massagesRealises: usagesByGiftcardId.get(row.id) ?? [],
  }));
}
