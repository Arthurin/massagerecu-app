// app/api/webhook/route.ts
import { NextRequest, NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { headers } from "next/headers";
import Stripe from "stripe";
import { generatePDF } from "@/lib/pdfUtils";
import { sendCustomEmail } from "@/lib/email/sendCustomEmail";
import {
  extractAdministrationErrorContext,
  processSuccessfulPaymentAdministration,
} from "@/lib/administration/processSuccessfulPaymentAdministration";
import { sendAdminMail } from "@/lib/email/sendAdminPaymentNotification";

import { extractFromStripeMetadata } from "@/lib/stripe/metaData";
import { StripeCarteCadeauMetadata } from "@/lib/stripe/types";
import {
  getLivreRecettesByPaymentIntentId,
  linkLivreRecettesClientFromGiftcardBuyer,
} from "@/lib/db/livreRecettes";
import {
  getGiftcardMassageDurationByPriceId,
  GiftcardMassageDuration,
} from "@/lib/db/massageDurations";
import {
  resolveOrCreateClientByName,
  upsertClientAddressById,
} from "@/lib/db/clients";

import {
  attachGiftcardBuyerClientId,
  attachGiftcardRecipientClientId,
  createGiftcard,
  generateGiftcardId,
  GiftCardInsert,
  getGiftcardByPaymentIntent,
  updateGiftCardStatusByPaymentIntent,
} from "@/lib/db/cartecadeau";
import { tryAcquirePaymentIntentProcessingLock } from "@/lib/db/paymentIntentProcessingLock";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api.webhook");

// Configure body parser for webhooks
export const config = {
  api: {
    bodyParser: false,
  },
};
export const runtime = "nodejs";

type GiftcardClientResolutionStatus =
  | "matched"
  | "created"
  | "ambiguous"
  | "empty"
  | "error";

type GiftcardPurchaseClientResolutionResult = {
  buyerClientId: number | null;
  recipientClientId: number | null;
  buyerStatus: GiftcardClientResolutionStatus;
  recipientStatus: GiftcardClientResolutionStatus;
};

async function resolveAndAttachGiftcardClient(params: {
  role: "buyer" | "recipient";
  giftcardId: string;
  paymentIntentId: string;
  rawName: string;
  knownAddress: string | null;
}): Promise<{
  status: GiftcardClientResolutionStatus;
  clientId: number | null;
}> {
  try {
    const resolution = await resolveOrCreateClientByName(params.rawName);

    if (resolution.status === "matched" || resolution.status === "created") {
      if (params.role === "buyer") {
        await attachGiftcardBuyerClientId(
          params.giftcardId,
          resolution.clientId,
        );
        if (params.knownAddress) {
          await upsertClientAddressById(
            resolution.clientId,
            params.knownAddress,
          );
        }
      } else {
        await attachGiftcardRecipientClientId(
          params.giftcardId,
          resolution.clientId,
        );
      }

      logger.audit({
        event: "giftcard.client_resolution_linked",
        message: `Client ${params.role} resolu et lie a la giftcard`,
        paymentIntentId: params.paymentIntentId,
        giftcardId: params.giftcardId,
        context: {
          role: params.role,
          status: resolution.status,
          clientId: resolution.clientId,
        },
      });

      return {
        status: resolution.status,
        clientId: resolution.clientId,
      };
    }

    if (resolution.status === "ambiguous") {
      logger.warn({
        event: "giftcard.client_resolution_ambiguous",
        message: `Ambiguite de resolution du client ${params.role}, aucune liaison automatique`,
        paymentIntentId: params.paymentIntentId,
        giftcardId: params.giftcardId,
        context: {
          role: params.role,
          rawName: params.rawName,
          fingerprint: resolution.fingerprint,
          suggestions: resolution.suggestions,
        },
      });

      return {
        status: "ambiguous",
        clientId: null,
      };
    }

    logger.info({
      event: "giftcard.client_resolution_empty",
      message: `Nom ${params.role} vide, resolution client ignoree`,
      paymentIntentId: params.paymentIntentId,
      giftcardId: params.giftcardId,
      context: {
        role: params.role,
      },
      persist: false,
    });

    return {
      status: "empty",
      clientId: null,
    };
  } catch (err: unknown) {
    logger.warn({
      event: "giftcard.client_resolution_non_blocking_error",
      message: `Erreur non bloquante de resolution du client ${params.role}: ${normalizeErrorMessage(
        err,
      )}`,
      paymentIntentId: params.paymentIntentId,
      giftcardId: params.giftcardId,
      context: {
        role: params.role,
      },
    });

    return {
      status: "error",
      clientId: null,
    };
  }
}

async function resolveGiftcardClientsOnPurchase(params: {
  giftcardId: string;
  paymentIntentId: string;
  buyerName: string;
  recipientName: string;
  buyerAddressText: string | null;
}): Promise<GiftcardPurchaseClientResolutionResult> {
  const recipient = await resolveAndAttachGiftcardClient({
    role: "recipient",
    giftcardId: params.giftcardId,
    paymentIntentId: params.paymentIntentId,
    rawName: params.recipientName,
    knownAddress: null,
  });

  const buyer = await resolveAndAttachGiftcardClient({
    role: "buyer",
    giftcardId: params.giftcardId,
    paymentIntentId: params.paymentIntentId,
    rawName: params.buyerName,
    knownAddress: params.buyerAddressText,
  });

  logger.audit({
    event: "giftcard.client_resolution_completed",
    message: "Resolution client achat giftcard terminee (non bloquante)",
    paymentIntentId: params.paymentIntentId,
    giftcardId: params.giftcardId,
    context: {
      buyerStatus: buyer.status,
      buyerClientId: buyer.clientId,
      recipientStatus: recipient.status,
      recipientClientId: recipient.clientId,
    },
  });

  return {
    buyerClientId: buyer.clientId,
    recipientClientId: recipient.clientId,
    buyerStatus: buyer.status,
    recipientStatus: recipient.status,
  };
}

export async function POST(req: NextRequest) {
  const body = await req.text();
  const headersList = await headers(); // await the headers Promise
  const signature = headersList.get("stripe-signature") as string;
  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET || "",
    );
  } catch (err: unknown) {
    const message = normalizeErrorMessage(err);
    logger.warn({
      event: "stripe.signature_verification_failed",
      message,
      context: {
        hasSignature: Boolean(signature),
      },
      dedupeKey: `stripe.signature_verification_failed|${message}`,
    });

    return NextResponse.json(
      { error: `Webhook Error: ${message}` },
      { status: 400 },
    );
  }

  try {
    switch (event.type) {
      case "payment_intent.succeeded": {
        const paymentIntent = event.data.object as Stripe.PaymentIntent;
        logger.audit({
          event: "stripe.payment_intent_succeeded.received",
          message: "Webhook payment_intent.succeeded received",
          paymentIntentId: paymentIntent.id,
        });

        await handlePaymentIntentSucceeded(paymentIntent);
        break;
      }
      case "payment_intent.payment_failed": {
        const paymentIntentError = event.data.object as Stripe.PaymentIntent;
        const error = paymentIntentError.last_payment_error;

        logger.warn({
          event: "stripe.payment_intent_failed",
          message: error?.message ?? "Payment failed",
          paymentIntentId: paymentIntentError.id,
          context: {
            errorType: error?.type,
            errorCode: error?.code,
            param: error?.param,
          },
        });
        break;
      }
      default:
    }

    return NextResponse.json({ received: true });
  } catch (err: unknown) {
    const message = normalizeErrorMessage(err);
    logger.error({
      event: "stripe.webhook_handler_failed",
      message,
      context: {
        eventType: event.type,
      },
      dedupeKey: `stripe.webhook_handler_failed|${event.type}|${message}`,
    });

    return NextResponse.json(
      { error: `Webhook Event Handler Error: ${message}` },
      { status: 500 },
    );
  }
}

