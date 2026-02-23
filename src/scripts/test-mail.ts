import { sendCustomEmail } from "@/lib/email/sendCustomEmail";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

async function main() {
  const to = process.env.TEST_MAIL || "";
  if (!to) {
    throw new Error("TEST_MAIL est manquant dans .env.local");
  }

  const fakePdf = Buffer.from(
    "%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF",
    "utf-8",
  );

  await sendCustomEmail(to, {
    amount: "100€",
    giftId: "TEST-001",
    recipientName: "Client Test",
    pdfBytes: fakePdf,
  });
}

main().catch((err) => {
  console.error("❌ Erreur lors de l'envoi :", err);
});
