import { pool } from "./pool";
import { createLogger } from "@/lib/logger";

const logger = createLogger("db.livre_recettes");

export type LivreRecettesInsertInput = {
  dateEncaissement: Date;
  identifiantFacture: string;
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
    }
  | {
      inserted: false;
      reason: "duplicate_identifiant_facture" | "duplicate_payment_intent";
      existingId: number;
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
  return Number(value.toFixed(2));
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

export async function getLivreRecettesByPaymentIntentId(
  paymentIntentId: string,
): Promise<{ id: number; identifiantFacture: string } | null> {
  const normalized = normalizeRequiredText(paymentIntentId, "paymentIntentId");
  const result = await pool.query<{ id: number; identifiantFacture: string }>(
    `
    SELECT
      id,
      identifiant_facture AS "identifiantFacture"
    FROM livre_recettes
    WHERE payment_intent_id = $1
    LIMIT 1
    `,
    [normalized],
  );

  return result.rows[0] ?? null;
}

export async function generateNextIdentifiantFacture(
  padLength = 6,
): Promise<string> {
  if (!Number.isInteger(padLength) || padLength < 1 || padLength > 20) {
    throw new Error("padLength invalide pour generateNextIdentifiantFacture");
  }

  const result = await pool.query<{ identifiantFacture: string }>(
    `
    SELECT LPAD(nextval('livre_recettes_identifiant_facture_seq')::text, $1, '0') AS "identifiantFacture"
    `,
    [padLength],
  );

  const identifiant = result.rows[0]?.identifiantFacture;
  if (!identifiant) {
    throw new Error(
      "Generation d'identifiant_facture impossible (sequence non initialisee?)",
    );
  }

  return identifiant;
}

export async function getLivreRecettesByIdentifiantFacture(
  identifiantFacture: string,
): Promise<{ id: number } | null> {
  const normalized = normalizeRequiredText(
    identifiantFacture,
    "identifiantFacture",
  );
  const result = await pool.query<{ id: number }>(
    `
    SELECT id
    FROM livre_recettes
    WHERE identifiant_facture = $1
    LIMIT 1
    `,
    [normalized],
  );

  return result.rows[0] ?? null;
}

export async function insertLivreRecettesEntry(
  input: LivreRecettesInsertInput,
): Promise<LivreRecettesInsertResult> {
  const identifiantFacture = normalizeRequiredText(
    input.identifiantFacture,
    "identifiantFacture",
  );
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

  const alreadyByInvoice =
    await getLivreRecettesByIdentifiantFacture(identifiantFacture);
  if (alreadyByInvoice) {
    logger.audit({
      event: "livre_recettes.duplicate_invoice_skip",
      message: "Insertion ignoree, identifiant de facture deja present",
      paymentIntentId: paymentIntentId ?? undefined,
      context: {
        identifiantFacture,
        existingId: alreadyByInvoice.id,
      },
    });

    return {
      inserted: false,
      reason: "duplicate_identifiant_facture",
      existingId: alreadyByInvoice.id,
    };
  }

  if (paymentIntentId) {
    const alreadyByPaymentIntent =
      await getLivreRecettesByPaymentIntentId(paymentIntentId);
    if (alreadyByPaymentIntent) {
      logger.audit({
        event: "livre_recettes.duplicate_payment_intent_skip",
        message: "Insertion ignoree, payment intent deja present",
        paymentIntentId,
        context: {
          existingId: alreadyByPaymentIntent.id,
        },
      });

      return {
        inserted: false,
        reason: "duplicate_payment_intent",
        existingId: alreadyByPaymentIntent.id,
      };
    }
  }

  try {
    const result = await pool.query<{ id: number }>(
      `
      INSERT INTO livre_recettes (
        date_encaissement,
        identifiant_facture,
        client_nom,
        nature_prestation,
        montant_encaisse,
        moyen_paiement,
        payment_intent_id
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING id
      `,
      [
        input.dateEncaissement,
        identifiantFacture,
        clientNom,
        naturePrestation,
        montantEncaisse,
        moyenPaiement,
        paymentIntentId,
      ],
    );

    const insertedId = result.rows[0]?.id;
    if (!insertedId) {
      throw new Error("Insertion livre_recettes echouee: id manquant");
    }

    logger.audit({
      event: "livre_recettes.entry_inserted",
      message: "Ligne ajoutee dans livre_recettes",
      paymentIntentId: paymentIntentId ?? undefined,
      context: {
        id: insertedId,
        identifiantFacture,
        montantEncaisse,
        moyenPaiement,
      },
    });

    return {
      inserted: true,
      id: insertedId,
    };
  } catch (error: unknown) {
    if (!isUniqueViolationError(error)) {
      throw error;
    }

    if (paymentIntentId) {
      const existingByPaymentIntent =
        await getLivreRecettesByPaymentIntentId(paymentIntentId);
      if (existingByPaymentIntent) {
        logger.audit({
          event: "livre_recettes.concurrent_duplicate_payment_intent",
          message:
            "Conflit concurrent detecte sur payment_intent_id, insertion ignoree",
          paymentIntentId,
          context: {
            identifiantFacture,
            existingId: existingByPaymentIntent.id,
          },
        });

        return {
          inserted: false,
          reason: "duplicate_payment_intent",
          existingId: existingByPaymentIntent.id,
        };
      }
    }

    const existingByInvoice =
      await getLivreRecettesByIdentifiantFacture(identifiantFacture);
    if (existingByInvoice) {
      logger.audit({
        event: "livre_recettes.concurrent_duplicate_invoice",
        message:
          "Conflit concurrent detecte sur identifiant_facture, insertion ignoree",
        paymentIntentId: paymentIntentId ?? undefined,
        context: {
          identifiantFacture,
          existingId: existingByInvoice.id,
        },
      });

      return {
        inserted: false,
        reason: "duplicate_identifiant_facture",
        existingId: existingByInvoice.id,
      };
    }

    throw error;
  }
}
