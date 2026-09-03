import { NextRequest, NextResponse } from "next/server";
import { buildExcelCsv, isAdminExportAuthorized } from "@/lib/adminExport";
import { listNewsletterSubscribersForExport } from "@/lib/db/newsletter";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api.admin.newsletter.export");

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!isAdminExportAuthorized(req)) {
    logger.warn({
      event: "newsletter.export_unauthorized",
      message: "Unauthorized newsletter export attempt",
      dedupeKey: "newsletter.export_unauthorized",
    });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const subscribers = await listNewsletterSubscribersForExport();
    const csv = buildExcelCsv([
      ["email"],
      ...subscribers.map((item) => [item.email]),
    ]);
    const date = new Date().toISOString().slice(0, 10);

    logger.audit({
      event: "newsletter.export_success",
      message: "Newsletter CSV export generated",
      context: {
        rows: subscribers.length,
      },
      dedupeKey: `newsletter.export_success|${date}|${subscribers.length}`,
    });

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="newsletter-subscribers-${date}.csv"`,
      },
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Unknown newsletter export error";

    logger.error({
      event: "newsletter.export_failed",
      message,
    });

    return NextResponse.json(
      { ok: false, error: "Erreur serveur" },
      { status: 500 },
    );
  }
}
