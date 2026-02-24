import { NextRequest, NextResponse } from "next/server";
import { getGiftcardByPaymentIntent } from "@/lib/db/cartecadeau";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api.payment-result");

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ paymentIntentId: string }> },
) {
  const { paymentIntentId } = await params;

  if (!paymentIntentId) {
    return NextResponse.json(
      { error: "paymentIntentId manquant" },
      { status: 400 },
    );
  }

  const result = await getGiftcardByPaymentIntent(paymentIntentId);

  console.log(
    "[API payment-result] requested id, result:",
    paymentIntentId,
    result,
  );

  if (!result) {
    logger.warn({
      event: "payment_result.not_found",
      message:
        "Aucun paiement n'est enregistre en base pour l'id demande. Le webhook Stripe n'a peut-etre pas pu joindre le serveur.",
      paymentIntentId,
      context: {
        hint: "Verify webhook endpoint (/api/webhook), signature secret, and Stripe event deliveries",
      },
    });

    return NextResponse.json(
      { status: "pending", email: null },
      { status: 202 },
    );
  }
  return NextResponse.json({
    status: result.status,
    email: result.email ?? null,
  });
}
