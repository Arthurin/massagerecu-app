import { NextRequest, NextResponse } from "next/server";
import { createLogger } from "@/lib/logger";
import { searchAdminClientsByNameOrGiftcard } from "@/lib/db/adminClients";

const logger = createLogger("api.admin.clients.search");

function normalizeQuery(value: string | null): string {
  if (!value) return "";
  return value.replace(/\s+/g, " ").trim();
}

export async function GET(req: NextRequest) {
  const q = normalizeQuery(req.nextUrl.searchParams.get("q"));
  if (!q) {
    return NextResponse.json({ ok: true, query: "", results: [] });
  }

  try {
    const results = await searchAdminClientsByNameOrGiftcard(q, { limit: 20 });
    return NextResponse.json({
      ok: true,
      query: q,
      results,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Unknown search error";

    logger.error({
      event: "admin_clients.search_failed",
      message,
      context: {
        query: q,
      },
    });

    return NextResponse.json(
      { ok: false, error: "Erreur serveur" },
      { status: 500 },
    );
  }
}
