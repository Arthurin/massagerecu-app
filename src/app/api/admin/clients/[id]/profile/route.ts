import { NextRequest, NextResponse } from "next/server";
import { createLogger } from "@/lib/logger";
import { getAdminClientProfileById } from "@/lib/db/adminClients";

const logger = createLogger("api.admin.clients.profile");

function parseClientId(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

export async function GET(
  _req: NextRequest,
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

  try {
    const profile = await getAdminClientProfileById(clientId);
    if (!profile) {
      return NextResponse.json(
        { ok: false, error: "Client introuvable" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      ok: true,
      profile,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Unknown profile error";

    logger.error({
      event: "admin_clients.profile_failed",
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
