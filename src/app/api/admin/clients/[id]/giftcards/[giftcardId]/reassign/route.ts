import { NextRequest, NextResponse } from "next/server";
import { createLogger } from "@/lib/logger";
import {
  ClientManagementError,
  reassignGiftcardClientReference,
} from "@/lib/db/clientManagement";

const logger = createLogger("api.admin.clients.giftcard_reassign");

function parsePositiveInt(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; giftcardId: string }> },
) {
  const { id, giftcardId } = await params;
  const sourceClientId = parsePositiveInt(id);
  if (!sourceClientId || !giftcardId.trim()) {
    return NextResponse.json(
      { ok: false, error: "Identifiant invalide" },
      { status: 400 },
    );
  }

  let payload: { targetClientId?: unknown; role?: unknown };
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "JSON invalide" },
      { status: 400 },
    );
  }

  const targetClientId = parsePositiveInt(payload?.targetClientId);
  const role = payload?.role;
  if (!targetClientId || (role !== "buyer" && role !== "recipient")) {
    return NextResponse.json(
      { ok: false, error: "Réattribution invalide" },
      { status: 400 },
    );
  }

  try {
    const result = await reassignGiftcardClientReference({
      sourceClientId,
      targetClientId,
      giftcardId,
      role,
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
        : "Unknown giftcard reassignment error";
    logger.error({
      event: "admin_clients.giftcard_reassign_failed",
      message,
      context: { sourceClientId, targetClientId, giftcardId, role },
    });
    return NextResponse.json(
      { ok: false, error: "Erreur serveur" },
      { status: 500 },
    );
  }
}
