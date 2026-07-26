import { NextRequest, NextResponse } from "next/server";
import { processOfflineGiftcardAdministration } from "@/lib/administration/processOfflineGiftcardAdministration";
import {
  createGiftcard,
  generateGiftcardId,
  updateGiftCardStatusById,
} from "@/lib/db/cartecadeau";
import { resolveOrCreateClientByName } from "@/lib/db/clients";
import { getGiftcardMassageDurationByPriceId } from "@/lib/db/massageDurations";
import { generatePDF } from "@/lib/pdfUtils";
import { createLogger } from "@/lib/logger";

export const runtime = "nodejs";

const logger = createLogger("api.admin.giftcards.offline_sale");
const PAYMENT_METHODS = new Set(["Carte bancaire", "Espèces", "Chèque"]);

type ClientResolutionStatus =
  | "matched"
  | "created"
  | "ambiguous"
  | "empty"
  | "error";

type OfflineGiftcardClientResolution = {
  status: ClientResolutionStatus;
  clientId: number | null;
  nomComplet: string | null;
  suggestions: { id: number; nomComplet: string }[];
};

class BadRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BadRequestError";
  }
}

function normalizeRequiredText(value: unknown, fieldName: string): string {
  if (typeof value !== "string") {
    throw new BadRequestError(`${fieldName} est obligatoire`);
  }

  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) {
    throw new BadRequestError(`${fieldName} est obligatoire`);
  }

  if (normalized.length > 200) {
    throw new BadRequestError(`${fieldName} dépasse 200 caractères`);
  }

  return normalized;
}

function normalizeOptionalMessage(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value !== "string") {
    throw new BadRequestError("message doit être une chaîne");
  }

  const normalized = value.replace(/\r\n/g, "\n").trim();
  if (normalized.length > 250) {
    throw new BadRequestError("message dépasse 250 caractères");
  }

  return normalized;
}

function normalizeQuantity(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
    throw new BadRequestError("quantity doit être compris entre 1 et 5");
  }
  return parsed;
}

function normalizePaymentMethod(value: unknown): string {
  const normalized = normalizeRequiredText(value, "moyenPaiement");
  if (!PAYMENT_METHODS.has(normalized)) {
    throw new BadRequestError("moyenPaiement invalide");
  }
  return normalized;
}

function parseSaleDate(value: unknown): Date {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BadRequestError("dateVente invalide");
  }

  const parsed = new Date(`${value}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestError("dateVente invalide");
  }

  return parsed;
}

function addSixMonths(value: Date): Date {
  const next = new Date(value.getTime());
  next.setUTCMonth(next.getUTCMonth() + 6);
  return next;
}

function formatDateInput(value: Date): string {
  const year = value.getUTCFullYear();
  const month = String(value.getUTCMonth() + 1).padStart(2, "0");
  const day = String(value.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDateFr(value: Date): string {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
  }).format(value);
}

function formatFullName(firstName: string, lastName: string): string {
  return [firstName, lastName].join(" ").trim();
}

function bytesToBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

function normalizeErrorMessage(error: unknown, maxLength = 500): string {
  const message = error instanceof Error ? error.message : String(error);
  const normalized = message.replace(/\s+/g, " ").trim() || "Erreur inconnue";
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, Math.max(0, maxLength - 3))}...`;
}

async function resolveOfflineGiftcardClient(
  role: "acheteur" | "bénéficiaire",
  rawName: string,
): Promise<OfflineGiftcardClientResolution> {
  try {
    const resolution = await resolveOrCreateClientByName(rawName);

    if (resolution.status === "matched" || resolution.status === "created") {
      return {
        status: resolution.status,
        clientId: resolution.clientId,
        nomComplet: resolution.nomComplet,
        suggestions: resolution.suggestions,
      };
    }

    if (resolution.status === "ambiguous") {
      logger.warn({
        event: "offline_giftcard.client_resolution_ambiguous",
        message: `Résolution client ambiguë pour ${role}`,
        context: {
          role,
          rawName,
          fingerprint: resolution.fingerprint,
          suggestions: resolution.suggestions,
        },
      });

      return {
        status: "ambiguous",
        clientId: null,
        nomComplet: resolution.nomComplet,
        suggestions: resolution.suggestions,
      };
    }

    return {
      status: "empty",
      clientId: null,
      nomComplet: null,
      suggestions: [],
    };
  } catch (error: unknown) {
    logger.warn({
      event: "offline_giftcard.client_resolution_failed",
      message: `Résolution client impossible pour ${role}: ${normalizeErrorMessage(
        error,
      )}`,
      context: {
        role,
        rawName,
      },
    });

    return {
      status: "error",
      clientId: null,
      nomComplet: rawName,
      suggestions: [],
    };
  }
}

function buildClientWarning(
  role: "acheteur" | "bénéficiaire",
  resolution: OfflineGiftcardClientResolution,
): string | null {
  if (resolution.status === "ambiguous") {
    const suggestions = resolution.suggestions
      .map((suggestion) => `${suggestion.nomComplet} (#${suggestion.id})`)
      .join(", ");
    return `Client ${role} non lié automatiquement : plusieurs fiches possibles${
      suggestions ? ` (${suggestions})` : ""
    }.`;
  }

  if (resolution.status === "error") {
    return `Client ${role} non lié automatiquement : erreur de résolution.`;
  }

  return null;
}

