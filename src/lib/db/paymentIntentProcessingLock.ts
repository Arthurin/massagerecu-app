import { pool } from "./pool";

const LOCK_NAMESPACE = 913_407;

export type PaymentIntentProcessingLock = {
  acquired: boolean;
  release: () => Promise<void>;
};

function normalizeRequiredText(value: string, fieldName: string): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) {
    throw new Error(`${fieldName} est obligatoire`);
  }
  return normalized;
}

export async function tryAcquirePaymentIntentProcessingLock(
  paymentIntentId: string,
): Promise<PaymentIntentProcessingLock> {
  const normalizedPaymentIntentId = normalizeRequiredText(
    paymentIntentId,
    "paymentIntentId",
  );

  const client = await pool.connect();
  try {
    const result = await client.query<{ acquired: boolean }>(
      `
      SELECT pg_try_advisory_lock($1, hashtext($2)) AS acquired
      `,
      [LOCK_NAMESPACE, normalizedPaymentIntentId],
    );

    const acquired = result.rows[0]?.acquired === true;
    if (!acquired) {
      client.release();
      return {
        acquired: false,
        release: async () => {},
      };
    }

    let released = false;
    return {
      acquired: true,
      release: async () => {
        if (released) return;
        released = true;

        try {
          await client.query(
            `
            SELECT pg_advisory_unlock($1, hashtext($2))
            `,
            [LOCK_NAMESPACE, normalizedPaymentIntentId],
          );
        } finally {
          client.release();
        }
      },
    };
  } catch (error) {
    client.release();
    throw error;
  }
}
