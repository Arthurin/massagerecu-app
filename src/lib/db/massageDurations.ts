import { pool } from "./pool";

export type MassageDurationConfig = {
  code: string;
  label: string;
  amountEur: number;
};

function normalizeDurationCode(value: string): string {
  return value.replace(/\s+/g, "").toLowerCase();
}

export async function listActiveMassageDurations(): Promise<
  MassageDurationConfig[]
> {
  const result = await pool.query<{
    code: string;
    label: string;
    amountEur: string;
  }>(
    `
    SELECT
      code,
      label,
      amount_eur AS "amountEur"
    FROM massage_durations
    WHERE active = TRUE
    ORDER BY code ASC
    `,
  );

  return result.rows
    .map((row) => ({
      code: row.code,
      label: row.label,
      amountEur: Number(row.amountEur),
    }))
    .filter((row) => Number.isFinite(row.amountEur) && row.amountEur > 0);
}

const FALLBACK_MASSAGE_DURATIONS: MassageDurationConfig[] = [
  { code: "45min", label: "Massage de 45min", amountEur: 50 },
  { code: "1h", label: "Massage de 1h", amountEur: 60 },
  { code: "1h30", label: "Massage de 1h30", amountEur: 80 },
  { code: "2h", label: "Massage de 2h", amountEur: 100 },
];

export async function getMassageDurationMap(): Promise<
  Record<string, { amountEur: number; defaultLabel: string }>
> {
  const durations = await listActiveMassageDurations();
  const source = durations.length > 0 ? durations : FALLBACK_MASSAGE_DURATIONS;

  const map: Record<string, { amountEur: number; defaultLabel: string }> = {};
  for (const duration of source) {
    map[normalizeDurationCode(duration.code)] = {
      amountEur: Number(duration.amountEur.toFixed(0)),
      defaultLabel: duration.label,
    };
  }

  return map;
}
