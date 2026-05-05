import { pool } from "./pool";

export type ClientSuggestion = {
  id: number;
  nomComplet: string;
};

export type ClientResolutionResult =
  | {
      status: "matched";
      clientId: number;
      nomComplet: string;
      nomNormalise: string;
      suggestions: ClientSuggestion[];
      fingerprint: string;
    }
  | {
      status: "created";
      clientId: number;
      nomComplet: string;
      nomNormalise: string;
      suggestions: ClientSuggestion[];
      fingerprint: string;
    }
  | {
      status: "ambiguous";
      clientId: null;
      nomComplet: string;
      nomNormalise: string;
      suggestions: ClientSuggestion[];
      fingerprint: string;
    }
  | {
      status: "empty";
      clientId: null;
      nomComplet: null;
      nomNormalise: null;
      suggestions: ClientSuggestion[];
      fingerprint: null;
    };

function normalizeSpaces(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function stripAccents(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function toPositiveInt(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

export function normalizeClientName(value: string): string {
  return normalizeSpaces(value);
}

export function normalizeClientNameForMatch(value: string): string {
  const normalized = normalizeClientName(value);
  if (!normalized) return "";

  return stripAccents(normalized)
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildFingerprint(suggestions: ClientSuggestion[]): string {
  return suggestions
    .map((suggestion) => String(suggestion.id))
    .sort((a, b) => Number(a) - Number(b))
    .join(",");
}

async function findExactClients(
  nomNormalise: string,
): Promise<ClientSuggestion[]> {
  const result = await pool.query<{ id: unknown; nomComplet: string }>(
    `
    SELECT
      id,
      nom_complet AS "nomComplet"
    FROM clients
    WHERE nom_normalise = $1
    ORDER BY id ASC
    LIMIT 20
    `,
    [nomNormalise],
  );

  return result.rows
    .map((row) => {
      const id = toPositiveInt(row.id);
      if (!id) return null;
      return {
        id,
        nomComplet: row.nomComplet,
      };
    })
    .filter((row): row is ClientSuggestion => row !== null);
}

async function findNearestClients(
  nomNormalise: string,
  limit = 5,
): Promise<ClientSuggestion[]> {
  const result = await pool.query<{ id: unknown; nomComplet: string }>(
    `
    SELECT
      id,
      nom_complet AS "nomComplet"
    FROM clients
    ORDER BY nom_normalise <-> $1
    LIMIT $2
    `,
    [nomNormalise, limit],
  );

  return result.rows
    .map((row) => {
      const id = toPositiveInt(row.id);
      if (!id) return null;
      return {
        id,
        nomComplet: row.nomComplet,
      };
    })
    .filter((row): row is ClientSuggestion => row !== null);
}

async function createClient(
  nomComplet: string,
  nomNormalise: string,
): Promise<number> {
  const result = await pool.query<{ id: unknown }>(
    `
    INSERT INTO clients (nom_complet, nom_normalise)
    VALUES ($1, $2)
    RETURNING id
    `,
    [nomComplet, nomNormalise],
  );

  const id = toPositiveInt(result.rows[0]?.id);
  if (!id) {
    throw new Error("Creation client impossible");
  }

  return id;
}

function normalizeOptionalAddress(value?: string | null): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/\r\n/g, "\n").replace(/\s+/g, " ").trim();
  return normalized || null;
}

export async function resolveOrCreateClientByName(
  rawName: string,
): Promise<ClientResolutionResult> {
  const nomComplet = normalizeClientName(rawName);
  if (!nomComplet) {
    return {
      status: "empty",
      clientId: null,
      nomComplet: null,
      nomNormalise: null,
      suggestions: [],
      fingerprint: null,
    };
  }

  const nomNormalise = normalizeClientNameForMatch(nomComplet);
  if (!nomNormalise) {
    return {
      status: "empty",
      clientId: null,
      nomComplet: null,
      nomNormalise: null,
      suggestions: [],
      fingerprint: null,
    };
  }

  const exact = await findExactClients(nomNormalise);
  if (exact.length === 1) {
    return {
      status: "matched",
      clientId: exact[0].id,
      nomComplet,
      nomNormalise,
      suggestions: exact,
      fingerprint: buildFingerprint(exact),
    };
  }

  if (exact.length > 1) {
    return {
      status: "ambiguous",
      clientId: null,
      nomComplet,
      nomNormalise,
      suggestions: exact,
      fingerprint: buildFingerprint(exact),
    };
  }

  const createdClientId = await createClient(nomComplet, nomNormalise);
  return {
    status: "created",
    clientId: createdClientId,
    nomComplet,
    nomNormalise,
    suggestions: [{ id: createdClientId, nomComplet }],
    fingerprint: String(createdClientId),
  };
}

export async function findClientSuggestionsByName(
  rawName: string,
): Promise<ClientSuggestion[]> {
  const normalized = normalizeClientNameForMatch(rawName);
  if (!normalized) return [];
  return findNearestClients(normalized);
}

export async function upsertClientAddressById(
  clientId: number,
  rawAddress: string,
): Promise<void> {
  const safeClientId = toPositiveInt(clientId);
  if (!safeClientId) {
    throw new Error("clientId invalide");
  }

  const normalizedAddress = normalizeOptionalAddress(rawAddress);
  if (!normalizedAddress) {
    return;
  }

  await pool.query(
    `
    UPDATE clients
    SET adresse_postale = $2
    WHERE id = $1
      AND (adresse_postale IS NULL OR adresse_postale <> $2)
    `,
    [safeClientId, normalizedAddress],
  );
}
