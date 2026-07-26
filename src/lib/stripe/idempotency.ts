import crypto from "crypto";

/**
 * Génère une idempotency key Stripe stable
 * pour une intention de paiement donnée
 */
export function createCheckoutIdempotencyKey(input: {
  recipientFirstName: string;
  recipientName: string;
  massagePriceId: string;
  quantity: number;
}): string {
  const raw = [
    input.recipientFirstName.toLowerCase(),
    input.recipientName.toLowerCase(),
    input.massagePriceId,
    input.quantity,
  ].join("|");

  return crypto.createHash("sha256").update(raw).digest("hex");
}
