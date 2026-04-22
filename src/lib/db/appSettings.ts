import { pool } from "./pool";

function normalizeRequiredText(value: string, fieldName: string): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) {
    throw new Error(`${fieldName} est obligatoire`);
  }
  return normalized;
}

export async function getAppSetting(key: string): Promise<string | null> {
  const normalizedKey = normalizeRequiredText(key, "key");

  const result = await pool.query<{ value: string }>(
    `
    SELECT value
    FROM app_settings
    WHERE key = $1
    LIMIT 1
    `,
    [normalizedKey],
  );

  const value = result.rows[0]?.value ?? null;
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed || null;
}

const DEFAULT_CALENDAR_DESCRIPTION_IGNORE_PREFIX = "Je vous invite à";

export async function getCalendarDescriptionIgnorePrefix(): Promise<string> {
  return (
    (await getAppSetting("calendar_description_ignore_prefix")) ||
    DEFAULT_CALENDAR_DESCRIPTION_IGNORE_PREFIX
  );
}
