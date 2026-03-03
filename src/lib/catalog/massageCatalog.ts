import { MassageCatalogItem } from "./types";
const PRICE_1H = process.env.PRICE_1H;
const PRICE_1H30 = process.env.PRICE_1H30;
const PRICE_2H = process.env.PRICE_2H;
const PRICE_TEST = process.env.PRICE_TEST || "";

if (!PRICE_2H || !PRICE_1H || !PRICE_1H30) {
  throw new Error(
    "le ou les id des prix du catalogue stripe sont manquants dans .env",
  );
}

export const MASSAGE_CATALOG: Record<string, MassageCatalogItem> = {
  [PRICE_1H]: {
    title: "Massage de 1h00",
    description: "Carte cadeau pour un massage de 1h00.",
    unitPrice: 60,
    massagePriceId: PRICE_1H,
  },
  [PRICE_1H30]: {
    title: "Massage de 1h30",
    description: "Carte cadeau pour un massage de 1h30.",
    unitPrice: 80,
    massagePriceId: PRICE_1H30,
  },
  [PRICE_2H]: {
    title: "Massage de 2h00",
    description: "Carte cadeau pour un massage de 2h00.",
    unitPrice: 100,
    massagePriceId: PRICE_2H,
  },
  [PRICE_TEST]: {
    title: "Bon d’achat de 1€ (test)",
    description: "Bon d’achat de 1€ pour les tests (ne pas acheter).",
    unitPrice: 1,
    massagePriceId: PRICE_TEST,
  },
} as const;

/**
 * Helper pratique pour le front
 */
export const getCatalogList = (): MassageCatalogItem[] =>
  Object.values(MASSAGE_CATALOG);
