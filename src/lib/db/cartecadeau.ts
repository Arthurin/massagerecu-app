import { pool } from "./pool";

export interface GiftCardInsert {
  id: string;
  paymentIntentId: string | null;
  livreRecettesId?: number | null;

  buyerFirstName?: string | null;
  buyerName: string | null;
  recipientFirstName?: string | null;
  recipientName: string | null;
  buyerClientId?: number | null;
  recipientClientId?: number | null;

  dateCreation: Date;
  dateExpiration: Date;
  dateMassageDone?: Date | null;

  title: string;
  quantity: number;

  email: string | null;
  message: string | null;

  status: string;
  isExpired: boolean;
  amountLeft: number;
}

/**
 * Verifie si un paymentIntentId existe deja (idempotence Stripe)
 */
export async function giftcardExistsByPaymentIntent(
  paymentIntentId: string,
): Promise<boolean> {
  const res = await pool.query(
    `SELECT 1 FROM giftcards WHERE payment_intent_id = $1 LIMIT 1`,
    [paymentIntentId],
  );

  return (res.rowCount ?? 0) > 0;
}

/**
 * Genere l'id metier aammjj.n
 */
export async function generateGiftcardId(dateCreation: Date): Promise<string> {
  const y = dateCreation.getFullYear().toString().slice(2);
  const m = String(dateCreation.getMonth() + 1).padStart(2, "0");
  const d = String(dateCreation.getDate()).padStart(2, "0");

  const prefix = `${y}${m}${d}`;

  const res = await pool.query(
    `SELECT COUNT(*) FROM giftcards WHERE id LIKE $1`,
    [`${prefix}.%`],
  );

  const count = Number(res.rows[0].count);
  return `${prefix}.${count + 1}`;
}

export async function createGiftcard(data: GiftCardInsert) {
  const res = await pool.query(
    `
    INSERT INTO giftcards (
      id,
      payment_intent_id,
      livre_recettes_id,
      buyer_first_name,
      buyer_name,
      recipient_first_name,
      recipient_name,
      buyer_client_id,
      recipient_client_id,
      date_creation,
      date_expiration,
      date_massage_done,
      title,
      quantity,
      email,
      message,
      status,
      is_expired,
      amount_left
    )
    VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8, $9,
      $10, $11, $12, $13,
      $14, $15, $16,
      $17, $18, $19
    )
    RETURNING id
    `,
    [
      data.id,
      data.paymentIntentId,
      data.livreRecettesId ?? null,

      data.buyerFirstName ?? null,
      data.buyerName,
      data.recipientFirstName ?? null,
      data.recipientName,
      data.buyerClientId ?? null,
      data.recipientClientId ?? null,

      data.dateCreation,
      data.dateExpiration,
      data.dateMassageDone ?? null,

      data.title,
      data.quantity,

      data.email,
      data.message,

      data.status,
      data.isExpired,
      data.amountLeft,
    ],
  );

  return res.rows[0].id;
}

/**
 * Recuperation d'une carte cadeau par paymentIntentId
 */
export async function getGiftcardByPaymentIntent(paymentIntentId: string) {
  const res = await pool.query(
    `
    SELECT
      id,
      email,
      status,
      livre_recettes_id AS "livreRecettesId"
    FROM giftcards
    WHERE payment_intent_id = $1
    `,
    [paymentIntentId],
  );

  return res.rows[0] ?? null;
}

export type GiftcardClientResolutionData = {
  id: string;
  buyerFirstName: string | null;
  buyerName: string | null;
  recipientFirstName: string | null;
  recipientName: string | null;
  buyerClientId: number | null;
  recipientClientId: number | null;
  livreRecettesId: unknown;
};

export async function getGiftcardClientResolutionData(
  giftcardId: string,
): Promise<GiftcardClientResolutionData | null> {
  const res = await pool.query<GiftcardClientResolutionData>(
    `
    SELECT
      id,
      buyer_first_name AS "buyerFirstName",
      buyer_name AS "buyerName",
      recipient_first_name AS "recipientFirstName",
      recipient_name AS "recipientName",
      buyer_client_id AS "buyerClientId",
      recipient_client_id AS "recipientClientId",
      livre_recettes_id AS "livreRecettesId"
    FROM giftcards
    WHERE id = $1
    LIMIT 1
    `,
    [giftcardId],
  );

  return res.rows[0] ?? null;
}

