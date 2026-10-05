"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  AdminGiftcardHistoryItem,
  AdminGiftcardHistoryUsage,
} from "@/lib/db/adminGiftcards";
import styles from "./page.module.scss";

type ClientSearchItem = {
  id: number;
  nomComplet: string;
};

type ReassignmentAction = {
  giftcardId: string;
  role: "buyer" | "recipient";
  sourceClientId: number | null;
};

type GiftcardHistoryPageClientProps = {
  giftcards: AdminGiftcardHistoryItem[];
  loadError?: string;
};

const SEARCH_DEBOUNCE_MS = 250;
const EURO_FORMATTER = new Intl.NumberFormat("fr-FR", {
  maximumFractionDigits: 0,
});

function formatDate(value: string): string {
  const parsed = new Date(`${value}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("fr-FR").format(parsed);
}

function formatAmount(current: number, total: number): string {
  return `${EURO_FORMATTER.format(current)}/${EURO_FORMATTER.format(total)} €`;
}

function formatEur(value: number): string {
  return `${EURO_FORMATTER.format(value)} €`;
}

function isGiftcardExpiredWithBalance(
  dateExpiration: string,
  amountLeft: number,
): boolean {
  if (amountLeft <= 0) return false;

  const expirationDate = new Date(`${dateExpiration}T12:00:00`);
  if (Number.isNaN(expirationDate.getTime())) return false;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  expirationDate.setHours(0, 0, 0, 0);

  return expirationDate < today;
}

function getGiftcardAmountClass(
  amountLeft: number,
  montantConsomme: number,
): string {
  if (amountLeft <= 0) return styles.giftcardAmountConsumed;
  if (montantConsomme <= 0) return styles.giftcardAmountUnused;
  return styles.giftcardAmountPartiallyConsumed;
}

function normalizeOptionalText(
  value: string | null | undefined,
): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized || null;
}

function formatPersonName(
  firstName: string | null | undefined,
  lastName: string | null | undefined,
): string {
  return (
    normalizeOptionalText([firstName, lastName].filter(Boolean).join(" ")) ??
    "Nom non renseigné"
  );
}

function formatUsages(usages: AdminGiftcardHistoryUsage[]): string {
  return usages
    .map(
      (usage) =>
        `${formatDate(usage.massageDate)} - ${formatEur(usage.montantConsomme)}`,
    )
    .join(", ");
}

function ClientReference({
  historicalName,
  assignedClientId,
  assignedClientName,
}: {
  historicalName: string;
  assignedClientId: number | null;
  assignedClientName: string | null;
}) {
  const currentName = normalizeOptionalText(assignedClientName);
  if (!assignedClientId || !currentName) {
    return historicalName;
  }

  if (historicalName === currentName) {
    return (
      <a
        href={`/admin/clients?clientId=${assignedClientId}`}
        target="_blank"
        rel="noreferrer"
      >
        {currentName}
      </a>
    );
  }

  return (
    <>
      {historicalName} <span className={styles.reassignmentArrow}>→</span>{" "}
      <span className={styles.reassignedTo}>réattribué à </span>
      <a
        href={`/admin/clients?clientId=${assignedClientId}`}
        target="_blank"
        rel="noreferrer"
      >
        {currentName}
      </a>
    </>
  );
}

export default function GiftcardHistoryPageClient({
  giftcards,
  loadError,
}: GiftcardHistoryPageClientProps) {
  const router = useRouter();
  const [reassignmentAction, setReassignmentAction] =
    useState<ReassignmentAction | null>(null);
  const [targetQuery, setTargetQuery] = useState("");
  const [targetResults, setTargetResults] = useState<ClientSearchItem[]>([]);
  const [targetLoading, setTargetLoading] = useState(false);
  const [targetError, setTargetError] = useState<string | null>(null);
  const [targetClient, setTargetClient] = useState<ClientSearchItem | null>(
    null,
  );
  const [submitState, setSubmitState] = useState<
    "idle" | "submitting" | "error"
  >("idle");
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const normalizedTargetQuery = useMemo(
    () => targetQuery.replace(/\s+/g, " ").trim(),
    [targetQuery],
  );

  useEffect(() => {
    if (!reassignmentAction || !normalizedTargetQuery) {
      setTargetResults([]);
      setTargetError(null);
      setTargetLoading(false);
      return;
    }

    let cancelled = false;
    const timeoutId = window.setTimeout(async () => {
      try {
        setTargetLoading(true);
        setTargetError(null);
        const response = await fetch(
          `/api/admin/clients/search?q=${encodeURIComponent(normalizedTargetQuery)}`,
          { cache: "no-store" },
        );
        const data = (await response.json()) as {
          ok: boolean;
          results?: ClientSearchItem[];
          error?: string;
        };
        if (!response.ok || !data.ok) {
          throw new Error(data.error || `HTTP ${response.status}`);
        }
        if (cancelled) return;

        const seen = new Set<number>();
        setTargetResults(
          (data.results ?? []).filter((item) => {
            if (
              (reassignmentAction.sourceClientId !== null &&
                item.id === reassignmentAction.sourceClientId) ||
              seen.has(item.id)
            ) {
              return false;
            }
            seen.add(item.id);
            return true;
          }),
        );
      } catch (error: unknown) {
        if (cancelled) return;
        setTargetResults([]);
        setTargetError(
          error instanceof Error ? error.message : "Erreur de recherche",
        );
      } finally {
        if (!cancelled) setTargetLoading(false);
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [normalizedTargetQuery, reassignmentAction]);

  function openReassignment(
    giftcard: AdminGiftcardHistoryItem,
    role: "buyer" | "recipient",
  ) {
    const sourceClientId =
      role === "buyer" ? giftcard.buyerClientId : giftcard.recipientClientId;
    setReassignmentAction({
      giftcardId: giftcard.id,
      role,
      sourceClientId,
    });
    setTargetQuery("");
    setTargetResults([]);
    setTargetClient(null);
    setTargetError(null);
    setSubmitState("idle");
    setActionMessage(null);
    setSuccessMessage(null);
  }

  function closeReassignment() {
    setReassignmentAction(null);
    setTargetQuery("");
    setTargetResults([]);
    setTargetClient(null);
    setTargetError(null);
    setSubmitState("idle");
    setActionMessage(null);
  }

  function formatInvoiceMessage(status: unknown): string {
    switch (status) {
      case "updated":
        return " Le rattachement livre_recettes.client_id a aussi été mis à jour (sans toucher au éléments comptables du livre des recettes.";
      case "already_target":
        return " Le rattachement livre_recettes.client_id pointait déjà vers cette fiche.";
      case "conflict_existing":
        return " Attention : le rattachement à livre_recettes.client_id pointait vers une autre fiche et n'a pas été modifiée.";
      case "missing":
        return " Attention : la facture liée dans livre_recettes est introuvable et n'a pas été modifiée.";
      default:
        return "";
    }
  }

  async function submitReassignment() {
    if (!reassignmentAction || !targetClient) return;

    try {
      setSubmitState("submitting");
      setActionMessage(null);
      setSuccessMessage(null);

      const endpoint = reassignmentAction.sourceClientId
        ? `/api/admin/clients/${reassignmentAction.sourceClientId}/giftcards/${encodeURIComponent(reassignmentAction.giftcardId)}/reassign`
        : `/api/admin/giftcards/${encodeURIComponent(reassignmentAction.giftcardId)}/assign`;
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetClientId: targetClient.id,
          role: reassignmentAction.role,
        }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        error?: string;
        result?: { invoiceClientStatus?: string };
      };
      if (!response.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${response.status}`);
      }

      const roleLabel =
        reassignmentAction.role === "buyer" ? "L'acheteur" : "Le bénéficiaire";
      setSuccessMessage(
        `${roleLabel} a été ${
          reassignmentAction.sourceClientId ? "réattribué" : "attribué"
        } à ${targetClient.nomComplet}.${formatInvoiceMessage(
          data.result?.invoiceClientStatus,
        )}`,
      );
      closeReassignment();
      router.refresh();
    } catch (error: unknown) {
      setSubmitState("error");
      setActionMessage(
        error instanceof Error ? error.message : "Réattribution impossible",
      );
    }
  }

  const selectedGiftcard = reassignmentAction
    ? (giftcards.find(
        (giftcard) => giftcard.id === reassignmentAction.giftcardId,
      ) ?? null)
    : null;

  return (
    <main className={styles.page}>
      <section className={styles.panel}>
        <header className={styles.header}>
          <p className={styles.kicker}>Suivi des cartes cadeau</p>
          <h1>Historique CC</h1>
          <p>
            {giftcards.length} carte{giftcards.length > 1 ? "s" : ""} cadeau, de
            la plus récente à la plus ancienne.
          </p>
        </header>

        {loadError && <p className={styles.error}>{loadError}</p>}
        {successMessage && (
          <p className={styles.successMessage}>{successMessage}</p>
        )}

        {reassignmentAction && selectedGiftcard && (
          <section className={styles.reassignmentPanel}>
            <h2>
              {reassignmentAction.sourceClientId ? "Réattribuer" : "Attribuer"}{" "}
              {reassignmentAction.role === "buyer"
                ? "l'acheteur"
                : "le bénéficiaire"}
            </h2>
            <p>
              Carte cadeau <strong>CC {selectedGiftcard.id}</strong>. Seul le
              lien vers la fiche client sera corrigé ; les informations
              historiques de la carte resteront inchangées.
            </p>

            <label className={styles.label} htmlFor="giftcard-target-search">
              Rechercher la fiche cible
            </label>
            <input
              id="giftcard-target-search"
              className={styles.searchInput}
              type="search"
              autoComplete="off"
              placeholder="Ex: Agnès Varda"
              value={targetQuery}
              onChange={(event) => {
                setTargetQuery(event.target.value);
                setTargetClient(null);
                setActionMessage(null);
              }}
            />
            {targetLoading && (
              <p className={styles.info}>Recherche en cours...</p>
            )}
            {targetError && <p className={styles.error}>{targetError}</p>}
            {normalizedTargetQuery &&
              !targetLoading &&
              targetResults.length === 0 &&
              !targetError && (
                <p className={styles.info}>Aucune autre fiche trouvée.</p>
              )}

            <div className={styles.targetResults}>
              {targetResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`${styles.targetButton} ${
                    targetClient?.id === item.id
                      ? styles.targetButtonSelected
                      : ""
                  }`}
                  onClick={() => {
                    setTargetClient(item);
                    setTargetQuery(item.nomComplet);
                    setActionMessage(null);
                  }}
                >
                  {item.nomComplet} <span>ID #{item.id}</span>
                </button>
              ))}
            </div>

            {targetClient && (
              <p className={styles.targetSelection}>
                Fiche cible : <strong>{targetClient.nomComplet}</strong> (ID #
                {targetClient.id})
              </p>
            )}
            {actionMessage && <p className={styles.error}>{actionMessage}</p>}
            <div className={styles.actionRow}>
              <button
                type="button"
                className={styles.secondaryButton}
                disabled={submitState === "submitting"}
                onClick={closeReassignment}
              >
                Annuler
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                disabled={!targetClient || submitState === "submitting"}
                onClick={() => void submitReassignment()}
              >
                {submitState === "submitting"
                  ? "Réattribution en cours..."
                  : "Confirmer la réattribution"}
              </button>
            </div>
          </section>
        )}

        {!loadError && giftcards.length === 0 && (
          <p className={styles.emptyState}>Aucune carte cadeau enregistrée.</p>
        )}

        {giftcards.length > 0 && (
          <div className={styles.giftcardList}>
            {giftcards.map((giftcard) => {
              const buyerName = formatPersonName(
                giftcard.buyerFirstName,
                giftcard.buyerName,
              );
              const recipientName = formatPersonName(
                giftcard.recipientFirstName,
                giftcard.recipientName,
              );
              const giftcardStatusClass =
                giftcard.amountLeft <= 0
                  ? styles.giftcardCardConsumed
                  : giftcard.montantConsomme <= 0
                    ? styles.giftcardCardUnused
                    : styles.giftcardCardPartiallyConsumed;
              const hasExpiredBalance = isGiftcardExpiredWithBalance(
                giftcard.dateExpiration,
                giftcard.amountLeft,
              );
              const giftcardAmountClass = getGiftcardAmountClass(
                giftcard.amountLeft,
                giftcard.montantConsomme,
              );

              return (
                <article
                  key={giftcard.id}
                  className={`${styles.giftcardCard} ${giftcardStatusClass}`}
                >
                  <p className={styles.giftcardTitle}>
                    <strong>CC {giftcard.id} :</strong> {giftcard.quantity} x{" "}
                    {giftcard.title}
                  </p>
                  {giftcard.lastErrorCode !== null && (
                    <p>
                      <strong>Erreur :</strong> {giftcard.lastErrorCode}
                    </p>
                  )}
                  <p>
                    <strong>Acheteur :</strong>{" "}
                    <ClientReference
                      historicalName={buyerName}
                      assignedClientId={giftcard.buyerClientId}
                      assignedClientName={giftcard.buyerAssignedClientName}
                    />
                    <button
                      type="button"
                      className={styles.inlineButton}
                      onClick={() => openReassignment(giftcard, "buyer")}
                    >
                      {giftcard.buyerClientId
                        ? "Réattribuer l'acheteur"
                        : "Attribuer à une fiche client"}
                    </button>
                  </p>
                  <p>
                    <strong>Bénéficiaire :</strong>{" "}
                    <ClientReference
                      historicalName={recipientName}
                      assignedClientId={giftcard.recipientClientId}
                      assignedClientName={giftcard.recipientAssignedClientName}
                    />
                    <button
                      type="button"
                      className={styles.inlineButton}
                      onClick={() => openReassignment(giftcard, "recipient")}
                    >
                      {giftcard.recipientClientId
                        ? "Réattribuer le bénéficiaire"
                        : "Attribuer à une fiche client"}
                    </button>
                  </p>
                  <p
                    className={
                      hasExpiredBalance
                        ? styles.expirationExpired
                        : giftcard.amountLeft > 0
                          ? styles.expirationValid
                          : undefined
                    }
                  >
                    <strong>Expire le :</strong>{" "}
                    {formatDate(giftcard.dateExpiration)}
                  </p>
                  <p className={giftcardAmountClass}>
                    <strong>Montant consommé :</strong>{" "}
                    {formatAmount(
                      giftcard.montantConsomme,
                      giftcard.montantTotal,
                    )}
                    {giftcard.amountLeft !== 0 && (
                      <>
                        {" "}
                        (Reste {EURO_FORMATTER.format(giftcard.amountLeft)} €)
                      </>
                    )}
                  </p>
                  {giftcard.massagesRealises.length > 0 && (
                    <p>
                      <strong>Massages réalisés :</strong>{" "}
                      {formatUsages(giftcard.massagesRealises)}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
