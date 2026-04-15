import { pool } from "./pool";

export async function getCalendarSyncToken(
  source: string,
): Promise<string | null> {
  const normalized = source.trim();
  if (!normalized) {
    throw new Error("source est obligatoire");
  }

  const result = await pool.query<{ syncToken: string | null }>(
    `
    SELECT sync_token AS "syncToken"
    FROM calendar_sync_states
    WHERE source = $1
    LIMIT 1
    `,
    [normalized],
  );

  return result.rows[0]?.syncToken ?? null;
}

export async function upsertCalendarSyncToken(
  source: string,
  syncToken: string | null,
): Promise<void> {
  const normalized = source.trim();
  if (!normalized) {
    throw new Error("source est obligatoire");
  }

  await pool.query(
    `
    INSERT INTO calendar_sync_states (source, sync_token, updated_at)
    VALUES ($1, $2, NOW())
    ON CONFLICT (source)
    DO UPDATE SET
      sync_token = EXCLUDED.sync_token,
      updated_at = NOW()
    `,
    [normalized, syncToken],
  );
}
