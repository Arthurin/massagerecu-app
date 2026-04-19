import { sendMail } from "@/lib/email/mailer";
import { formatNumeroFacture } from "@/lib/db/livreRecettes";

type ProcessingSteps = {
  invoicePdfGenerated?: boolean;
  invoiceUploadedToR2?: boolean;
  livreRecettesInserted?: boolean;
  giftcardLinkedToInvoice?: boolean;
  customerEmailSent?: boolean;
};

type InvoiceAttachment = {
  pdfBytes: Uint8Array;
  fileName?: string;
};

type BaseInput = {
  paymentIntentId: string;
  numeroFacture: number | null;
  clientNom: string;
  clientEmail?: string | null;
  montantEncaisse: number;
  moyenPaiement: string;
  giftId: string;
  dateEncaissement: Date;
  giftTitle: string;
  giftExpiration: Date;
  benefiaire: string;
  r2Key?: string | null;
  processingSteps?: ProcessingSteps;
  invoiceAttachment?: InvoiceAttachment;
};

export type AdminPaymentNotificationInput =
  | (BaseInput & {
      status: "success";
      successMessage?: string;
    })
  | (BaseInput & {
      status: "error";
      errorMessage: string;
      errorStep?: string;
    });

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Variable d'environnement manquante: ${name}`);
  }
  return value.trim();
}

function normalizeText(value: string, fieldName: string): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) {
    throw new Error(`${fieldName} est obligatoire`);
  }
  return normalized;
}

function normalizeNumeroFacture(value: number | null): number | null {
  if (value === null) return null;
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error("numeroFacture doit etre un entier strictement positif");
  }
  return value;
}

function formatNumeroFactureDisplay(value: number | null): string {
  if (value === null) return "INCONNU";
  return formatNumeroFacture(value);
}

function formatDateFr(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

function formatEur(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("montantEncaisse doit etre un nombre strictement positif");
  }
  return `${value.toFixed(0)} \u20AC`;
}

function formatStep(name: string, value?: boolean): string {
  if (value === true) return `${name}: OK`;
  if (value === false) return `${name}: ECHEC`;
  return `${name}: NON RENSEIGNE`;
}

function buildTextBody(input: AdminPaymentNotificationInput): string {
  const lines: string[] = [];

  lines.push("Notification de traitement paiement");
  lines.push("");
  lines.push(input.status === "success" ? "Statut: SUCCES" : "Statut: ERREUR");
  lines.push(`Date d'encaissement: ${formatDateFr(input.dateEncaissement)}`);
  lines.push(`Montant: ${formatEur(input.montantEncaisse)}`);
  lines.push(`Client: ${input.clientNom}`);
  lines.push(`Email client: ${input.clientEmail || "non renseigne"}`);
  lines.push(`Num\u00E9ro de la carte cadeau: ${input.giftId}`);
  lines.push(`B\u00E9n\u00E9ficiaire: ${input.benefiaire}`);
  lines.push(`Description: ${input.giftTitle}`);
  lines.push(`Date d'expiration: ${formatDateFr(input.giftExpiration)}`);
  lines.push(`Moyen de paiement: ${input.moyenPaiement}`);
  lines.push(`PaymentIntent: ${input.paymentIntentId}`);
  lines.push(`Facture upload\u00E9e: ${input.r2Key || "non renseigne"}`);
  lines.push("");
  lines.push("Suivi des \u00E9tapes:");
  lines.push(
    formatStep(
      "G\u00E9n\u00E9ration PDF facture",
      input.processingSteps?.invoicePdfGenerated,
    ),
  );
  lines.push(
    formatStep("Upload facture R2", input.processingSteps?.invoiceUploadedToR2),
  );
  lines.push(
    formatStep(
      "Insertion livre_recettes",
      input.processingSteps?.livreRecettesInserted,
    ),
  );
  lines.push(
    formatStep(
      "Liaison giftcard/facture",
      input.processingSteps?.giftcardLinkedToInvoice,
    ),
  );
  lines.push(
    formatStep("Envoi email client", input.processingSteps?.customerEmailSent),
  );
  lines.push("");

  if (input.status === "success") {
    lines.push(input.successMessage || "Traitement termine avec succes.");
  } else {
    lines.push(`Etape en erreur: ${input.errorStep || "non renseignee"}`);
    lines.push(`Erreur: ${input.errorMessage}`);
  }

  lines.push("");
  lines.push("Massage Recu");

  return lines.join("\n");
}

