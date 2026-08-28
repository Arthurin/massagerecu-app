import { NextRequest, NextResponse } from "next/server";
import { createLogger } from "@/lib/logger";
import { ClientManagementError, mergeClients } from "@/lib/db/clientManagement";

const logger = createLogger("api.admin.clients.merge");

function parsePositiveInt(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const sourceClientId = parsePositiveInt(id);
  if (!sourceClientId) {
    return NextResponse.json(
      { ok: false, error: "Identifiant client invalide" },
      { status: 400 },
    );
  }

  let payload: { targetClientId?: unknown; note?: unknown };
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
  if (payload.note !== undefined && typeof payload.note !== "string") {
    return NextResponse.json(
      { ok: false, error: "La note doit être une chaîne" },
      { status: 400 },
    );
  }
  if (typeof payload.note === "string" && payload.note.length > 2_000) {
    return NextResponse.json(
      { ok: false, error: "La note dépasse 2000 caractères" },
      { status: 400 },
    );
  }

  try {
    const result = await mergeClients({
      sourceClientId,
      targetClientId,
      note: typeof payload.note === "string" ? payload.note : null,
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
      error instanceof Error ? error.message : "Unknown merge error";
    logger.error({
      event: "admin_clients.merge_failed",
      message,
      context: { sourceClientId, targetClientId },
    });
    return NextResponse.json(
      { ok: false, error: "Erreur serveur" },
      { status: 500 },
    );
  }
}
