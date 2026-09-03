import { NextRequest, NextResponse } from "next/server";
import { buildExcelCsv, isAdminExportAuthorized } from "@/lib/adminExport";
import { listLivreRecettesForYearExport } from "@/lib/db/livreRecettes";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api.admin.livre_recettes.export");

export const runtime = "nodejs";

const MIN_EXPORT_YEAR = 2026;
const MAX_EXPORT_YEAR = 2036;

function parseExportYear(value: string | null): number | null {
  if (!value || !/^\d{4}$/.test(value)) return null;
  const year = Number(value);
  if (year < MIN_EXPORT_YEAR || year > MAX_EXPORT_YEAR) return null;
  return year;
}

export async function GET(req: NextRequest) {
  if (!isAdminExportAuthorized(req)) {
    logger.warn({
      event: "livre_recettes.export_unauthorized",
      message: "Unauthorized livre_recettes export attempt",
      dedupeKey: "livre_recettes.export_unauthorized",
    });
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const year = parseExportYear(req.nextUrl.searchParams.get("year"));
  if (!year) {
    return NextResponse.json(
      { ok: false, error: "Année d’export invalide" },
      { status: 400 },
    );
  }

  try {
    const rows = await listLivreRecettesForYearExport(year);
    const csv = buildExcelCsv([
      [
        "Date",
        "Référence de la facture",
        "Client",
        "Nature",
        "Montant",
        "Mode de règlement",
      ],
      ...rows.map((row) => [
        row.dateEncaissement,
        String(row.numeroFacture),
        row.clientNom,
        row.naturePrestation,
        row.montantEncaisse,
        row.moyenPaiement,
      ]),
    ]);

    logger.audit({
      event: "livre_recettes.export_success",
      message: "Livre de recettes CSV export generated",
      context: {
        year,
        rows: rows.length,
      },
      dedupeKey: `livre_recettes.export_success|${year}|${rows.length}`,
    });

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="livre-recettes-${year}.csv"`,
      },
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Unknown livre_recettes export error";

    logger.error({
      event: "livre_recettes.export_failed",
      message,
      context: { year },
    });

    return NextResponse.json(
      { ok: false, error: "Erreur serveur" },
      { status: 500 },
    );
  }
}
