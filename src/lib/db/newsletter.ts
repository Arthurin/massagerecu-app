import { pool } from "./pool";

export type NewsletterExportRow = {
  email: string;
  createdAt: Date;
};

export async function upsertNewsletterSubscriber(
  email: string,
  source = "website",
): Promise<boolean> {
  const insertRes = await pool.query(
    `
    INSERT INTO newsletter_subscribers (email, source)
    VALUES ($1, $2)
    ON CONFLICT (email) DO NOTHING
    RETURNING id
    `,
    [email, source],
  );

  if ((insertRes.rowCount ?? 0) > 0) {
    return true;
  }

  await pool.query(
    `
    UPDATE newsletter_subscribers
    SET updated_at = NOW()
    WHERE email = $1
    `,
    [email],
  );

  return false;
}

export async function listNewsletterSubscribersForExport(): Promise<
  NewsletterExportRow[]
> {
  const res = await pool.query<NewsletterExportRow>(
    `
    SELECT email, created_at AS "createdAt"
    FROM newsletter_subscribers
    ORDER BY created_at ASC
    `,
  );

  return res.rows;
}
