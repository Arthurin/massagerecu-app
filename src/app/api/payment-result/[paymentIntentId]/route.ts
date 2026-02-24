import { NextRequest, NextResponse } from "next/server";
import { getGiftcardByPaymentIntent } from "@/lib/db/cartecadeau";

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
