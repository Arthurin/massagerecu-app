import { uploadInvoicePdfToR2 } from "@/lib/cloudflareR2";
import {
  formatNumeroFacture,
  insertLivreRecettesEntry,
} from "@/lib/db/livreRecettes";
import { updateGiftCardLivreRecettesIdByPaymentIntent } from "@/lib/db/cartecadeau";
import {
  InvoiceAddress,
  generateInvoicePdf,
} from "@/lib/invoice/generateInvoicePdf";

export type AdministrationProcessingSteps = {
  invoicePdfGenerated: boolean;
  invoiceUploadedToR2: boolean;
  livreRecettesInserted: boolean;
  giftcardLinkedToInvoice: boolean;
  customerEmailSent: boolean;
};

export type ProcessSuccessfulPaymentAdministrationInput = {
  paymentIntentId: string;
  clientNom: string;
  clientAddress?: InvoiceAddress | null;
  naturePrestation: string;
  montantEncaisse: number;
  moyenPaiement: string;
  dateEncaissement: Date;
  serviceLabel: string;
  quantity: number;
  unitPriceEur: number;
  customerEmailSent: boolean;
};

export type ProcessSuccessfulPaymentAdministrationResult = {
  livreRecettesId: number;
  numeroFacture: number;
  numeroFactureFormate: string;
  invoiceFileName: string;
  invoicePdfBytes: Uint8Array;
  r2Bucket: string | null;
  r2Key: string | null;
  processingSteps: AdministrationProcessingSteps;
};

export type AdministrationProcessingErrorContext = {
  errorStep: string;
  livreRecettesId: number | null;
  numeroFacture: number | null;
  numeroFactureFormate: string | null;
  r2Bucket: string | null;
  r2Key: string | null;
  processingSteps: AdministrationProcessingSteps;
};

export class AdministrationProcessingError extends Error {
  public readonly context: AdministrationProcessingErrorContext;

  constructor(message: string, context: AdministrationProcessingErrorContext) {
    super(message);
    this.name = "AdministrationProcessingError";
    this.context = context;
  }
}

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

async function reserveNumeroFacture({
  paymentIntentId,
  dateEncaissement,
  clientNom,
  naturePrestation,
  montantEncaisse,
  moyenPaiement,
}: {
  paymentIntentId: string;
  dateEncaissement: Date;
  clientNom: string;
  naturePrestation: string;
  montantEncaisse: number;
  moyenPaiement: string;
}): Promise<{
  livreRecettesId: number;
  numeroFacture: number;
  livreRecettesInserted: boolean;
}> {
  const insertion = await insertLivreRecettesEntry({
    dateEncaissement,
    clientNom,
    naturePrestation,
    montantEncaisse,
    moyenPaiement,
    paymentIntentId,
  });

  if (insertion.inserted) {
    return {
      livreRecettesId: insertion.id,
      numeroFacture: insertion.numeroFacture,
      livreRecettesInserted: true,
    };
  }

  if (insertion.reason === "duplicate_payment_intent") {
    return {
      livreRecettesId: insertion.existingId,
      numeroFacture: insertion.numeroFacture,
      livreRecettesInserted: true,
    };
  }

  throw new Error("Reservation du numero de facture impossible");
}

export function extractAdministrationErrorContext(
  err: unknown,
): AdministrationProcessingErrorContext | null {
  if (err instanceof AdministrationProcessingError) {
    return err.context;
  }
  return null;
}

export async function processSuccessfulPaymentAdministration(
  input: ProcessSuccessfulPaymentAdministrationInput,
): Promise<ProcessSuccessfulPaymentAdministrationResult> {
  const paymentIntentId = normalizeRequiredText(
    input.paymentIntentId,
    "paymentIntentId",
  );
  const clientNom = normalizeRequiredText(input.clientNom, "clientNom");
  const naturePrestation = normalizeRequiredText(
    input.naturePrestation,
    "naturePrestation",
  );
  const moyenPaiement = normalizeRequiredText(
    input.moyenPaiement,
    "moyenPaiement",
  );
  const montantEncaisse = normalizeAmount(input.montantEncaisse);

  const steps: AdministrationProcessingSteps = {
    invoicePdfGenerated: false,
    invoiceUploadedToR2: false,
    livreRecettesInserted: false,
    giftcardLinkedToInvoice: false,
    customerEmailSent: input.customerEmailSent,
  };

  let currentStep = "reserve_numero_facture";
  let livreRecettesId: number | null = null;
  let numeroFacture: number | null = null;
  let numeroFactureFormate: string | null = null;
  let r2Bucket: string | null = null;
  let r2Key: string | null = null;

  try {
    const reserved = await reserveNumeroFacture({
      paymentIntentId,
      dateEncaissement: input.dateEncaissement,
      clientNom,
      naturePrestation,
      montantEncaisse,
      moyenPaiement,
    });
    livreRecettesId = reserved.livreRecettesId;
    numeroFacture = reserved.numeroFacture;
    numeroFactureFormate = formatNumeroFacture(numeroFacture);
    steps.livreRecettesInserted = reserved.livreRecettesInserted;

    currentStep = "link_giftcard_to_livre_recettes";
    const updatedRows = await updateGiftCardLivreRecettesIdByPaymentIntent(
      paymentIntentId,
      livreRecettesId,
    );
    if (updatedRows < 1) {
      throw new Error(
        "Aucune giftcard trouvee pour lier la facture au payment intent",
      );
    }
    steps.giftcardLinkedToInvoice = true;

    currentStep = "generate_invoice_pdf";
    const invoicePdfBytes = await generateInvoicePdf({
      invoiceNumber: numeroFactureFormate,
      issueDate: new Date(),
      saleOrServiceDate: input.dateEncaissement,
      customerName: clientNom,
      customerAddress: input.clientAddress ?? null,
      serviceLabel: input.serviceLabel,
      quantity: input.quantity,
      unitPriceEur: input.unitPriceEur,
    });
    steps.invoicePdfGenerated = true;
    const invoiceFileName = buildInvoiceFileName(
      numeroFactureFormate,
      clientNom,
    );

    currentStep = "upload_invoice_to_r2";
    const uploadResult = await uploadInvoicePdfToR2({
      fileName: invoiceFileName,
      pdfBytes: invoicePdfBytes,
    });
    steps.invoiceUploadedToR2 = true;
    r2Bucket = uploadResult.bucket;
    r2Key = uploadResult.key;

    return {
      livreRecettesId,
      numeroFacture,
      numeroFactureFormate,
      invoiceFileName,
      invoicePdfBytes,
      r2Bucket,
      r2Key,
      processingSteps: steps,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new AdministrationProcessingError(message, {
      errorStep: currentStep,
      livreRecettesId,
      numeroFacture,
      numeroFactureFormate,
      r2Bucket,
      r2Key,
      processingSteps: steps,
    });
  }
}
