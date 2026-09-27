import { NextRequest, NextResponse } from "next/server";
import { createLogger } from "@/lib/logger";
import {
  assignUnlinkedGiftcardClientReference,
  ClientManagementError,
} from "@/lib/db/clientManagement";

const logger = createLogger("api.admin.giftcards.assign");

function parsePositiveInt(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ giftcardId: string }> },
) {
  const { giftcardId } = await params;
  if (!giftcardId.trim()) {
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

  const targetClientId = parsePositiveInt(payload.targetClientId);
  const role = payload.role;
  if (!targetClientId || (role !== "buyer" && role !== "recipient")) {
    return NextResponse.json(
      { ok: false, error: "Attribution invalide" },
      { status: 400 },
    );
  }

  try {
    const result = await assignUnlinkedGiftcardClientReference({
      giftcardId,
      targetClientId,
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

    logger.error({
      event: "admin_giftcards.assign_failed",
      message:
        error instanceof Error ? error.message : "Unknown assignment error",
      context: { giftcardId, targetClientId, role },
    });
    return NextResponse.json(
      { ok: false, error: "Erreur serveur" },
      { status: 500 },
    );
  }
}
