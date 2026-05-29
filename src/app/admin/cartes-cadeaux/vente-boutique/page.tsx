import { getCatalogList } from "@/lib/catalog/massageCatalog";
import OfflineGiftcardSalePageClient from "./OfflineGiftcardSalePageClient";

export default function OfflineGiftcardSalePage() {
  return <OfflineGiftcardSalePageClient catalog={getCatalogList()} />;
}
