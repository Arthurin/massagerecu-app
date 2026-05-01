import { NextRequest, NextResponse } from "next/server";
import { createLogger } from "@/lib/logger";
import { updateAdminClientNotes } from "@/lib/db/adminClients";

const logger = createLogger("api.admin.clients.notes");

function parseClientId(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

function normalizeNotesPayload(
  payload: unknown,
): { ok: true; notesPerso: string | null } | { ok: false; error: string } {
  if (typeof payload !== "object" || payload === null) {
    return {
      ok: false,
      error: "Payload invalide",
    };
  }

  const raw = (payload as { notesPerso?: unknown }).notesPerso;
  if (raw === null || raw === undefined) {
    return {
      ok: true,
      notesPerso: null,
    };
  }

  if (typeof raw !== "string") {
    return {
      ok: false,
      error: "notesPerso doit être une chaîne ou null",
    };
  }

  const normalized = raw.replace(/\r\n/g, "\n").trim();
  if (normalized.length > 8_000) {
    return {
      ok: false,
      error: "notesPerso dépasse 8000 caractères",
    };
  }

  return {
    ok: true,
    notesPerso: normalized ? normalized : null,
  };
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const clientId = parseClientId(id);

  if (!clientId) {
    return NextResponse.json(
      { ok: false, error: "Identifiant client invalide" },
      { status: 400 },
    );
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "JSON invalide" },
      { status: 400 },
    );
  }

  const normalized = normalizeNotesPayload(payload);
  if (!normalized.ok) {
    return NextResponse.json(
      { ok: false, error: normalized.error },
      { status: 400 },
    );
  }

  try {
    const updated = await updateAdminClientNotes(
      clientId,
      normalized.notesPerso,
    );
    if (!updated) {
      return NextResponse.json(
        { ok: false, error: "Client introuvable" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      ok: true,
      client: updated,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Unknown notes update error";

    logger.error({
      event: "admin_clients.notes_update_failed",
      message,
      context: {
        clientId,
      },
    });

    return NextResponse.json(
      { ok: false, error: "Erreur serveur" },
      { status: 500 },
    );
  }
}
