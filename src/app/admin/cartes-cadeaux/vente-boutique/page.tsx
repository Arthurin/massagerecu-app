import { listGiftcardMassageDurations } from "@/lib/db/massageDurations";
import { createLogger } from "@/lib/logger";
import OfflineGiftcardSalePageClient from "./OfflineGiftcardSalePageClient";

const logger = createLogger("admin.cartes_cadeaux.vente_boutique");

export default async function OfflineGiftcardSalePage() {
  try {
    const catalog = await listGiftcardMassageDurations();
    return <OfflineGiftcardSalePageClient catalog={catalog} />;
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Impossible de charger les cartes cadeau depuis la base de données.";

    logger.error({
      event: "offline_giftcard.catalog_load_failed",
      message,
    });

    return (
      <OfflineGiftcardSalePageClient
        catalog={[]}
        loadError="Impossible de charger les cartes cadeau depuis la base de données."
      />
    );
  }
}