export async function POST(req: NextRequest) {
  let giftcardIdForFailure: string | null = null;

  try {
    let payload: Record<string, unknown>;
    try {
      payload = (await req.json()) as Record<string, unknown>;
    } catch {
      throw new BadRequestError("JSON invalide");
    }

    const massagePriceId = normalizeRequiredText(
      payload.massagePriceId,
      "massagePriceId",
    );
    const catalogItem =
      await getGiftcardMassageDurationByPriceId(massagePriceId);
    if (!catalogItem) {
      throw new BadRequestError(
        "Carte cadeau inconnue ou indisponible à la vente",
      );
    }

    const quantity = normalizeQuantity(payload.quantity);
    const buyerFirstName = normalizeRequiredText(
      payload.buyerFirstName,
      "buyerFirstName",
    );
    const buyerName = normalizeRequiredText(payload.buyerName, "buyerName");
    const recipientFirstName = normalizeRequiredText(
      payload.recipientFirstName,
      "recipientFirstName",
    );
    const recipientName = normalizeRequiredText(
      payload.recipientName,
      "recipientName",
    );
    const buyerFullName = formatFullName(buyerFirstName, buyerName);
    const recipientFullName = formatFullName(recipientFirstName, recipientName);
    const message = normalizeOptionalMessage(payload.message);
    const moyenPaiement = normalizePaymentMethod(payload.moyenPaiement);
    const dateCreation = parseSaleDate(payload.dateVente);
    const dateExpiration = addSixMonths(dateCreation);
    const amountEur = catalogItem.unitPrice * quantity;
    const giftCardDisplayLabel =
      quantity > 1 ? `${quantity}x ${catalogItem.title}` : catalogItem.title;

    const recipientResolution = await resolveOfflineGiftcardClient(
      "bénéficiaire",
      recipientFullName,
    );
    const buyerResolution = await resolveOfflineGiftcardClient(
      "acheteur",
      buyerFullName,
    );
    const warnings = [
      buildClientWarning("acheteur", buyerResolution),
      buildClientWarning("bénéficiaire", recipientResolution),
    ].filter((warning): warning is string => warning !== null);

    const giftcardId = await generateGiftcardId(dateCreation);

    await createGiftcard({
      id: giftcardId,
      paymentIntentId: null,
      livreRecettesId: null,
      buyerFirstName,
      buyerName,
      recipientFirstName,
      recipientName,
      buyerClientId: buyerResolution.clientId,
      recipientClientId: recipientResolution.clientId,
      dateCreation,
      dateExpiration,
      title: catalogItem.title,
      quantity,
      email: null,
      message,
      status: "processing",
      isExpired: false,
      amountLeft: amountEur,
    });
    giftcardIdForFailure = giftcardId;

    const giftcardPdfBytes = await generatePDF({
      nomDestinataire: recipientFullName,
      nomAcheteur: buyerFullName,
      soin: giftCardDisplayLabel,
      dateExpiration: formatDateFr(dateExpiration),
      idCarteCadeau: giftcardId,
      message,
    });
    const giftcardPdfFileName = `Carte_cadeau_${giftcardId}.pdf`;

    const administrationResult = await processOfflineGiftcardAdministration({
      giftcardId,
      clientNom: buyerFullName,
      clientId: buyerResolution.clientId,
      clientAddress: null,
      montantEncaisse: amountEur,
      moyenPaiement,
      dateEncaissement: dateCreation,
      serviceLabel: catalogItem.title,
      quantity,
      unitPriceEur: catalogItem.unitPrice,
    });

    await updateGiftCardStatusById(giftcardId, "completed", {
      clearError: true,
    });

    logger.audit({
      event: "offline_giftcard.sale_created",
      message: "Vente boutique carte cadeau créée",
      giftcardId,
      context: {
        numeroFacture: administrationResult.numeroFacture,
        amountEur,
        moyenPaiement,
      },
    });

    return NextResponse.json({
      ok: true,
      sale: {
        giftcardId,
        numeroFacture: administrationResult.numeroFacture,
        numeroFactureFormate: administrationResult.numeroFactureFormate,
        montantTotal: amountEur,
        moyenPaiement,
        dateVente: formatDateInput(dateCreation),
        dateExpiration: formatDateInput(dateExpiration),
        giftTitle: giftCardDisplayLabel,
        buyerClient:
          buyerResolution.clientId !== null
            ? {
                id: buyerResolution.clientId,
                nomComplet: buyerResolution.nomComplet ?? buyerFullName,
                status: buyerResolution.status,
              }
            : null,
        recipientClient:
          recipientResolution.clientId !== null
            ? {
                id: recipientResolution.clientId,
                nomComplet: recipientResolution.nomComplet ?? recipientFullName,
                status: recipientResolution.status,
              }
            : null,
        warnings,
        giftcardPdf: {
          fileName: giftcardPdfFileName,
          base64: bytesToBase64(giftcardPdfBytes),
        },
        invoicePdf: {
          fileName: administrationResult.invoiceFileName,
          base64: bytesToBase64(administrationResult.invoicePdfBytes),
          r2Key: administrationResult.r2Key,
        },
      },
    });
  } catch (error: unknown) {
    const message = normalizeErrorMessage(error);

    if (giftcardIdForFailure) {
      try {
        await updateGiftCardStatusById(giftcardIdForFailure, "failed", {
          errorCode: "OFFLINE_GIFTCARD_ADMIN_PROCESSING",
          errorMessage: message,
          errorAt: new Date(),
          incrementFailureCount: true,
        });
      } catch (statusError: unknown) {
        logger.warn({
          event: "offline_giftcard.status_update_failed",
          message: normalizeErrorMessage(statusError),
          giftcardId: giftcardIdForFailure,
        });
      }
    }

    if (error instanceof BadRequestError) {
      return NextResponse.json({ ok: false, error: message }, { status: 400 });
    }

    logger.error({
      event: "offline_giftcard.sale_failed",
      message,
      giftcardId: giftcardIdForFailure ?? undefined,
    });

    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