function buildHtmlBody(input: AdminPaymentNotificationInput): string {
  const statusColor = input.status === "success" ? "#1f7a3e" : "#a33131";
  const statusLabel = input.status === "success" ? "SUCCES" : "ERREUR";
  const resultText =
    input.status === "success"
      ? input.successMessage || "Traitement termine avec succes."
      : `Etape en erreur: ${input.errorStep || "non renseignee"}<br/>Erreur: ${input.errorMessage}`;

  return `
<!doctype html>
<html lang="fr">
  <body style="font-family:Arial,Helvetica,sans-serif;background:#f7f4ef;color:#2b2b2b;padding:24px;">
    <table role="presentation" cellspacing="0" cellpadding="0" style="max-width:720px;width:100%;background:#ffffff;border:1px solid #e7dfd2;border-radius:12px;">
      <tr>
        <td style="padding:20px 24px;border-bottom:1px solid #eee4d4;">
          <h1 style="margin:0;font-size:22px;color:#1f2937;">Notification de traitement paiement</h1>
          <p style="margin:10px 0 0 0;font-size:14px;color:${statusColor};font-weight:700;">Statut: ${statusLabel}</p>
        </td>
      </tr>
      <tr>
        <td style="padding:20px 24px;">
          <p style="margin:0 0 8px 0;">Date d'encaissement: <strong>${formatDateFr(input.dateEncaissement)}</strong></p>
          <p style="margin:0 0 8px 0;">Montant: <strong>${formatEur(input.montantEncaisse)}</strong></p>
          <p style="margin:0 0 8px 0;">Client: <strong>${input.clientNom}</strong></p>
          <p style="margin:0 0 8px 0;">Email client: <strong>${input.clientEmail || "non renseigne"}</strong></p>
          <p style="margin:0 0 8px 0;">Num\u00E9ro de la carte cadeau: <strong>${input.giftId}</strong></p>
          <p style="margin:0 0 8px 0;">B\u00E9n\u00E9ficiaire: <strong>${input.benefiaire}</strong></p>
          <p style="margin:0 0 8px 0;">Description: <strong>${input.giftTitle}</strong></p>
          <p style="margin:0 0 8px 0;">Moyen de paiement: <strong>${input.moyenPaiement}</strong></p>
          <p style="margin:0 0 8px 0;">Date d'expiration: <strong>${formatDateFr(input.giftExpiration)}</strong></p>
          <p style="margin:0 0 8px 0;">PaymentIntent: <strong>${input.paymentIntentId}</strong></p>
          <p style="margin:0 0 16px 0;">R2 key: <strong>${input.r2Key || "non renseigne"}</strong></p>

          <h2 style="margin:0 0 8px 0;font-size:16px;color:#1f2937;">Suivi des \u00E9tapes</h2>
          <ul style="margin:0 0 16px 18px;padding:0;">
            <li>${formatStep("G\u00E9n\u00E9ration PDF facture", input.processingSteps?.invoicePdfGenerated)}</li>
            <li>${formatStep("Upload facture R2", input.processingSteps?.invoiceUploadedToR2)}</li>
            <li>${formatStep("Insertion livre_recettes", input.processingSteps?.livreRecettesInserted)}</li>
            <li>${formatStep("Liaison giftcard/facture", input.processingSteps?.giftcardLinkedToInvoice)}</li>
            <li>${formatStep("Envoi email client", input.processingSteps?.customerEmailSent)}</li>
          </ul>

          <p style="margin:0;font-size:14px;line-height:1.6;">${resultText}</p>
        </td>
      </tr>
    </table>
  </body>
</html>
  `;
}

export async function sendAdminMail(input: AdminPaymentNotificationInput) {
  const to = requiredEnv("ENV_MAIL_NOTIFICATIONS");
  const normalizedClientName = normalizeText(input.clientNom, "clientNom");
  const normalizedPaymentIntent = normalizeText(
    input.paymentIntentId,
    "paymentIntentId",
  );
  const normalizedNumeroFacture = normalizeNumeroFacture(input.numeroFacture);

  const payload: AdminPaymentNotificationInput = {
    ...input,
    clientNom: normalizedClientName,
    paymentIntentId: normalizedPaymentIntent,
    numeroFacture: normalizedNumeroFacture,
  };

  const subject =
    payload.status === "success"
      ? `[ADMIN] Nouvelle vente CC${payload.giftId} - ${formatEur(payload.montantEncaisse)}`
      : "[ADMIN] Vente d\u2019une carte cadeau avec erreur";
  const invoiceAttachment = payload.invoiceAttachment;
  const attachments =
    invoiceAttachment && invoiceAttachment.pdfBytes.length > 0
      ? [
          {
            filename:
              invoiceAttachment.fileName ||
              `Facture_${formatNumeroFactureDisplay(payload.numeroFacture)}.pdf`,
            content: Buffer.from(invoiceAttachment.pdfBytes),
            contentType: "application/pdf",
          },
        ]
      : undefined;

  await sendMail({
    to,
    subject,
    text: buildTextBody(payload),
    html: buildHtmlBody(payload),
    attachments,
  });
}
