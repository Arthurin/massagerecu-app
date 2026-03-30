import dotenv from "dotenv";
import { appendRecipeBookEntry } from "@/lib/recipeBook";

dotenv.config({ path: ".env.local" });

async function main() {
  const now = new Date();
  const paymentIntentId = `pi_test_${now.getTime()}`;

  const result = await appendRecipeBookEntry({
    paymentIntentId,
    date: now,
    label: "Client Test",
    comment: `Client Test Facture TEST-${now.getFullYear()}`,
    amountEur: 60,
    paymentMethod: "Carte bancaire",
    register: "prestations de services",
  });

  console.log("Resultat insertion livre de recettes:", result);
}

main().catch((err) => {
  console.error("Erreur insertion livre de recettes:", err);
  process.exit(1);
});
