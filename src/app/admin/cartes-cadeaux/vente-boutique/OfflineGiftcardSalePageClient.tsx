"use client";

import { FormEvent, useMemo, useState } from "react";
import styles from "./page.module.scss";

type CatalogItem = {
  title: string;
  description: string;
  unitPrice: number;
  massagePriceId: string;
};

type SaleClientLink = {
  id: number;
  nomComplet: string;
  status: "matched" | "created";
};

type OfflineSaleResult = {
  giftcardId: string;
  numeroFacture: number;
  numeroFactureFormate: string;
  montantTotal: number;
  moyenPaiement: string;
  dateVente: string;
  dateExpiration: string;
  giftTitle: string;
  buyerClient: SaleClientLink | null;
  recipientClient: SaleClientLink | null;
  warnings: string[];
  giftcardPdf: {
    fileName: string;
    base64: string;
  };
  invoicePdf: {
    fileName: string;
    base64: string;
    r2Key: string | null;
  };
};

type ApiResponse =
  | {
      ok: true;
      sale: OfflineSaleResult;
    }
  | {
      ok: false;
      error: string;
    };

type OfflineGiftcardSalePageClientProps = {
  catalog: CatalogItem[];
  loadError?: string | null;
};

const PAYMENT_METHODS = ["Carte bancaire", "Espèces", "Chèque"] as const;
const MAX_MESSAGE_LENGTH = 250;

