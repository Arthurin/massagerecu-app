import { NextRequest } from "next/server";

export function isAdminExportAuthorized(req: NextRequest): boolean {
  const secret = process.env.ADMIN_EXPORT_SECRET;
  if (!secret) return false;

  const bearer = req.headers.get("authorization");
  const headerSecret = req.headers.get("x-admin-export-secret");

  if (headerSecret && headerSecret === secret) return true;
  if (bearer && bearer === `Bearer ${secret}`) return true;

  return false;
}

export function escapeCsvValue(value: string, separator = ";"): string {
  const safe = value.replace(/\r?\n/g, " ").trim();
  const mustQuote =
    safe.includes(separator) || safe.includes('"') || safe.includes("\n");

  if (!mustQuote) return safe;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildExcelCsv(rows: string[][], separator = ";"): string {
  const csv = rows
    .map((row) =>
      row.map((value) => escapeCsvValue(value, separator)).join(separator),
    )
    .join("\r\n");

  return `\uFEFF${csv}`;
}
