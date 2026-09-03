import { NextRequest, NextResponse } from "next/server";
import { createLogger } from "@/lib/logger";
import { createAdminClient } from "@/lib/db/adminClients";

const logger = createLogger("api.admin.clients.create");

function normalizeNamePart(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized || null;
}

export async function POST(req: NextRequest) {
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "JSON invalide" },
      { status: 400 },
    );
  }

  if (typeof payload !== "object" || payload === null) {
    return NextResponse.json(
      { ok: false, error: "Payload invalide" },
      { status: 400 },
    );
  }

  const { firstName, lastName } = payload as {
    firstName?: unknown;
    lastName?: unknown;
  };
  const normalizedFirstName = normalizeNamePart(firstName);
  const normalizedLastName = normalizeNamePart(lastName);

  if (!normalizedFirstName || !normalizedLastName) {
    return NextResponse.json(
      { ok: false, error: "Le prénom et le nom sont obligatoires" },
      { status: 400 },
    );
  }

  try {
    const client = await createAdminClient(
      `${normalizedFirstName} ${normalizedLastName}`,
    );
    return NextResponse.json({ ok: true, client }, { status: 201 });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Unknown client creation error";

    logger.error({
      event: "admin_clients.create_failed",
      message,
    });

    return NextResponse.json(
      { ok: false, error: "Erreur serveur" },
      { status: 500 },
    );
  }
}
