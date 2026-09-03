import dotenv from "dotenv";
import { sendAdminMail } from "@/lib/email/sendAdminPaymentNotification";

dotenv.config({ path: ".env.local" });

async function main() {
  const now = new Date();

  await sendAdminMail({
    status: "success",
    paymentIntentId: `pi_test_${now.getTime()}`,
    numeroFacture: 123,
    clientNom: "Client Test",
    clientEmail: "client.test@example.com",
    montantEncaisse: 60,
    moyenPaiement: "Carte bancaire",
    giftId: "666666.2",
    dateEncaissement: now,
    benefiaire: "Jean Dupont",
    giftExpiration: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000), // +30 jours
    giftTitle: "Massage 1h",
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
