import { pool } from "./pool";
import { createLogger } from "@/lib/logger";

const logger = createLogger("db.livre_recettes");
const INVOICE_PAD_LENGTH = 6;

export type LivreRecettesInsertInput = {
  dateEncaissement: Date;
  clientNom: string;
  naturePrestation: string;
  montantEncaisse: number;
  moyenPaiement: string;
  paymentIntentId?: string | null;
};

export type LivreRecettesInsertResult =
  | {
      inserted: true;
      id: number;
      identifiantFacture: string;
    }
  | {
      inserted: false;
      reason: "duplicate_payment_intent";
      existingId: number;
      identifiantFacture: string;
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

export function formatIdentifiantFactureFromId(
  id: number,
  padLength = INVOICE_PAD_LENGTH,
): string {
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error("id facture invalide");
  }
  if (!Number.isInteger(padLength) || padLength < 1 || padLength > 20) {
    throw new Error("padLength invalide");
  }

  return String(id).padStart(padLength, "0");
}

export async function getLivreRecettesByPaymentIntentId(
  paymentIntentId: string,
): Promise<{ id: number; identifiantFacture: string } | null> {
  const normalized = normalizeRequiredText(paymentIntentId, "paymentIntentId");
  const result = await pool.query<{ id: number; identifiantFacture: string }>(
    `
    SELECT
      id,
      LPAD(id::text, $2, '0') AS "identifiantFacture"
    FROM livre_recettes
    WHERE payment_intent_id = $1
    LIMIT 1
    `,
    [normalized, INVOICE_PAD_LENGTH],
  );

  return result.rows[0] ?? null;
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

  if (paymentIntentId) {
    const existingByPaymentIntent =
      await getLivreRecettesByPaymentIntentId(paymentIntentId);
    if (existingByPaymentIntent) {
      logger.audit({
        event: "livre_recettes.duplicate_payment_intent_skip",
        message: "Insertion ignoree, payment intent deja present",
        paymentIntentId,
        context: {
          existingId: existingByPaymentIntent.id,
          identifiantFacture: existingByPaymentIntent.identifiantFacture,
        },
      });

      return {
        inserted: false,
        reason: "duplicate_payment_intent",
        existingId: existingByPaymentIntent.id,
        identifiantFacture: existingByPaymentIntent.identifiantFacture,
      };
    }
  }

  try {
    const result = await pool.query<{ id: number; identifiantFacture: string }>(
      `
      WITH next_invoice_id AS (
        SELECT nextval(pg_get_serial_sequence('livre_recettes', 'id')) AS invoice_id
      )
      INSERT INTO livre_recettes (
        id,
        date_encaissement,
        identifiant_facture,
        client_nom,
        nature_prestation,
        montant_encaisse,
        moyen_paiement,
        payment_intent_id
      )
      SELECT
        invoice_id,
        $1,
        LPAD(invoice_id::text, $2, '0'),
        $3,
        $4,
        $5,
        $6,
        $7
      FROM next_invoice_id
      RETURNING
        id,
        LPAD(id::text, $2, '0') AS "identifiantFacture"
      `,
      [
        input.dateEncaissement,
        INVOICE_PAD_LENGTH,
        clientNom,
        naturePrestation,
        montantEncaisse,
        moyenPaiement,
        paymentIntentId,
      ],
    );

    const inserted = result.rows[0];
    if (!inserted?.id || !inserted.identifiantFacture) {
      throw new Error("Insertion livre_recettes echouee: valeurs manquantes");
    }

    logger.audit({
      event: "livre_recettes.entry_inserted",
      message: "Ligne ajoutee dans livre_recettes",
      paymentIntentId: paymentIntentId ?? undefined,
      context: {
        id: inserted.id,
        identifiantFacture: inserted.identifiantFacture,
        montantEncaisse,
        moyenPaiement,
      },
    });

    return {
      inserted: true,
      id: inserted.id,
      identifiantFacture: inserted.identifiantFacture,
    };
  } catch (error: unknown) {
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
            identifiantFacture: existingByPaymentIntent.identifiantFacture,
          },
        });

        return {
          inserted: false,
          reason: "duplicate_payment_intent",
          existingId: existingByPaymentIntent.id,
          identifiantFacture: existingByPaymentIntent.identifiantFacture,
        };
      }
    }

    throw error;
  }
}
