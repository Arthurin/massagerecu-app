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

import { MASSAGE_CATALOG } from "@/lib/catalog/massageCatalog";
import { extractFromStripeMetadata } from "@/lib/stripe/metaData";
import { StripeCarteCadeauMetadata } from "@/lib/stripe/types";
import { MassageCatalogItem } from "@/lib/catalog/types";
import { getLivreRecettesByPaymentIntentId } from "@/lib/db/livreRecettes";

import {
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
    const catalogItem = MASSAGE_CATALOG[metadata.massagePriceId];

    if (!catalogItem) {
      throw new Error(
        "Massage inconnu dans le catalogue, id :" + metadata.massagePriceId,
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
        buyerName: data.buyerName,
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
        nomDestinataire: data.recipientName,
        nomAcheteur: data.buyerName,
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
        recipientName: data.recipientName,
      });
      customerEmailSent = true;

      const administrationResult = await processSuccessfulPaymentAdministration(
        {
          paymentIntentId,
          clientNom: data.buyerName,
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

      await sendAdminMail({
        status: "success",
        paymentIntentId,
        numeroFacture: administrationResult.numeroFacture,
        clientNom: data.buyerName,
        clientEmail: data.buyerEmail,
        montantEncaisse: data.amountEur,
        moyenPaiement,
        giftId,
        giftExpiration: data.dateExpiration,
        benefiaire: data.recipientName,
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
          clientNom: data.buyerName,
          clientEmail: data.buyerEmail,
          montantEncaisse: data.amountEur,
          moyenPaiement,
          giftId,
          giftExpiration: data.dateExpiration,
          benefiaire: data.recipientName,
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
  catalogItem: MassageCatalogItem,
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

  const buyerName = charge.billing_details.name;
  if (buyerName === null) {
    throw new Error(
      "Le nom de l'acheteur pour ce paiement n'a pas pu etre recupere (charge.billing_details.name est null)",
    );
  }

  const buyerAddress = getInvoiceAddressFromCharge(charge);

  return {
    giftId: id,
    serviceLabel,
    giftCardDisplayLabel,
    recipientName: metadata.recipientName ?? "",
    buyerName,
    buyerEmail: email,
    buyerAddress,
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
