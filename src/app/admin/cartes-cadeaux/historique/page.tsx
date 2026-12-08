export const dynamic = "force-dynamic";

import { listAdminGiftcardHistory } from "@/lib/db/adminGiftcards";
import { createLogger } from "@/lib/logger";
import GiftcardHistoryPageClient from "./GiftcardHistoryPageClient";

const logger = createLogger("admin.cartes_cadeaux.historique");

async function loadGiftcardHistory() {
  try {
    const giftcards = await listAdminGiftcardHistory();
    return { giftcards, loadError: undefined };
  } catch (error: unknown) {
    console.error("❌ GIFT CARD HISTORY ERROR:", error);
    const message =
      error instanceof Error ? error.message : "Unknown giftcard history error";
    logger.error({
      event: "giftcard_history.load_failed",
      message,
    });

    console.error("❌ GIFT CARD HISTORY MESSAGE:", message);

    return {
      giftcards: [],
      loadError: "Impossible de charger l'historique des cartes cadeau.",
    };
  }
}

export default async function GiftcardHistoryPage() {
  const { giftcards, loadError } = await loadGiftcardHistory();

  return (
    <GiftcardHistoryPageClient giftcards={giftcards} loadError={loadError} />
  );
}
