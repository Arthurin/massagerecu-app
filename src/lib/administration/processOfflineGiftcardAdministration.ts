import { uploadInvoicePdfToR2 } from "@/lib/cloudflareR2";
import {
  formatNumeroFacture,
  insertLivreRecettesEntry,
} from "@/lib/db/livreRecettes";
import { updateGiftCardLivreRecettesIdById } from "@/lib/db/cartecadeau";
import {
  InvoiceAddress,
  generateInvoicePdf,
} from "@/lib/invoice/generateInvoicePdf";

export type ProcessOfflineGiftcardAdministrationInput = {
  giftcardId: string;
  clientNom: string;
  clientId?: number | null;
  clientAddress?: InvoiceAddress | null;
  montantEncaisse: number;
  moyenPaiement: string;
  dateEncaissement: Date;
  serviceLabel: string;
  quantity: number;
  unitPriceEur: number;
};

export type ProcessOfflineGiftcardAdministrationResult = {
  livreRecettesId: number;
  numeroFacture: number;
  numeroFactureFormate: string;
  invoiceFileName: string;
  invoicePdfBytes: Uint8Array;
  r2Bucket: string | null;
  r2Key: string | null;
};

function normalizeRequiredText(value: string, fieldName: string): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) {
    throw new Error(`${fieldName} est obligatoire`);
  }
  return normalized;
}

function normalizeAmount(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("montantEncaisse doit etre un nombre strictement positif");
  }
  return Number(value.toFixed(0));
}

function normalizeQuantity(value: number): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error("quantity doit etre un entier strictement positif");
  }
  return value;
}

function toSafeFileToken(value: string): string {
  const withoutAccents = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const token = withoutAccents
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
  return token || "Client";
}

function buildInvoiceFileName(
  numeroFactureFormate: string,
  clientNom: string,
): string {
  return `Facture_${numeroFactureFormate}_Massage_Recu_${toSafeFileToken(clientNom)}.pdf`;
}

export async function processOfflineGiftcardAdministration(
  input: ProcessOfflineGiftcardAdministrationInput,
): Promise<ProcessOfflineGiftcardAdministrationResult> {
  const giftcardId = normalizeRequiredText(input.giftcardId, "giftcardId");
  const clientNom = normalizeRequiredText(input.clientNom, "clientNom");
  const serviceLabel = normalizeRequiredText(
    input.serviceLabel,
    "serviceLabel",
  );
  const moyenPaiement = normalizeRequiredText(
    input.moyenPaiement,
    "moyenPaiement",
  );
  const montantEncaisse = normalizeAmount(input.montantEncaisse);
  const quantity = normalizeQuantity(input.quantity);
  const unitPriceEur = normalizeAmount(input.unitPriceEur);

  const insertion = await insertLivreRecettesEntry({
    dateEncaissement: input.dateEncaissement,
    clientNom,
    clientId: input.clientId ?? null,
    naturePrestation: "carte cadeau",
    montantEncaisse,
    moyenPaiement,
    paymentIntentId: null,
  });

  if (!insertion.inserted) {
    throw new Error(
      "Insertion livre_recettes impossible pour vente boutique carte cadeau",
    );
  }

  const updatedRows = await updateGiftCardLivreRecettesIdById(
    giftcardId,
    insertion.id,
  );
  if (updatedRows < 1) {
    throw new Error("Aucune giftcard trouvee pour lier la facture");
  }

  const numeroFacture = insertion.numeroFacture;
  const numeroFactureFormate = formatNumeroFacture(numeroFacture);
  const invoiceFileName = buildInvoiceFileName(numeroFactureFormate, clientNom);

  const invoicePdfBytes = await generateInvoicePdf({
    invoiceNumber: numeroFactureFormate,
    issueDate: new Date(),
    saleOrServiceDate: input.dateEncaissement,
    customerName: clientNom,
    customerAddress: input.clientAddress ?? null,
    serviceLabel,
    quantity,
    unitPriceEur,
  });

  const uploadResult = await uploadInvoicePdfToR2({
    fileName: invoiceFileName,
    pdfBytes: invoicePdfBytes,
  });

  return {
    livreRecettesId: insertion.id,
    numeroFacture,
    numeroFactureFormate,
    invoiceFileName,
    invoicePdfBytes,
    r2Bucket: uploadResult.bucket,
    r2Key: uploadResult.key,
  };
}
