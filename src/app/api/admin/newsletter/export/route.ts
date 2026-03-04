import { NextRequest, NextResponse } from "next/server";
import { listNewsletterSubscribersForExport } from "@/lib/db/newsletter";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api.admin.newsletter.export");

export const runtime = "nodejs";

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.NEWSLETTER_EXPORT_SECRET;
  if (!secret) return false;

  const bearer = req.headers.get("authorization");
  const headerSecret = req.headers.get("x-newsletter-export-secret");

  if (headerSecret && headerSecret === secret) return true;
  if (bearer && bearer === `Bearer ${secret}`) return true;

  return false;
}

function escapeCsv(value: string): string {
  const safe = value.replace(/\r?\n/g, " ").trim();
  if (!/[",\n]/.test(safe)) return safe;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    logger.warn({
      event: "newsletter.export_unauthorized",
      message: "Unauthorized newsletter export attempt",
      dedupeKey: "newsletter.export_unauthorized",
    });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const subscribers = await listNewsletterSubscribersForExport();
    const csv = ["email", ...subscribers.map((item) => escapeCsv(item.email))].join(
      "\n",
    );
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
      error instanceof Error ? error.message : "Unknown newsletter export error";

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
