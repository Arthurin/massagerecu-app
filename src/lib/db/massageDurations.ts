import { pool } from "./pool";

export type MassageDurationRow = {
  code: string;
  title: string;
  description: string;
  amountEur: number;
  massagePriceId: string | null;
  canBePurchasedAsGiftCard: boolean;
  isActiveForHistory: boolean;
};

export type GiftcardMassageDuration = {
  massagePriceId: string;
  title: string;
  description: string;
  unitPrice: number;
};

function normalizeDurationCode(value: string): string {
  return value.replace(/\s+/g, "").toLowerCase();
}

export async function listActiveMassageDurations(): Promise<
  MassageDurationRow[]
> {
  const result = await pool.query<{
    code: string;
    title: string;
    description: string | null;
    amountEur: string;
    massagePriceId: string | null;
    canBePurchasedAsGiftCard: boolean;
    isActiveForHistory: boolean;
  }>(
    `
    SELECT
      code,
      label AS title,
      COALESCE(description, '') AS description,
      amount_eur AS "amountEur",
      massage_price_id AS "massagePriceId",
      can_be_purchased_as_gift_card AS "canBePurchasedAsGiftCard",
      is_active_for_history AS "isActiveForHistory"
    FROM massage_catalogue
    WHERE is_active_for_history = TRUE
    ORDER BY code ASC
    `,
  );

  return result.rows
    .map((row) => ({
      code: row.code,
      title: row.title,
      description: row.description ?? "",
      amountEur: Number(row.amountEur),
      massagePriceId: row.massagePriceId,
      canBePurchasedAsGiftCard: row.canBePurchasedAsGiftCard,
      isActiveForHistory: row.isActiveForHistory,
    }))
    .filter((row) => Number.isFinite(row.amountEur) && row.amountEur > 0);
}

export async function listGiftcardMassageDurations(): Promise<
  GiftcardMassageDuration[]
> {
  const result = await pool.query<{
    massagePriceId: string | null;
    title: string;
    description: string | null;
    amountEur: string;
  }>(
    `
    SELECT
      massage_price_id AS "massagePriceId",
      label AS title,
      COALESCE(description, '') AS description,
      amount_eur AS "amountEur"
    FROM massage_catalogue
    WHERE can_be_purchased_as_gift_card = TRUE
      AND massage_price_id IS NOT NULL
    ORDER BY code ASC
    `,
  );

  return result.rows
    .map((row) => {
      if (!row.massagePriceId) return null;
      const unitPrice = Number(row.amountEur);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0) return null;

      return {
        massagePriceId: row.massagePriceId,
        title: row.title,
        description: row.description ?? "",
        unitPrice: Number(unitPrice.toFixed(0)),
      };
    })
    .filter((row): row is GiftcardMassageDuration => row !== null);
}

export async function getGiftcardMassageDurationByPriceId(
  massagePriceId: string,
): Promise<GiftcardMassageDuration | null> {
  const normalized = massagePriceId.replace(/\s+/g, " ").trim();
  if (!normalized) return null;

  const result = await pool.query<{
    massagePriceId: string | null;
    title: string;
    description: string | null;
    amountEur: string;
  }>(
    `
    SELECT
      massage_price_id AS "massagePriceId",
      label AS title,
      COALESCE(description, '') AS description,
      amount_eur AS "amountEur"
    FROM massage_catalogue
    WHERE can_be_purchased_as_gift_card = TRUE
      AND massage_price_id = $1
    LIMIT 1
    `,
    [normalized],
  );

  const row = result.rows[0];
  if (!row?.massagePriceId) return null;

  const unitPrice = Number(row.amountEur);
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) return null;

  return {
    massagePriceId: row.massagePriceId,
    title: row.title,
    description: row.description ?? "",
    unitPrice: Number(unitPrice.toFixed(0)),
  };
}

export async function getMassageDurationMapActiveForHistory(): Promise<
  Record<string, { amountEur: number; defaultLabel: string }>
> {
  const durations = await listActiveMassageDurations();

  const map: Record<string, { amountEur: number; defaultLabel: string }> = {};
  for (const duration of durations) {
    const durationConfig = {
      amountEur: Number(duration.amountEur.toFixed(0)),
      defaultLabel: duration.title,
    };
    map[normalizeDurationCode(duration.code)] = durationConfig;
    map[normalizeDurationCode(duration.title)] = durationConfig;
  }

  return map;
}
