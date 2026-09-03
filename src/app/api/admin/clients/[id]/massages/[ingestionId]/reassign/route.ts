import { NextRequest, NextResponse } from "next/server";
import { createLogger } from "@/lib/logger";
import {
  ClientManagementError,
  reassignCalendarIngestionClientReference,
} from "@/lib/db/clientManagement";

const logger = createLogger("api.admin.clients.massage_reassign");

function parsePositiveInt(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; ingestionId: string }> },
) {
  const { id, ingestionId } = await params;
  const sourceClientId = parsePositiveInt(id);
  const parsedIngestionId = parsePositiveInt(ingestionId);
  if (!sourceClientId || !parsedIngestionId) {
    return NextResponse.json(
      { ok: false, error: "Identifiant invalide" },
      { status: 400 },
    );
  }

  let payload: { targetClientId?: unknown };
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "JSON invalide" },
      { status: 400 },
    );
  }

  const targetClientId = parsePositiveInt(payload?.targetClientId);
  if (!targetClientId) {
    return NextResponse.json(
      { ok: false, error: "Client cible invalide" },
      { status: 400 },
    );
  }

  try {
    const result = await reassignCalendarIngestionClientReference({
      sourceClientId,
      targetClientId,
      ingestionId: parsedIngestionId,
    });
    return NextResponse.json({ ok: true, result });
  } catch (error: unknown) {
    if (error instanceof ClientManagementError) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: error.status },
      );
    }

    const message =
      error instanceof Error
        ? error.message
        : "Unknown massage reassignment error";
    logger.error({
      event: "admin_clients.massage_reassign_failed",
      message,
      context: {
        sourceClientId,
        targetClientId,
        ingestionId: parsedIngestionId,
      },
    });
    return NextResponse.json(
      { ok: false, error: "Erreur serveur" },
      { status: 500 },
    );
  }
}
