import { uploadInvoicePdfToR2 } from "@/lib/cloudflareR2";
import {
  getLivreRecettesByPaymentIntentId,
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
  identifiantFacture: string;
  r2Bucket: string | null;
  r2Key: string | null;
  processingSteps: AdministrationProcessingSteps;
};

export type AdministrationProcessingErrorContext = {
  errorStep: string;
  livreRecettesId: number | null;
  identifiantFacture: string | null;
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
  identifiantFacture: string,
  clientNom: string,
): string {
  return `Facture_${identifiantFacture}_Massage_Recu_${toSafeFileToken(clientNom)}.pdf`;
}

async function reserveIdentifiantFacture({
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
  identifiantFacture: string;
  livreRecettesInserted: boolean;
}> {
  const existingByPaymentIntent =
    await getLivreRecettesByPaymentIntentId(paymentIntentId);
  if (existingByPaymentIntent) {
    return {
      livreRecettesId: existingByPaymentIntent.id,
      identifiantFacture: existingByPaymentIntent.identifiantFacture,
      livreRecettesInserted: true,
    };
  }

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
      identifiantFacture: insertion.identifiantFacture,
      livreRecettesInserted: true,
    };
  }

  if (insertion.reason === "duplicate_payment_intent") {
    return {
      livreRecettesId: insertion.existingId,
      identifiantFacture: insertion.identifiantFacture,
      livreRecettesInserted: true,
    };
  }

  throw new Error("Reservation de la facture impossible");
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

  let currentStep = "reserve_identifiant_facture";
  let livreRecettesId: number | null = null;
  let identifiantFacture: string | null = null;
  let r2Bucket: string | null = null;
  let r2Key: string | null = null;

  try {
    const reserved = await reserveIdentifiantFacture({
      paymentIntentId,
      dateEncaissement: input.dateEncaissement,
      clientNom,
      naturePrestation,
      montantEncaisse,
      moyenPaiement,
    });
    livreRecettesId = reserved.livreRecettesId;
    identifiantFacture = reserved.identifiantFacture;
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
      invoiceNumber: identifiantFacture,
      issueDate: new Date(),
      saleOrServiceDate: input.dateEncaissement,
      customerName: clientNom,
      customerAddress: input.clientAddress ?? null,
      serviceLabel: input.serviceLabel,
      quantity: input.quantity,
      unitPriceEur: input.unitPriceEur,
    });
    steps.invoicePdfGenerated = true;

    currentStep = "upload_invoice_to_r2";
    const uploadResult = await uploadInvoicePdfToR2({
      fileName: buildInvoiceFileName(identifiantFacture, clientNom),
      pdfBytes: invoicePdfBytes,
    });
    steps.invoiceUploadedToR2 = true;
    r2Bucket = uploadResult.bucket;
    r2Key = uploadResult.key;

    return {
      livreRecettesId,
      identifiantFacture,
      r2Bucket,
      r2Key,
      processingSteps: steps,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new AdministrationProcessingError(message, {
      errorStep: currentStep,
      livreRecettesId,
      identifiantFacture,
      r2Bucket,
      r2Key,
      processingSteps: steps,
    });
  }
}
