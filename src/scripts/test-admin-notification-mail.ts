import dotenv from "dotenv";
import { sendAdminPaymentNotification } from "@/lib/email/sendAdminPaymentNotification";

dotenv.config({ path: ".env.local" });

async function main() {
  const now = new Date();

  await sendAdminPaymentNotification({
    status: "success",
    paymentIntentId: `pi_test_${now.getTime()}`,
    identifiantFacture: `TEST-${now.getFullYear()}-${now.getTime()}`,
    clientNom: "Client Test",
    clientEmail: "client.test@example.com",
    montantEncaisse: 60,
    moyenPaiement: "Carte bancaire",
    naturePrestation: "carte cadeau",
    dateEncaissement: now,
    r2Bucket: process.env.CLOUDFLARE_R2_BUCKET_NAME || null,
    r2Key: `invoices/Facture_TEST_${now.getTime()}.pdf`,
    processingSteps: {
      invoicePdfGenerated: true,
      invoiceUploadedToR2: true,
      livreRecettesInserted: true,
      giftcardLinkedToInvoice: true,
      customerEmailSent: true,
    },
    successMessage:
      "Traitement complet effectué: facture générée, uploadée et journalisée.",
  });

  console.log("Mail admin de test envoyé.");
}

main().catch((err) => {
  console.error("Erreur envoi mail admin de test:", err);
  process.exit(1);
});