async function handlePaymentIntentSucceeded(
  paymentIntent: Stripe.PaymentIntent,
) {
  const paymentIntentId = paymentIntent.id;
  const naturePrestation = "carte cadeau";
  const moyenPaiement = "Carte bancaire";

  logger.info({
    event: "giftcard.processing_started",
    message: "Payment succeeded, start giftcard processing",
    paymentIntentId,
    persist: false,
  });

  const processingLock =
    await tryAcquirePaymentIntentProcessingLock(paymentIntentId);
  if (!processingLock.acquired) {
    logger.audit({
      event: "giftcard.concurrent_processing_skip",
      message:
        "Concurrent webhook ignored: another handler is already processing this PaymentIntent",
      paymentIntentId,
      dedupeKey: `giftcard.concurrent_processing_skip|${paymentIntentId}`,
    });
    return;
  }

  try {
    const existingGiftcard = await getGiftcardByPaymentIntent(paymentIntentId);
    if (existingGiftcard?.status === "completed") {
      logger.audit({
        event: "giftcard.idempotent_skip",
        message: "Giftcard already completed for this PaymentIntent",
        paymentIntentId,
        dedupeKey: `giftcard.idempotent_skip|${paymentIntentId}`,
      });
      return;
    }

    if (existingGiftcard) {
      await updateGiftCardStatusByPaymentIntent(paymentIntentId, "processing", {
        clearError: true,
      });
      logger.info({
        event: "giftcard.reprocessing_started",
        message: "Giftcard already exists and will be reprocessed",
        paymentIntentId,
        giftcardId: existingGiftcard.id,
        persist: false,
      });
    }

    if (!paymentIntent.latest_charge) {
      throw new Error("No charge found on PaymentIntent");
    }

    const charge = await stripe.charges.retrieve(
      paymentIntent.latest_charge as string,
    );
    // on récupère les metadata et on vérifie qu'elles sont valides
    const metadata = extractFromStripeMetadata(paymentIntent.metadata);
    const catalogItem = await getGiftcardMassageDurationByPriceId(
      metadata.massagePriceId,
    );

    if (!catalogItem) {
      throw new Error(
        "Massage inconnu ou indisponible en base, id :" +
          metadata.massagePriceId,
      );
    }

    // expected Amount
    const safePrice = catalogItem.unitPrice * Number(metadata.quantity) * 100;

    if (paymentIntent.amount !== safePrice) {
      logger.error({
        event: "giftcard.amount_mismatch",
        message:
          "Incoherence montant / metadata (possible fraude ou catalogue non synchronise)",
        paymentIntentId,
        context: {
          quantity: Number(metadata.quantity),
          unitPrice: catalogItem.unitPrice,
          safePrice,
          amount: paymentIntent.amount,
        },
        dedupeKey: `giftcard.amount_mismatch|${paymentIntentId}`,
      });

      throw new Error(
        "Incoherence montant / metadata (possible fraude ou catalogue des prix non a jour)",
      );
    }

    const giftId =
      existingGiftcard?.id ?? (await generateGiftcardId(new Date()));

    const data = getGiftCardFullData(
      giftId,
      safePrice,
      catalogItem,
      metadata,
      charge,
      paymentIntentId,
    );

    if (!existingGiftcard) {
      const giftcard: GiftCardInsert = {
        id: giftId,
        paymentIntentId,
        livreRecettesId: null,
        buyerFirstName: data.buyerFirstName,
        buyerName: data.buyerName,
        recipientFirstName: data.recipientFirstName,
        recipientName: data.recipientName,
        dateCreation: data.dateCreation,
        dateExpiration: data.dateExpiration,
        title: data.serviceLabel,
        quantity: data.quantity,
        email: data.buyerEmail,
        message: data.message,
        status: "processing",
        isExpired: false,
        amountLeft: data.amountEur,
      };

      await createGiftcard(giftcard);
      logger.audit({
        event: "giftcard.created",
        message: "Giftcard row inserted",
        paymentIntentId,
        giftcardId: giftId,
      });
    }

    let customerEmailSent = false;
    try {
      const pdfFields = {
        nomDestinataire: data.recipientFullName,
        nomAcheteur: data.buyerFullName,
        soin: data.giftCardDisplayLabel,
        dateExpiration: data.dateExpiration.toLocaleDateString("fr-FR"),
        idCarteCadeau: data.giftId,
        message: data.message,
      };

      const pdfBytes = await generatePDF(pdfFields);

      await sendCustomEmail(data.buyerEmail, {
        amount: data.priceWithCurrency,
        giftId: data.giftId,
        pdfBytes,
        recipientName: data.recipientFullName,
      });
      customerEmailSent = true;
      let purchaseClientResolution: GiftcardPurchaseClientResolutionResult = {
        buyerClientId: null,
        recipientClientId: null,
        buyerStatus: "error",
        recipientStatus: "error",
      };
      try {
        purchaseClientResolution = await resolveGiftcardClientsOnPurchase({
          giftcardId: giftId,
          paymentIntentId,
          buyerName: data.buyerFullName,
          recipientName: data.recipientFullName,
          buyerAddressText: data.buyerAddressText,
        });
      } catch (err: unknown) {
        logger.warn({
          event: "giftcard.client_resolution_non_blocking_unexpected_error",
          message: `Erreur non bloquante inattendue lors de la resolution client giftcard: ${normalizeErrorMessage(
            err,
          )}`,
          paymentIntentId,
          giftcardId: giftId,
        });
      }

      const administrationResult = await processSuccessfulPaymentAdministration(
        {
          paymentIntentId,
          clientNom: data.buyerFullName,
          clientAddress: data.buyerAddress,
          naturePrestation,
          montantEncaisse: data.amountEur,
          moyenPaiement,
          dateEncaissement: data.dateCreation,
          serviceLabel: data.serviceLabel,
          quantity: data.quantity,
          unitPriceEur: data.unitPriceEur,
          customerEmailSent,
        },
      );

      if (purchaseClientResolution.buyerClientId !== null) {
        try {
          const linkResult = await linkLivreRecettesClientFromGiftcardBuyer({
            livreRecettesId: administrationResult.livreRecettesId,
            clientId: purchaseClientResolution.buyerClientId,
          });

          if (linkResult.status === "conflict_existing") {
            logger.warn({
              event: "giftcard.livre_recettes_client_link_conflict",
              message:
                "Conflit non bloquant de liaison client acheteur vers livre_recettes",
              paymentIntentId,
              giftcardId: giftId,
              context: {
                livreRecettesId: linkResult.livreRecettesId,
                buyerClientId: linkResult.clientId,
                existingClientId: linkResult.existingClientId,
              },
            });
          } else if (linkResult.status === "missing_livre_recettes") {
            logger.warn({
              event: "giftcard.livre_recettes_client_link_missing",
              message:
                "Liaison non bloquante client acheteur ignoree: livre_recettes introuvable",
              paymentIntentId,
              giftcardId: giftId,
              context: {
                livreRecettesId: linkResult.livreRecettesId,
                buyerClientId: linkResult.clientId,
              },
            });
          } else {
            logger.audit({
              event: "giftcard.livre_recettes_client_linked",
              message:
                "Liaison non bloquante client acheteur -> livre_recettes terminee",
              paymentIntentId,
              giftcardId: giftId,
              context: {
                linkStatus: linkResult.status,
                livreRecettesId: linkResult.livreRecettesId,
                buyerClientId: linkResult.clientId,
              },
            });
          }
        } catch (err: unknown) {
          logger.warn({
            event: "giftcard.livre_recettes_client_link_non_blocking_error",
            message: `Erreur non bloquante de liaison client acheteur vers livre_recettes: ${normalizeErrorMessage(
              err,
            )}`,
            paymentIntentId,
            giftcardId: giftId,
          });
        }
      }

      await sendAdminMail({
        status: "success",
        paymentIntentId,
        numeroFacture: administrationResult.numeroFacture,
        clientNom: data.buyerFullName,
        clientEmail: data.buyerEmail,
        montantEncaisse: data.amountEur,
        moyenPaiement,
        giftId,
        giftExpiration: data.dateExpiration,
        benefiaire: data.recipientFullName,
        dateEncaissement: data.dateCreation,
        giftTitle: data.giftCardDisplayLabel,
        r2Key: administrationResult.r2Key,
        invoiceAttachment: {
          pdfBytes: administrationResult.invoicePdfBytes,
          fileName: administrationResult.invoiceFileName,
        },
        processingSteps: administrationResult.processingSteps,
        successMessage:
          "Traitement administratif terminé: facture générée, uploadée sur cloudflare et livre_recettes mis à jour.",
      });

      // gestion de l'idempotence : on marque le PaymentIntent comme traité si tout s'est bien passé
      await stripe.paymentIntents.update(paymentIntent.id, {
        metadata: {
          ...paymentIntent.metadata,
          processed: "true",
        },
      });

      //traitement terminé, on met à jour en base
      await updateGiftCardStatusByPaymentIntent(paymentIntentId, "completed", {
        clearError: true,
      });

      logger.audit({
        event: "giftcard.processing_completed",
        message: "Giftcard processing completed",
        paymentIntentId,
        giftcardId: giftId,
        context: {
          numeroFacture: administrationResult.numeroFacture,
        },
      });
    } catch (err: unknown) {
      const errorMessage = normalizeErrorMessage(err);
      const administrationContext = extractAdministrationErrorContext(err);

      const processingSteps = administrationContext?.processingSteps ?? {
        invoicePdfGenerated: false,
        invoiceUploadedToR2: false,
        livreRecettesInserted: false,
        giftcardLinkedToInvoice: false,
        customerEmailSent,
      };

      let numeroFactureForAdmin = administrationContext?.numeroFacture ?? null;
      if (numeroFactureForAdmin === null) {
        const existingLivreRecettes =
          await getLivreRecettesByPaymentIntentId(paymentIntentId);
        numeroFactureForAdmin = existingLivreRecettes?.numeroFacture ?? null;
      }
      const errorStep =
        administrationContext?.errorStep ?? "giftcard_pdf_or_email";

      try {
        await sendAdminMail({
          status: "error",
          paymentIntentId,
          numeroFacture: numeroFactureForAdmin,
          clientNom: data.buyerFullName,
          clientEmail: data.buyerEmail,
          montantEncaisse: data.amountEur,
          moyenPaiement,
          giftId,
          giftExpiration: data.dateExpiration,
          benefiaire: data.recipientFullName,
          dateEncaissement: data.dateCreation,
          giftTitle: data.giftCardDisplayLabel,
          r2Key: administrationContext?.r2Key ?? null,
          processingSteps,
          errorStep,
          errorMessage,
        });
      } catch (notificationErr: unknown) {
        logger.error({
          event: "giftcard.admin_notification_failed",
          message: normalizeErrorMessage(notificationErr),
          paymentIntentId,
          giftcardId: giftId,
          context: {
            originalError: errorMessage,
          },
        });
      }

      logger.error({
        event: "giftcard.processing_failed",
        message: errorMessage,
        paymentIntentId,
        giftcardId: giftId,
        context: {
          step: errorStep,
        },
        dedupeKey: `giftcard.processing_failed|${paymentIntentId}|${errorMessage}`,
      });

      await updateGiftCardStatusByPaymentIntent(paymentIntentId, "failed", {
        errorCode: "PAYMENT_ADMIN_PROCESSING",
        errorMessage,
        errorAt: new Date(),
        incrementFailureCount: true,
      });
    }
  } finally {
    await processingLock.release();
  }
}