export async function attachGiftcardBuyerClientId(
  giftcardId: string,
  clientId: number,
): Promise<void> {
  await pool.query(
    `
    UPDATE giftcards
    SET buyer_client_id = COALESCE(buyer_client_id, $1)
    WHERE id = $2
    `,
    [clientId, giftcardId],
  );
}

export async function attachGiftcardRecipientClientId(
  giftcardId: string,
  clientId: number,
): Promise<void> {
  await pool.query(
    `
    UPDATE giftcards
    SET recipient_client_id = COALESCE(recipient_client_id, $1)
    WHERE id = $2
    `,
    [clientId, giftcardId],
  );
}

export async function updateGiftCardLivreRecettesIdByPaymentIntent(
  paymentIntentId: string,
  livreRecettesId: number,
) {
  const res = await pool.query(
    `
    UPDATE giftcards
    SET livre_recettes_id = $1
    WHERE payment_intent_id = $2
    `,
    [livreRecettesId, paymentIntentId],
  );

  return res.rowCount ?? 0;
}

export async function updateGiftCardLivreRecettesIdById(
  giftcardId: string,
  livreRecettesId: number,
) {
  const res = await pool.query(
    `
    UPDATE giftcards
    SET livre_recettes_id = $1
    WHERE id = $2
    `,
    [livreRecettesId, giftcardId],
  );

  return res.rowCount ?? 0;
}

export async function updateGiftCardStatusById(
  giftcardId: string,
  status: "processing" | "completed" | "failed",
  options?: {
    errorCode?: string | null;
    errorMessage?: string | null;
    errorAt?: Date | null;
    incrementFailureCount?: boolean;
    clearError?: boolean;
  },
) {
  const setClauses: string[] = ["status = $1"];
  const params: any[] = [status];
  let paramIndex = 2;

  if (options?.clearError) {
    setClauses.push("last_error_code = NULL");
    setClauses.push("last_error_message = NULL");
    setClauses.push("last_error_at = NULL");
  }

  if (options?.errorCode !== undefined) {
    setClauses.push(`last_error_code = $${paramIndex}`);
    params.push(options.errorCode);
    paramIndex++;
  }

  if (options?.errorMessage !== undefined) {
    setClauses.push(`last_error_message = $${paramIndex}`);
    params.push(options.errorMessage);
    paramIndex++;
  }

  if (options?.errorAt !== undefined) {
    setClauses.push(`last_error_at = $${paramIndex}`);
    params.push(options.errorAt);
    paramIndex++;
  }

  if (options?.incrementFailureCount) {
    setClauses.push("failure_count = failure_count + 1");
  }

  const res = await pool.query(
    `
    UPDATE giftcards
    SET ${setClauses.join(", ")}
    WHERE id = $${paramIndex}
    `,
    [...params, giftcardId],
  );

  return res.rowCount ?? 0;
}

export async function updateGiftCardStatusByPaymentIntent(
  paymentIntentId: string,
  status: "processing" | "completed" | "failed",
  options?: {
    errorCode?: string | null;
    errorMessage?: string | null;
    errorAt?: Date | null;
    incrementFailureCount?: boolean;
    clearError?: boolean;
  },
) {
  const setClauses: string[] = ["status = $1"];
  const params: any[] = [status];
  let paramIndex = 2;

  if (options?.clearError) {
    setClauses.push("last_error_code = NULL");
    setClauses.push("last_error_message = NULL");
    setClauses.push("last_error_at = NULL");
  }

  if (options?.errorCode !== undefined) {
    setClauses.push(`last_error_code = $${paramIndex}`);
    params.push(options.errorCode);
    paramIndex++;
  }

  if (options?.errorMessage !== undefined) {
    setClauses.push(`last_error_message = $${paramIndex}`);
    params.push(options.errorMessage);
    paramIndex++;
  }

  if (options?.errorAt !== undefined) {
    setClauses.push(`last_error_at = $${paramIndex}`);
    params.push(options.errorAt);
    paramIndex++;
  }

  if (options?.incrementFailureCount) {
    setClauses.push("failure_count = failure_count + 1");
  }

  const res = await pool.query(
    `
    UPDATE giftcards
    SET ${setClauses.join(", ")}
    WHERE payment_intent_id = $${paramIndex}
    `,
    [...params, paymentIntentId],
  );

  return res.rowCount ?? 0;
}
