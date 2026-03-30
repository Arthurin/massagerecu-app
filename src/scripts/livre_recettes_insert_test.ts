import dotenv from "dotenv";
import { insertLivreRecettesEntry } from "@/lib/db/livreRecettes";

dotenv.config({ path: ".env.local" });

async function main() {
  const now = new Date();
  const year = now.getFullYear();
  const testInvoiceNumber = `TEST-${year}-${now.getTime()}`;

  const result = await insertLivreRecettesEntry({
    dateEncaissement: now,
    identifiantFacture: testInvoiceNumber,
    clientNom: "Client Test",
    naturePrestation: "carte cadeau",
    montantEncaisse: 60,
    moyenPaiement: "Carte bancaire",
    paymentIntentId: `pi_test_${now.getTime()}`,
  });

  console.log("Resultat insertion livre_recettes:", result);
}

main().catch((err) => {
  console.error("Erreur insertion livre_recettes:", err);
  process.exit(1);
});
