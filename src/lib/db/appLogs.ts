import { pool } from "./pool";

export type AppLogLevel = "debug" | "info" | "warn" | "error" | "audit";

export interface AppLogInsert {
  level: AppLogLevel;
  source: string;
  event: string;
  message?: string | null;
  context?: Record<string, unknown> | null;
  paymentIntentId?: string | null;
  giftcardId?: string | null;
  dedupeKey?: string | null;
}

export async function insertAppLog(data: AppLogInsert) {
  await pool.query(
    `
    INSERT INTO app_logs (
      level,
      source,
      event,
      message,
      payment_intent_id,
      giftcard_id,
      dedupe_key,
      context
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `,
    [
      data.level,
      data.source,
      data.event,
      data.message ?? null,
      data.paymentIntentId ?? null,
      data.giftcardId ?? null,
      data.dedupeKey ?? null,
      data.context ?? null,
    ],
  );
}

export async function purgeOldAppLogs(daysToKeep = 30): Promise<number> {
  const res = await pool.query(
    `SELECT purge_old_app_logs($1) AS deleted_count`,
    [daysToKeep],
  );
  return Number(res.rows[0]?.deleted_count ?? 0);
}
