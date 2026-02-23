// app/api/webhook/route.ts
import { NextRequest, NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { headers } from "next/headers";
import Stripe from "stripe";
import { generatePDF } from "@/lib/pdfUtils";
import { sendCustomEmail } from "@/lib/email/sendCustomEmail";

import { MASSAGE_CATALOG } from "@/lib/catalog/massageCatalog";
import { extractFromStripeMetadata } from "@/lib/stripe/metaData";
import { StripeCarteCadeauMetadata } from "@/lib/stripe/types";
import { MassageCatalogItem } from "@/lib/catalog/types";

import {
  createGiftcard,
  generateGiftcardId,
  giftcardExistsByPaymentIntent,
  GiftCardInsert,
  updateGiftCardStatusByPaymentIntent,
} from "@/lib/db/cartecadeau";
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

  logger.info({
    event: "giftcard.processing_started",
    message: "Payment succeeded, start giftcard processing",
    paymentIntentId,
    persist: false,
  });

  const alreadyExists = await giftcardExistsByPaymentIntent(paymentIntentId);
  if (alreadyExists) {
    logger.audit({
      event: "giftcard.idempotent_skip",
      message: "Giftcard already created for this PaymentIntent",
      paymentIntentId,
      dedupeKey: `giftcard.idempotent_skip|${paymentIntentId}`,
    });
    return;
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

  const giftId = await generateGiftcardId(new Date());

  const data = getGiftCardFullData(
    giftId,
    safePrice,
    catalogItem,
    metadata,
    charge,
    paymentIntentId,
  );

  const giftcard: GiftCardInsert = {
    id: giftId,
    paymentIntentId,
    buyerName: data.buyerName,
    recipientName: data.recipientName,
    dateCreation: data.dateCreation,
    dateExpiration: data.dateExpiration,
    title: data.giftTitle,
    quantity: data.quantity,
    email: data.buyerEmail,
    message: data.message,
    status: "processing",
    isTaxCollected: false,
    isExpired: false,
  };

  await createGiftcard(giftcard);
  logger.audit({
    event: "giftcard.created",
    message: "Giftcard row inserted",
    paymentIntentId,
    giftcardId: giftId,
  });

  try {
    const pdfFields = {
      nomDestinataire: data.recipientName,
      nomAcheteur: data.buyerName,
      soin: data.giftTitle,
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
    });
  } catch (err: unknown) {
    const errorMessage = normalizeErrorMessage(err);

    logger.error({
      event: "giftcard.processing_failed",
      message: errorMessage,
      paymentIntentId,
      giftcardId: giftId,
      context: {
        step: "pdf_or_email",
      },
      dedupeKey: `giftcard.processing_failed|${paymentIntentId}|${errorMessage}`,
    });

    await updateGiftCardStatusByPaymentIntent(paymentIntentId, "failed", {
      errorCode: "EMAIL_PDF_PROCESSING",
      errorMessage,
      errorAt: new Date(),
      incrementFailureCount: true,
    });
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
  const price = (safePrice / 100).toFixed();
  const dateCreation = new Date();
  const dateExpiration = new Date();
  dateExpiration.setMonth(dateExpiration.getMonth() + 6); // expire dans 6 mois
  const title =
    metadata.quantity !== "1"
      ? `${catalogItem.title} (x${metadata.quantity})`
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

  return {
    giftId: id,
    giftTitle: title,
    recipientName: metadata.recipientName ?? "",
    buyerName,
    buyerEmail: email,
    price,
    priceWithCurrency: `${price}€`,
    quantity: Number(metadata.quantity ?? 1),
    message: metadata.message ?? "",
    dateCreation,
    dateExpiration,
    paymentId,
  };
}
