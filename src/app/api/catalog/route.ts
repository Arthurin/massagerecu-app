import { NextResponse } from "next/server";
import { listGiftcardMassageDurations } from "@/lib/db/massageDurations";

export async function GET() {
  try {
    const items = await listGiftcardMassageDurations();
    return NextResponse.json({
      items,
    });
  } catch (error) {
    const safeMessage =
      error instanceof Error ? error.message : "Erreur inconnue";
    console.error("Erreur API catalog :", safeMessage);
    return NextResponse.json(
      { error: "Impossible de charger le catalogue" },
      { status: 500 },
    );
  }
}
