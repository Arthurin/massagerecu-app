import fs from "fs";
import path from "path";
import { generateInvoicePdf } from "@/lib/invoice/generateInvoicePdf";

async function main() {
  const now = new Date();
  const invoiceNumber = "FACT-TEST-20260330-002";

  const pdfBytes = await generateInvoicePdf({
    invoiceNumber,
    issueDate: now,
    saleOrServiceDate: now,
    customerName: "Client Test",
    customerAddress: {
      line1: "12 rue de la Paix",
      line2: "Batiment A",
      postalCode: "75002",
      city: "Paris",
      country: "France",
    },
    serviceLabel: "Carte cadeau massage de 1h00",
    quantity: 1,
    unitPriceEur: 60,
  });

  const outputDir = path.join(process.cwd(), "temp_test_pdf");
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const outputPath = path.join(outputDir, `facture_${invoiceNumber}.pdf`);
  fs.writeFileSync(outputPath, pdfBytes);

  console.log(`Facture generee: ${outputPath}`);
}

main().catch((err) => {
  console.error("Erreur generation facture:", err);
  process.exit(1);
});
