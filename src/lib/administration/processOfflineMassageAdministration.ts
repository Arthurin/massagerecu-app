import { uploadInvoicePdfToR2 } from "@/lib/cloudflareR2";
import {
  formatNumeroFacture,
  insertLivreRecettesEntry,
} from "@/lib/db/livreRecettes";
import { generateInvoicePdf } from "@/lib/invoice/generateInvoicePdf";

export type ProcessOfflineMassageAdministrationInput = {
  clientNom: string;
  dateEncaissement: Date;
  prestationLabel: string;
  montantEncaisse: number;
  moyenPaiement: string;
};

export type ProcessOfflineMassageAdministrationResult = {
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

export async function processOfflineMassageAdministration(
  input: ProcessOfflineMassageAdministrationInput,
): Promise<ProcessOfflineMassageAdministrationResult> {
  const clientNom = normalizeRequiredText(input.clientNom, "clientNom");
  const prestationLabel = normalizeRequiredText(
    input.prestationLabel,
    "prestationLabel",
  );
  const moyenPaiement = normalizeRequiredText(
    input.moyenPaiement,
    "moyenPaiement",
  );
  const montantEncaisse = normalizeAmount(input.montantEncaisse);

  const insertion = await insertLivreRecettesEntry({
    dateEncaissement: input.dateEncaissement,
    clientNom,
    naturePrestation: "prestation massage",
    montantEncaisse,
    moyenPaiement,
    paymentIntentId: null,
  });

  if (!insertion.inserted) {
    throw new Error(
      "Insertion livre_recettes impossible pour massage hors carte cadeau",
    );
  }

  const numeroFacture = insertion.numeroFacture;
  const numeroFactureFormate = formatNumeroFacture(numeroFacture);
  const invoiceFileName = buildInvoiceFileName(numeroFactureFormate, clientNom);

  const invoicePdfBytes = await generateInvoicePdf({
    invoiceNumber: numeroFactureFormate,
    issueDate: new Date(),
    saleOrServiceDate: input.dateEncaissement,
    customerName: clientNom,
    customerAddress: null,
    serviceLabel: prestationLabel,
    quantity: 1,
    unitPriceEur: montantEncaisse,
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
