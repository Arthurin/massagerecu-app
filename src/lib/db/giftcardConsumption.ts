import { pool } from "./pool";

export type ConsumeGiftcardFromCalendarInput = {
  giftcardId: string;
  calendarEventId: string;
  massageDate: Date;
  prestationLabel: string;
  montantConsomme: number;
};

export type ConsumeGiftcardFromCalendarResult =
  | {
      inserted: true;
      giftcardId: string;
      usageId: number;
      amountLeft: number;
      overConsumed: boolean;
      firstMassageDateSet: boolean;
    }
  | {
      inserted: false;
      reason: "duplicate_event";
      giftcardId: string;
      usageId: number;
    };

const OVER_CONSUMED_CODE = "MONTANT_DÉPASSÉ";
const OVER_CONSUMED_MESSAGE =
  "le montant totale des massages réalisé à dépassé le montant de la carte cadeau";

function normalizeRequiredText(value: string, fieldName: string): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) {
    throw new Error(`${fieldName} est obligatoire`);
  }
  return normalized;
}

function normalizeOptionalText(value: string | null | undefined): string {
  return (value || "").replace(/\s+/g, " ").trim();
}

function normalizeAmount(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("montantConsomme doit etre un nombre strictement positif");
  }
  return Number(value.toFixed(0));
}

function resolveUsageClientName(input: {
  recipientName: string | null;
  buyerName: string | null;
}): string {
  const recipientName = normalizeOptionalText(input.recipientName);
  if (recipientName) {
    return recipientName;
  }

  const buyerName = normalizeOptionalText(input.buyerName);
  if (buyerName) {
    return buyerName;
  }

  return "Client carte cadeau";
}

function isUniqueViolation(error: unknown): error is { code: string } {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

export async function consumeGiftcardFromCalendarEvent(
  input: ConsumeGiftcardFromCalendarInput,
): Promise<ConsumeGiftcardFromCalendarResult> {
  const giftcardId = normalizeRequiredText(input.giftcardId, "giftcardId");
  const calendarEventId = normalizeRequiredText(
    input.calendarEventId,
    "calendarEventId",
  );
  const prestationLabel = normalizeRequiredText(
    input.prestationLabel,
    "prestationLabel",
  );
  const montantConsomme = normalizeAmount(input.montantConsomme);

  const client = await pool.connect();
  let transactionOpen = false;

  try {
    await client.query("BEGIN");
    transactionOpen = true;

    const existingUsage = await client.query<{
      id: number;
      giftcardId: string;
    }>(
      `
      SELECT
        id,
        giftcard_id AS "giftcardId"
      FROM giftcard_usages
      WHERE calendar_event_id = $1
      LIMIT 1
      `,
      [calendarEventId],
    );

    const duplicate = existingUsage.rows[0];
    if (duplicate) {
      await client.query("ROLLBACK");
      transactionOpen = false;

      return {
        inserted: false,
        reason: "duplicate_event",
        giftcardId: duplicate.giftcardId,
        usageId: duplicate.id,
      };
    }

    const giftcardResult = await client.query<{
      amountLeft: string;
      dateMassageDone: Date | null;
      recipientName: string | null;
      buyerName: string | null;
    }>(
      `
      SELECT
        amount_left AS "amountLeft",
        date_massage_done AS "dateMassageDone",
        recipient_name AS "recipientName",
        buyer_name AS "buyerName"
      FROM giftcards
      WHERE id = $1
      FOR UPDATE
      `,
      [giftcardId],
    );

    const giftcard = giftcardResult.rows[0];
    if (!giftcard) {
      throw new Error(`Carte cadeau introuvable: ${giftcardId}`);
    }

    const amountLeftBefore = Number(giftcard.amountLeft);
    const nextAmountLeft = Number(
      (amountLeftBefore - montantConsomme).toFixed(0),
    );
    const overConsumed = nextAmountLeft < 0;
    const firstMassageDateSet = giftcard.dateMassageDone === null;
    const usageClientName = resolveUsageClientName(giftcard);

    await client.query(
      `
      UPDATE giftcards
      SET
        amount_left = $1,
        date_massage_done = COALESCE(date_massage_done, $2),
        last_error_code = CASE WHEN $3 THEN $4 ELSE last_error_code END,
        last_error_message = CASE WHEN $3 THEN $5 ELSE last_error_message END,
        last_error_at = CASE WHEN $3 THEN NOW() ELSE last_error_at END
      WHERE id = $6
      `,
      [
        nextAmountLeft,
        input.massageDate,
        overConsumed,
        OVER_CONSUMED_CODE,
        OVER_CONSUMED_MESSAGE,
        giftcardId,
      ],
    );

    const usageInsert = await client.query<{ id: number }>(
      `
      INSERT INTO giftcard_usages (
        giftcard_id,
        calendar_event_id,
        massage_date,
        prestation_label,
        client_nom,
        montant_consomme
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id
      `,
      [
        giftcardId,
        calendarEventId,
        input.massageDate,
        prestationLabel,
        usageClientName,
        montantConsomme,
      ],
    );

    const usage = usageInsert.rows[0];
    if (!usage?.id) {
      throw new Error("Insertion giftcard_usages echouee");
    }

    await client.query("COMMIT");
    transactionOpen = false;

    return {
      inserted: true,
      giftcardId,
      usageId: usage.id,
      amountLeft: nextAmountLeft,
      overConsumed,
      firstMassageDateSet,
    };
  } catch (error: unknown) {
    if (transactionOpen) {
      await client.query("ROLLBACK");
      transactionOpen = false;
    }

    if (isUniqueViolation(error)) {
      const existing = await pool.query<{ id: number; giftcardId: string }>(
        `
        SELECT
          id,
          giftcard_id AS "giftcardId"
        FROM giftcard_usages
        WHERE calendar_event_id = $1
        LIMIT 1
        `,
        [calendarEventId],
      );
      const row = existing.rows[0];
      if (row) {
        return {
          inserted: false,
          reason: "duplicate_event",
          giftcardId: row.giftcardId,
          usageId: row.id,
        };
      }
    }

    throw error;
  } finally {
    client.release();
  }
}
