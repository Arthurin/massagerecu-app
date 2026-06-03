import { pool } from "./pool";
import { createLogger } from "@/lib/logger";

const logger = createLogger("db.livre_recettes");
const NUMERO_FACTURE_PAD_LENGTH = 6;

export type LivreRecettesInsertInput = {
  dateEncaissement: Date;
  clientNom: string;
  clientId?: number | null;
  naturePrestation: string;
  montantEncaisse: number;
  moyenPaiement: string;
  paymentIntentId?: string | null;
};

export type LivreRecettesInsertResult =
  | {
      inserted: true;
      id: number;
      numeroFacture: number;
    }
  | {
      inserted: false;
      reason: "duplicate_payment_intent";
      existingId: number;
      numeroFacture: number;
    };

export type LivreRecettesExportRow = {
  numeroFacture: number;
  dateEncaissement: string;
  clientNom: string;
  naturePrestation: string;
  montantEncaisse: string;
  moyenPaiement: string;
};

function normalizeRequiredText(value: string, fieldName: string): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) {
    throw new Error(`${fieldName} est obligatoire`);
  }
  return normalized;
}

function normalizeOptionalText(value?: string | null): string | null {
  if (!value) return null;
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized || null;
}

function normalizeAmount(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("montantEncaisse doit etre un nombre strictement positif");
  }
  return Number(value.toFixed(0));
}

function normalizeClientId(value?: number | null): number | null {
  if (value === undefined || value === null) return null;
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error("clientId invalide");
  }
  return value;
}