function getTodayInputValue(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function addSixMonthsInput(value: string): string {
  const parsed = parseDateInput(value);
  if (!parsed) return "";

  parsed.setUTCMonth(parsed.getUTCMonth() + 6);
  const year = parsed.getUTCFullYear();
  const month = String(parsed.getUTCMonth() + 1).padStart(2, "0");
  const day = String(parsed.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDateFr(value: string): string {
  const parsed = parseDateInput(value);
  if (!parsed) return value;
  return new Intl.DateTimeFormat("fr-FR").format(parsed);
}

function formatEur(value: number): string {
  return `${value.toFixed(0)} €`;
}

function downloadBase64Pdf(fileName: string, base64: string) {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  const url = window.URL.createObjectURL(
    new Blob([bytes], { type: "application/pdf" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  window.URL.revokeObjectURL(url);
}

function getClientStatusLabel(status: SaleClientLink["status"]): string {
  return status === "created" ? "créé" : "retrouvé";
}

export default function OfflineGiftcardSalePageClient({
  catalog,
  loadError,
}: OfflineGiftcardSalePageClientProps) {
  const [massagePriceId, setMassagePriceId] = useState(
    catalog[0]?.massagePriceId ?? "",
  );
  const [quantity, setQuantity] = useState(1);
  const [buyerFirstName, setBuyerFirstName] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [recipientFirstName, setRecipientFirstName] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [message, setMessage] = useState("");
  const [dateVente, setDateVente] = useState(getTodayInputValue);
  const [moyenPaiement, setMoyenPaiement] =
    useState<(typeof PAYMENT_METHODS)[number]>("Carte bancaire");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saleResult, setSaleResult] = useState<OfflineSaleResult | null>(null);

  const selectedCatalogItem = useMemo(
    () =>
      catalog.find((item) => item.massagePriceId === massagePriceId) ?? null,
    [catalog, massagePriceId],
  );
  const dateExpiration = useMemo(
    () => addSixMonthsInput(dateVente),
    [dateVente],
  );
  const totalAmount = selectedCatalogItem
    ? selectedCatalogItem.unitPrice * quantity
    : 0;
  const canSubmit =
    Boolean(selectedCatalogItem) &&
    buyerFirstName.trim().length > 0 &&
    buyerName.trim().length > 0 &&
    recipientFirstName.trim().length > 0 &&
    recipientName.trim().length > 0 &&
    !submitting;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || !selectedCatalogItem) return;

    try {
      setSubmitting(true);
      setErrorMessage(null);
      setSaleResult(null);

      const response = await fetch("/api/admin/giftcards/offline-sale", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          massagePriceId,
          quantity,
          buyerFirstName,
          buyerName,
          recipientFirstName,
          recipientName,
          message,
          dateVente,
          moyenPaiement,
        }),
      });

      const data = (await response.json()) as ApiResponse;
      if (!response.ok) {
        throw new Error(
          data.ok ? `Erreur HTTP ${response.status}` : data.error,
        );
      }

      if (!data.ok) {
        throw new Error(data.error || `Erreur HTTP ${response.status}`);
      }

      setSaleResult(data.sale);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Erreur lors de la création de la vente boutique",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className={styles.page}>
      <section className={styles.panel}>
        <header className={styles.header}>
          <p className={styles.kicker}>Admin cartes cadeau</p>
          <h1>Vente boutique</h1>
          <p>
            Saisir une carte cadeau vendue au cabinet, générer la facture et
            l’ajouter au livre de recettes.
          </p>
        </header>

        {loadError ? (
          <div className={styles.errorBox} role="alert">
            <strong>Impossible de charger les cartes cadeau.</strong>
            <p>{loadError}</p>
          </div>
        ) : catalog.length === 0 ? (
          <div className={styles.emptyState}>
            <p>Aucune carte cadeau n’est actuellement proposée à la vente.</p>
            <p>
              Ajoute une ligne dans `massage_catalogue` avec
              `canBePurchasedAsGiftCard = true` et un `massagePriceId` pour
              l’afficher ici.
            </p>
          </div>
        ) : (
          <form className={styles.form} onSubmit={onSubmit}>
            <div className={styles.grid}>
              <label className={styles.field}>
                <span>Carte cadeau</span>
                <select
                  value={massagePriceId}
                  onChange={(event) => setMassagePriceId(event.target.value)}
                >
                  {catalog.map((item) => (
                    <option
                      key={item.massagePriceId}
                      value={item.massagePriceId}
                    >
                      {item.title} - {formatEur(item.unitPrice)}
                    </option>
                  ))}
                </select>
              </label>

              <label className={styles.field}>
                <span>Quantité</span>
                <select
                  value={quantity}
                  onChange={(event) => setQuantity(Number(event.target.value))}
                >
                  {[1, 2, 3, 4, 5].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className={styles.grid}>
              <label className={styles.field}>
                <span>De la part de - Prénom</span>
                <input
                  type="text"
                  value={buyerFirstName}
                  onChange={(event) => setBuyerFirstName(event.target.value)}
                  placeholder="Ex: Agnès"
                  required
                />
              </label>

              <label className={styles.field}>
                <span>De la part de - Nom</span>
                <input
                  type="text"
                  value={buyerName}
                  onChange={(event) => setBuyerName(event.target.value)}
                  placeholder="Ex: Varda"
                  required
                />
              </label>

              <label className={styles.field}>
                <span>Pour - Prénom</span>
                <input
                  type="text"
                  value={recipientFirstName}
                  onChange={(event) =>
                    setRecipientFirstName(event.target.value)
                  }
                  placeholder="Ex: Agnès"
                  required
                />
              </label>

              <label className={styles.field}>
                <span>Pour - Nom</span>
                <input
                  type="text"
                  value={recipientName}
                  onChange={(event) => setRecipientName(event.target.value)}
                  placeholder="Ex: Varda"
                  required
                />
              </label>
            </div>

            <label className={styles.field}>
              <span>Message de la carte cadeau</span>
              <textarea
                value={message}
                onChange={(event) =>
                  setMessage(event.target.value.slice(0, MAX_MESSAGE_LENGTH))
                }
                rows={4}
                maxLength={MAX_MESSAGE_LENGTH}
                placeholder="Facultatif"
              />
              <small>
                {message.length}/{MAX_MESSAGE_LENGTH} caractères
              </small>
            </label>

            <div className={styles.grid}>
              <label className={styles.field}>
                <span>Date de vente</span>
                <input
                  type="date"
                  value={dateVente}
                  onChange={(event) => setDateVente(event.target.value)}
                  required
                />
              </label>

              <div className={styles.readOnlyField}>
                <span>Expire le</span>
                <strong>
                  {dateExpiration ? formatDateFr(dateExpiration) : "-"}
                </strong>
              </div>
            </div>

            <div className={styles.grid}>
              <label className={styles.field}>
                <span>Moyen de paiement</span>
                <select
                  value={moyenPaiement}
                  onChange={(event) =>
                    setMoyenPaiement(
                      event.target.value as (typeof PAYMENT_METHODS)[number],
                    )
                  }
                >
                  {PAYMENT_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {method}
                    </option>
                  ))}
                </select>
              </label>

              <div className={styles.totalBox}>
                <span>Montant total</span>
                <strong>{formatEur(totalAmount)}</strong>
              </div>
            </div>

            {errorMessage && <p className={styles.error}>{errorMessage}</p>}

            <button
              type="submit"
              className={styles.submitButton}
              disabled={!canSubmit}
            >
              {submitting ? "Création en cours..." : "Créer la vente boutique"}
            </button>
          </form>
        )}
      </section>

      {saleResult && (
        <section className={`${styles.panel} ${styles.resultPanel}`}>
          <header className={styles.resultHeader}>
            <p className={styles.successLabel}>Vente créée</p>
            <h2>CC {saleResult.giftcardId}</h2>
          </header>

          <div className={styles.resultGrid}>
            <p>
              <span>Facture</span>
              <strong>{saleResult.numeroFactureFormate}</strong>
            </p>
            <p>
              <span>Montant</span>
              <strong>{formatEur(saleResult.montantTotal)}</strong>
            </p>
            <p>
              <span>Expire le</span>
              <strong>{formatDateFr(saleResult.dateExpiration)}</strong>
            </p>
            <p>
              <span>Paiement</span>
              <strong>{saleResult.moyenPaiement}</strong>
            </p>
          </div>

          {saleResult.warnings.length > 0 && (
            <div className={styles.warningBox}>
              {saleResult.warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </div>
          )}

          <div className={styles.clientLinks}>
            {saleResult.buyerClient && (
              <a
                href={`/admin/clients?clientId=${saleResult.buyerClient.id}`}
                target="_blank"
                rel="noreferrer"
              >
                Acheteur·euse{" "}
                {getClientStatusLabel(saleResult.buyerClient.status)} :{" "}
                {saleResult.buyerClient.nomComplet}
              </a>
            )}
            {saleResult.recipientClient && (
              <a
                href={`/admin/clients?clientId=${saleResult.recipientClient.id}`}
                target="_blank"
                rel="noreferrer"
              >
                Bénéficiair·e{" "}
                {getClientStatusLabel(saleResult.recipientClient.status)} :{" "}
                {saleResult.recipientClient.nomComplet}
              </a>
            )}
          </div>

          <div className={styles.downloadActions}>
            <button
              type="button"
              onClick={() =>
                downloadBase64Pdf(
                  saleResult.giftcardPdf.fileName,
                  saleResult.giftcardPdf.base64,
                )
              }
            >
              Télécharger la carte cadeau
            </button>
            <button
              type="button"
              onClick={() =>
                downloadBase64Pdf(
                  saleResult.invoicePdf.fileName,
                  saleResult.invoicePdf.base64,
                )
              }
            >
              Télécharger la facture
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
