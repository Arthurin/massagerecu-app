export const dynamic = "force-dynamic";

import { listAdminGiftcardHistory } from "@/lib/db/adminGiftcards";
import { createLogger } from "@/lib/logger";
import GiftcardHistoryPageClient from "./GiftcardHistoryPageClient";

const logger = createLogger("admin.cartes_cadeaux.historique");

export default async function GiftcardHistoryPage() {
  try {
    const giftcards = await listAdminGiftcardHistory();
    return <GiftcardHistoryPageClient giftcards={giftcards} />;
  } catch (error: unknown) {
    console.error("❌ GIFT CARD HISTORY ERROR:", error);
    const message =
      error instanceof Error ? error.message : "Unknown giftcard history error";
    logger.error({
      event: "giftcard_history.load_failed",
      message,
    });

    console.error("❌ GIFT CARD HISTORY MESSAGE:", message);

    return (
      <GiftcardHistoryPageClient
        giftcards={[]}
        loadError="Impossible de charger l'historique des cartes cadeau."
      />
    );
  }
}