function normalizeErrorMessage(err: unknown, maxLength = 500) {
  let message =
    err instanceof Error ? err.message : typeof err === "string" ? err : "";

  if (!message) {
    message = "Unknown error";
  }

  // Normalize whitespace and truncate to avoid storing stack traces or PII
  message = message.replace(/\s+/g, " ").trim();
  if (message.length > maxLength) {
    message = message.slice(0, Math.max(0, maxLength - 3)) + "...";
  }

  return message;
}

function getGiftCardFullData(
  id: string,
  safePrice: number,
  catalogItem: GiftcardMassageDuration,
  metadata: StripeCarteCadeauMetadata,
  charge: Stripe.Charge,
  paymentId: string,
) {
  const amountEur = Number((safePrice / 100).toFixed(0));
  const price = amountEur.toFixed(0);
  const dateCreation = new Date();
  const dateExpiration = new Date();
  dateExpiration.setMonth(dateExpiration.getMonth() + 6); // expire dans 6 mois
  const serviceLabel = catalogItem.title;
  const giftCardDisplayLabel =
    metadata.quantity !== "1"
      ? `${metadata.quantity}x ${catalogItem.title}`
      : catalogItem.title;

  const email = charge.billing_details.email;
  if (email === null) {
    throw new Error(
      "Le mail de l'acheteur n'a pas pu etre recupere pour ce paiement (charge.billing_details.email est null)",
    );
  }

  const buyerFullNameFromStripe = charge.billing_details.name;
  if (buyerFullNameFromStripe === null) {
    throw new Error(
      "Le nom de l'acheteur pour ce paiement n'a pas pu etre recupere (charge.billing_details.name est null)",
    );
  }

  const buyerAddress = getInvoiceAddressFromCharge(charge);
  const buyerAddressText = formatClientAddressText(buyerAddress);
  const buyer = splitFullName(buyerFullNameFromStripe);
  const recipientFirstName = metadata.recipientFirstName ?? "";
  const recipientName = metadata.recipientName ?? "";
  const recipientFullName = formatFullName(recipientFirstName, recipientName);

  return {
    giftId: id,
    serviceLabel,
    giftCardDisplayLabel,
    recipientFirstName,
    recipientName,
    recipientFullName,
    buyerFirstName: buyer.firstName,
    buyerName: buyer.lastName,
    buyerFullName: formatFullName(buyer.firstName, buyer.lastName),
    buyerEmail: email,
    buyerAddress,
    buyerAddressText,
    price,
    priceWithCurrency: `${price}€`,
    amountEur,
    unitPriceEur: catalogItem.unitPrice,
    quantity: Number(metadata.quantity ?? 1),
    message: metadata.message ?? "",
    dateCreation,
    dateExpiration,
    paymentId,
  };
}

function formatFullName(firstName: string, lastName: string): string {
  return [firstName, lastName].filter(Boolean).join(" ").trim();
}

function splitFullName(fullName: string): {
  firstName: string;
  lastName: string;
} {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);

  if (parts.length < 2) {
    return { firstName: "", lastName: parts[0] ?? "" };
  }

  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(" "),
  };
}

function formatClientAddressText(
  address: ReturnType<typeof getInvoiceAddressFromCharge>,
) {
  if (!address) return null;
  const lines = [
    address.line1,
    address.line2 ?? "",
    `${address.postalCode} ${address.city}`.trim(),
    address.country ?? "",
  ]
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) return null;
  return lines.join(", ");
}

function getInvoiceAddressFromCharge(charge: Stripe.Charge) {
  const address = charge.billing_details.address;
  if (!address) return null;

  const line1 = address.line1?.trim();
  const postalCode = address.postal_code?.trim();
  const city = address.city?.trim();

  if (!line1 || !postalCode || !city) {
    return null;
  }

  const normalizedAddress = {
    line1,
    line2: address.line2?.trim() || undefined,
    postalCode,
    city,
    country: address.country?.trim() || "France",
  };

  return normalizedAddress;
}
