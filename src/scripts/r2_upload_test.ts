import dotenv from "dotenv";
import { generateInvoicePdf } from "@/lib/invoice/generateInvoicePdf";
import { uploadInvoicePdfToR2 } from "@/lib/cloudflareR2";

dotenv.config({ path: ".env.local" });

async function main() {
  const now = new Date();
  const invoiceNumber = `FACT-TEST-${now.getTime()}`;

  const pdfBytes = await generateInvoicePdf({
    invoiceNumber,
    issueDate: now,
    saleOrServiceDate: now,
    customerName: "Client Test",
    customerAddress: {
      line1: "Adresse de test 1",
      postalCode: "35000",
      city: "Rennes",
      country: "France",
    },
    serviceLabel: "Carte cadeau massage de 1h00",
    quantity: 1,
    unitPriceEur: 60,
  });

  const result = await uploadInvoicePdfToR2({
    fileName: `Facture_${invoiceNumber}.pdf`,
    pdfBytes,
  });

  console.log("Upload R2 OK:", result);
}

main().catch((err) => {
  console.error("Erreur upload R2:", err);
  process.exit(1);
});
