import { NextRequest, NextResponse } from "next/server";
import { createLogger } from "@/lib/logger";
import {
  ClientManagementError,
  getClientMergePreview,
} from "@/lib/db/clientManagement";

const logger = createLogger("api.admin.clients.merge_preview");

function parsePositiveInt(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const sourceClientId = parsePositiveInt(id);
  const targetClientId = parsePositiveInt(
    req.nextUrl.searchParams.get("targetClientId"),
  );
  if (!sourceClientId || !targetClientId) {
    return NextResponse.json(
      { ok: false, error: "Identifiant client invalide" },
      { status: 400 },
    );
  }

  try {
    const preview = await getClientMergePreview({
      sourceClientId,
      targetClientId,
    });
    return NextResponse.json({ ok: true, preview });
  } catch (error: unknown) {
    if (error instanceof ClientManagementError) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: error.status },
      );
    }

    const message =
      error instanceof Error ? error.message : "Unknown merge preview error";
    logger.error({
      event: "admin_clients.merge_preview_failed",
      message,
      context: { sourceClientId, targetClientId },
    });
    return NextResponse.json(
      { ok: false, error: "Erreur serveur" },
      { status: 500 },
    );
  }
}