function toPositiveInt(value: unknown, fieldName: string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${fieldName} invalide`);
  }
  return parsed;
}

function isUniqueViolationError(
  error: unknown,
): error is { code: string; constraint?: string } {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

export function formatNumeroFacture(
  numeroFacture: number,
  padLength = NUMERO_FACTURE_PAD_LENGTH,
): string {
  if (!Number.isInteger(numeroFacture) || numeroFacture <= 0) {
    throw new Error("numeroFacture invalide");
  }
  if (!Number.isInteger(padLength) || padLength < 1 || padLength > 20) {
    throw new Error("padLength invalide");
  }

  return String(numeroFacture).padStart(padLength, "0");
}

export async function getLivreRecettesByPaymentIntentId(
  paymentIntentId: string,
): Promise<{ id: number; numeroFacture: number } | null> {
  const normalized = normalizeRequiredText(paymentIntentId, "paymentIntentId");
  const result = await pool.query<{ id: unknown; numeroFacture: unknown }>(
    `
    SELECT
      id,
      numero_facture AS "numeroFacture"
    FROM livre_recettes
    WHERE payment_intent_id = $1
    LIMIT 1
    `,
    [normalized],
  );

  const row = result.rows[0];
  if (!row) return null;

  return {
    id: toPositiveInt(row.id, "id"),
    numeroFacture: toPositiveInt(row.numeroFacture, "numeroFacture"),
  };
}

export async function listLivreRecettesForYearExport(
  year: number,
): Promise<LivreRecettesExportRow[]> {
  if (!Number.isInteger(year) || year < 1) {
    throw new Error("year invalide");
  }

  const startDate = `${year}-01-01`;
  const endDate = `${year + 1}-01-01`;
  const result = await pool.query<LivreRecettesExportRow>(
    `
    SELECT
      numero_facture AS "numeroFacture",
      date_encaissement::text AS "dateEncaissement",
      client_nom AS "clientNom",
      nature_prestation AS "naturePrestation",
      montant_encaisse::text AS "montantEncaisse",
      moyen_paiement AS "moyenPaiement"
    FROM livre_recettes
    WHERE date_encaissement >= $1
      AND date_encaissement < $2
    ORDER BY date_encaissement ASC, numero_facture ASC
    `,
    [startDate, endDate],
  );

  return result.rows;
}

export async function insertLivreRecettesEntry(
  input: LivreRecettesInsertInput,
): Promise<LivreRecettesInsertResult> {
  const clientNom = normalizeRequiredText(input.clientNom, "clientNom");
  const naturePrestation = normalizeRequiredText(
    input.naturePrestation,
    "naturePrestation",
  );
  const moyenPaiement = normalizeRequiredText(
    input.moyenPaiement,
    "moyenPaiement",
  );
  const paymentIntentId = normalizeOptionalText(input.paymentIntentId);
  const montantEncaisse = normalizeAmount(input.montantEncaisse);
  const clientId = normalizeClientId(input.clientId);

  const client = await pool.connect();
  let transactionOpen = false;

  try {
    await client.query("BEGIN");
    transactionOpen = true;

    if (paymentIntentId) {
      const existing = await client.query<{
        id: unknown;
        numeroFacture: unknown;
      }>(
        `
        SELECT
          id,
          numero_facture AS "numeroFacture"
        FROM livre_recettes
        WHERE payment_intent_id = $1
        LIMIT 1
        `,
        [paymentIntentId],
      );

      const existingRow = existing.rows[0];
      if (existingRow) {
        const existingId = toPositiveInt(existingRow.id, "existingId");
        const existingNumeroFacture = toPositiveInt(
          existingRow.numeroFacture,
          "existingNumeroFacture",
        );

        await client.query("ROLLBACK");
        transactionOpen = false;

        logger.audit({
          event: "livre_recettes.duplicate_payment_intent_skip",
          message: "Insertion ignoree, payment intent deja present",
          paymentIntentId,
          context: {
            existingId,
            numeroFacture: existingNumeroFacture,
          },
        });

        return {
          inserted: false,
          reason: "duplicate_payment_intent",
          existingId,
          numeroFacture: existingNumeroFacture,
        };
      }
    }

    const result = await client.query<{ id: unknown; numeroFacture: unknown }>(
      `
      WITH next AS (
        UPDATE facture_counter
        SET value = value + 1
        WHERE id = 1
        RETURNING value
      )
      INSERT INTO livre_recettes (
        numero_facture,
        date_encaissement,
        client_nom,
        client_id,
        nature_prestation,
        montant_encaisse,
        moyen_paiement,
        payment_intent_id
      )
      SELECT
        value,
        $1, $2, $3, $4, $5, $6, $7
      FROM next
      RETURNING
        id,
        numero_facture AS "numeroFacture"
      `,
      [
        input.dateEncaissement,
        clientNom,
        clientId,
        naturePrestation,
        montantEncaisse,
        moyenPaiement,
        paymentIntentId,
      ],
    );

    const inserted = result.rows[0];
    if (!inserted) {
      throw new Error(
        "Insertion livre_recettes impossible: facture_counter non initialise (id=1 manquant)",
      );
    }
    const insertedId = toPositiveInt(inserted.id, "insertedId");
    const insertedNumeroFacture = toPositiveInt(
      inserted.numeroFacture,
      "insertedNumeroFacture",
    );

    await client.query("COMMIT");
    transactionOpen = false;

    logger.audit({
      event: "livre_recettes.entry_inserted",
      message: "Ligne ajoutee dans livre_recettes",
      paymentIntentId: paymentIntentId ?? undefined,
      context: {
        id: insertedId,
        numeroFacture: insertedNumeroFacture,
        montantEncaisse,
        moyenPaiement,
        hasClientId: Boolean(clientId),
      },
    });

    return {
      inserted: true,
      id: insertedId,
      numeroFacture: insertedNumeroFacture,
    };
  } catch (error: unknown) {
    if (transactionOpen) {
      await client.query("ROLLBACK");
      transactionOpen = false;
    }

    if (paymentIntentId && isUniqueViolationError(error)) {
      const existingByPaymentIntent =
        await getLivreRecettesByPaymentIntentId(paymentIntentId);
      if (existingByPaymentIntent) {
        logger.audit({
          event: "livre_recettes.concurrent_duplicate_payment_intent",
          message:
            "Conflit concurrent detecte sur payment_intent_id, insertion ignoree",
          paymentIntentId,
          context: {
            existingId: existingByPaymentIntent.id,
            numeroFacture: existingByPaymentIntent.numeroFacture,
          },
        });

        return {
          inserted: false,
          reason: "duplicate_payment_intent",
          existingId: existingByPaymentIntent.id,
          numeroFacture: existingByPaymentIntent.numeroFacture,
        };
      }
    }

    throw error;
  } finally {
    client.release();
  }
}

export async function attachClientIdToLivreRecettesEntry(
  livreRecettesId: number,
  clientId: number,
): Promise<void> {
  if (!Number.isInteger(livreRecettesId) || livreRecettesId <= 0) {
    throw new Error("livreRecettesId invalide");
  }
  if (!Number.isInteger(clientId) || clientId <= 0) {
    throw new Error("clientId invalide");
  }

  await pool.query(
    `
    UPDATE livre_recettes
    SET client_id = COALESCE(client_id, $1)
    WHERE id = $2
    `,
    [clientId, livreRecettesId],
  );
}

export type LinkLivreRecettesClientFromGiftcardBuyerResult =
  | {
      status: "linked";
      livreRecettesId: number;
      clientId: number;
    }
  | {
      status: "already_same";
      livreRecettesId: number;
      clientId: number;
    }
  | {
      status: "conflict_existing";
      livreRecettesId: number;
      clientId: number;
      existingClientId: number;
    }
  | {
      status: "missing_livre_recettes";
      livreRecettesId: number;
      clientId: number;
    };

export async function linkLivreRecettesClientFromGiftcardBuyer(params: {
  livreRecettesId: number;
  clientId: number;
}): Promise<LinkLivreRecettesClientFromGiftcardBuyerResult> {
  const livreRecettesId = toPositiveInt(
    params.livreRecettesId,
    "livreRecettesId",
  );
  const clientId = toPositiveInt(params.clientId, "clientId");

  const row = await pool.query<{ clientId: unknown }>(
    `
    SELECT client_id AS "clientId"
    FROM livre_recettes
    WHERE id = $1
    LIMIT 1
    `,
    [livreRecettesId],
  );

  if (!row.rows[0]) {
    return {
      status: "missing_livre_recettes",
      livreRecettesId,
      clientId,
    };
  }

  const existingRaw = row.rows[0].clientId;
  if (existingRaw === null || existingRaw === undefined) {
    const update = await pool.query(
      `
      UPDATE livre_recettes
      SET client_id = $1
      WHERE id = $2
        AND client_id IS NULL
      `,
      [clientId, livreRecettesId],
    );

    if ((update.rowCount ?? 0) > 0) {
      return {
        status: "linked",
        livreRecettesId,
        clientId,
      };
    }

    const recheck = await pool.query<{ clientId: unknown }>(
      `
      SELECT client_id AS "clientId"
      FROM livre_recettes
      WHERE id = $1
      LIMIT 1
      `,
      [livreRecettesId],
    );

    const recheckedRaw = recheck.rows[0]?.clientId;
    if (recheckedRaw === null || recheckedRaw === undefined) {
      return {
        status: "missing_livre_recettes",
        livreRecettesId,
        clientId,
      };
    }

    const recheckedClientId = toPositiveInt(recheckedRaw, "recheckedClientId");
    if (recheckedClientId === clientId) {
      return {
        status: "already_same",
        livreRecettesId,
        clientId,
      };
    }

    return {
      status: "conflict_existing",
      livreRecettesId,
      clientId,
      existingClientId: recheckedClientId,
    };
  }

  const existingClientId = toPositiveInt(existingRaw, "existingClientId");
  if (existingClientId === clientId) {
    return {
      status: "already_same",
      livreRecettesId,
      clientId,
    };
  }

  return {
    status: "conflict_existing",
    livreRecettesId,
    clientId,
    existingClientId,
  };
}
