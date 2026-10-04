"use client";

import { Fragment, type FormEvent, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import styles from "./page.module.scss";

type ClientSearchItem = {
  id: number;
  nomComplet: string;
  matchedGiftcardId?: string | null;
  searchKind?: "name" | "giftcard";
};

type ClientProfileMassage = {
  ingestionId: number;
  eventStartDate: string | null;
  eventKind: string | null;
  giftcardId: string | null;
  massageDurationRaw: string | null;
  massageTitle: string | null;
  eventNotes: string | null;
};

type ClientGiftcardUsage = {
  massageDate: string;
  montantConsomme: number;
};

type ClientProfileGiftcard = {
  id: string;
  title: string;
  lastErrorCode: string | null;
  quantity: number;
  message: string | null;
  buyerFirstName: string | null;
  buyerName: string | null;
  buyerClientId: number | null;
  recipientFirstName: string | null;
  recipientName: string | null;
  recipientClientId: number | null;
  dateCreation: string;
  dateExpiration: string;
  amountLeft: number;
  montantConsomme: number;
  montantTotal: number;
  isBuyer: boolean;
  isRecipient: boolean;
  massagesRealises: ClientGiftcardUsage[];
};

type ClientProfile = {
  client: {
    id: number;
    nomComplet: string;
    notesPerso: string | null;
    adressePostale: string | null;
    mergedIntoClientId: number | null;
  };
  massages: ClientProfileMassage[];
  giftcards: ClientProfileGiftcard[];
};

type KnownClientRelation = {
  clientId: number | null;
  name: string;
};

type ManagementAction =
  | { kind: "merge" }
  | {
      kind: "giftcard";
      giftcardId: string;
      role: "buyer" | "recipient";
      isUnlinked?: boolean;
    }
  | { kind: "massage"; ingestionId: number };

type ClientMergePreview = {
  sourceClient: { id: number; nomComplet: string };
  targetClient: { id: number; nomComplet: string };
  giftcardBuyerCount: number;
  giftcardRecipientCount: number;
  livreRecettesCount: number;
  calendarIngestionCount: number;
  sourceNotesWillBePreserved: boolean;
  sourceAddressWillBeCopied: boolean;
};

const SEARCH_DEBOUNCE_MS = 250;
const EURO_FORMATTER = new Intl.NumberFormat("fr-FR", {
  maximumFractionDigits: 0,
});

function formatDate(value: string | null): string {
  if (!value) return "Date inconnue";

  const parsed = new Date(`${value}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("fr-FR").format(parsed);
}

function formatGiftcardAmount(current: number, total: number): string {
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

function parsePositiveInt(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

function parseOptionalGiftcardId(value: string | null): string | null {
  if (!value) return null;
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized ? normalized : null;
}

function normalizeOptionalText(
  value: string | null | undefined,
): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized ? normalized : null;
}

function formatPersonName(
  firstName: string | null | undefined,
  lastName: string | null | undefined,
): string | null {
  return normalizeOptionalText([firstName, lastName].filter(Boolean).join(" "));
}

function normalizePersonName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function buildRelationKey(person: KnownClientRelation): string {
  if (person.clientId) {
    return `id:${person.clientId}`;
  }
  return `name:${normalizePersonName(person.name)}`;
}

function collectKnownClientRelations(profile: ClientProfile | null): {
  cadeauxRecusDe: KnownClientRelation[];
  cadeauxOffertsA: KnownClientRelation[];
} {
  if (!profile) {
    return {
      cadeauxRecusDe: [],
      cadeauxOffertsA: [],
    };
  }

  const currentClientId = profile.client.id;
  const currentClientName = normalizePersonName(profile.client.nomComplet);

  function shouldSkipPerson(person: KnownClientRelation): boolean {
    if (person.clientId && person.clientId === currentClientId) {
      return true;
    }
    return normalizePersonName(person.name) === currentClientName;
  }

  function dedupePeople(people: KnownClientRelation[]): KnownClientRelation[] {
    const seen = new Set<string>();
    const deduped: KnownClientRelation[] = [];

    for (const person of people) {
      if (shouldSkipPerson(person)) continue;

      const key = buildRelationKey(person);
      if (seen.has(key)) continue;

      seen.add(key);
      deduped.push(person);
    }

    return deduped;
  }

  const cadeauxRecusDe = dedupePeople(
    profile.giftcards
      .filter((giftcard) => giftcard.isRecipient)
      .map((giftcard) => {
        const name = formatPersonName(
          giftcard.buyerFirstName,
          giftcard.buyerName,
        );
        if (!name) return null;

        return {
          clientId: giftcard.buyerClientId,
          name,
        } satisfies KnownClientRelation;
      })
      .filter((person): person is KnownClientRelation => person !== null),
  );

  const cadeauxOffertsA = dedupePeople(
    profile.giftcards
      .filter((giftcard) => giftcard.isBuyer)
      .map((giftcard) => {
        const name = formatPersonName(
          giftcard.recipientFirstName,
          giftcard.recipientName,
        );
        if (!name) return null;

        return {
          clientId: giftcard.recipientClientId,
          name,
        } satisfies KnownClientRelation;
      })
      .filter((person): person is KnownClientRelation => person !== null),
  );

  return {
    cadeauxRecusDe,
    cadeauxOffertsA,
  };
}

export default function AdminClientsPageClient() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const clientIdFromUrl = useMemo(
    () => parsePositiveInt(searchParams.get("clientId")),
    [searchParams],
  );
  const giftcardIdFromUrl = useMemo(
    () => parseOptionalGiftcardId(searchParams.get("giftcardId")),
    [searchParams],
  );

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ClientSearchItem[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isCreateClientFormOpen, setIsCreateClientFormOpen] = useState(false);
  const [newClientFirstName, setNewClientFirstName] = useState("");
  const [newClientLastName, setNewClientLastName] = useState("");
  const [createClientState, setCreateClientState] = useState<
    "idle" | "submitting" | "error"
  >("idle");
  const [createClientMessage, setCreateClientMessage] = useState<string | null>(
    null,
  );

  const [selectedClientId, setSelectedClientId] = useState<number | null>(null);
  const [highlightedGiftcardId, setHighlightedGiftcardId] = useState<
    string | null
  >(null);
  const [profile, setProfile] = useState<ClientProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileReloadKey, setProfileReloadKey] = useState(0);

  const [notesDraft, setNotesDraft] = useState("");
  const [notesSaveState, setNotesSaveState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [notesSaveMessage, setNotesSaveMessage] = useState<string | null>(null);

  const [managementAction, setManagementAction] =
    useState<ManagementAction | null>(null);
  const [targetQuery, setTargetQuery] = useState("");
  const [targetResults, setTargetResults] = useState<ClientSearchItem[]>([]);
  const [targetLoading, setTargetLoading] = useState(false);
  const [targetError, setTargetError] = useState<string | null>(null);
  const [targetClient, setTargetClient] = useState<ClientSearchItem | null>(
    null,
  );
  const [mergePreview, setMergePreview] = useState<ClientMergePreview | null>(
    null,
  );
  const [mergeNote, setMergeNote] = useState("");
  const [managementState, setManagementState] = useState<
    "idle" | "loading" | "submitting" | "error"
  >("idle");
  const [managementMessage, setManagementMessage] = useState<string | null>(
    null,
  );
  const [managementSuccess, setManagementSuccess] = useState<string | null>(
    null,
  );

  const normalizedQuery = useMemo(
    () => query.replace(/\s+/g, " ").trim(),
    [query],
  );

  const normalizedTargetQuery = useMemo(
    () => targetQuery.replace(/\s+/g, " ").trim(),
    [targetQuery],
  );

  const knownClientRelations = useMemo(
    () => collectKnownClientRelations(profile),
    [profile],
  );

  function updateClientUrl(clientId: number, giftcardId?: string | null) {
    const params = new URLSearchParams();
    params.set("clientId", String(clientId));
    if (giftcardId) {
      params.set("giftcardId", giftcardId);
    }
    router.push(`${pathname}?${params.toString()}`);
  }

  async function onCreateClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    try {
      setCreateClientState("submitting");
      setCreateClientMessage(null);

      const response = await fetch("/api/admin/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: newClientFirstName,
          lastName: newClientLastName,
        }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        error?: string;
        client?: { id: number; nomComplet: string };
      };

      if (!response.ok || !data.ok || !data.client) {
        throw new Error(data.error || `HTTP ${response.status}`);
      }

      setNewClientFirstName("");
      setNewClientLastName("");
      setIsCreateClientFormOpen(false);
      setCreateClientState("idle");
      setQuery("");
      setResults([]);
      setSelectedClientId(data.client.id);
      setHighlightedGiftcardId(null);
      updateClientUrl(data.client.id);
    } catch (error: unknown) {
      setCreateClientState("error");
      setCreateClientMessage(
        error instanceof Error ? error.message : "Création impossible",
      );
    }
  }

  useEffect(() => {
    if (!normalizedQuery) {
      setResults([]);
      setHighlightedGiftcardId(giftcardIdFromUrl);
      setSearchError(null);
      setSearchLoading(false);
      setSelectedClientId(clientIdFromUrl);
      return;
    }

    let cancelled = false;
    const timeoutId = window.setTimeout(async () => {
      try {
        setSearchLoading(true);
        setSearchError(null);

        const response = await fetch(
          `/api/admin/clients/search?q=${encodeURIComponent(normalizedQuery)}`,
          { cache: "no-store" },
        );

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const data = (await response.json()) as {
          ok: boolean;
          results?: ClientSearchItem[];
          error?: string;
        };

        if (!data.ok) {
          throw new Error(data.error || "Recherche impossible");
        }

        if (cancelled) return;

        const nextResults = Array.isArray(data.results) ? data.results : [];
        setResults(nextResults);
        if (nextResults.length === 0) {
          setSelectedClientId(null);
          setHighlightedGiftcardId(null);
          return;
        }

        setSelectedClientId((current) => {
          const matchedCurrentResult = current
            ? (nextResults.find((item) => item.id === current) ?? null)
            : null;

          const activeResult = matchedCurrentResult ?? nextResults[0];
          setHighlightedGiftcardId(
            activeResult.searchKind === "giftcard" &&
              activeResult.matchedGiftcardId
              ? activeResult.matchedGiftcardId
              : null,
          );

          return activeResult.id;
        });
      } catch (error: unknown) {
        if (cancelled) return;

        const message =
          error instanceof Error ? error.message : "Erreur de recherche";
        setResults([]);
        setSelectedClientId(null);
        setHighlightedGiftcardId(null);
        setSearchError(message);
      } finally {
        if (!cancelled) {
          setSearchLoading(false);
        }
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [clientIdFromUrl, giftcardIdFromUrl, normalizedQuery]);

  useEffect(() => {
    if (!selectedClientId) {
      setProfile(null);
      setProfileLoading(false);
      setProfileError(null);
      setNotesDraft("");
      setNotesSaveState("idle");
      setNotesSaveMessage(null);
      setHighlightedGiftcardId(null);
      return;
    }

    let cancelled = false;

    async function loadProfile() {
      try {
        setProfileLoading(true);
        setProfileError(null);

        const response = await fetch(
          `/api/admin/clients/${selectedClientId}/profile`,
          {
            cache: "no-store",
          },
        );
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const data = (await response.json()) as {
          ok: boolean;
          profile?: ClientProfile;
          error?: string;
        };
        if (!data.ok || !data.profile) {
          throw new Error(data.error || "Profil introuvable");
        }

        if (cancelled) return;

        if (data.profile.client.mergedIntoClientId) {
          const targetId = data.profile.client.mergedIntoClientId;
          setQuery("");
          setSelectedClientId(targetId);
          setHighlightedGiftcardId(null);
          router.replace(`${pathname}?clientId=${targetId}`);
          return;
        }

        setProfile(data.profile);
        setNotesDraft(data.profile.client.notesPerso ?? "");
        setNotesSaveState("idle");
        setNotesSaveMessage(null);
      } catch (error: unknown) {
        if (cancelled) return;
        const message =
          error instanceof Error ? error.message : "Erreur de chargement";
        setProfile(null);
        setNotesDraft("");
        setProfileError(message);
      } finally {
        if (!cancelled) {
          setProfileLoading(false);
        }
      }
    }

    void loadProfile();

    return () => {
      cancelled = true;
    };
  }, [pathname, profileReloadKey, router, selectedClientId]);

  useEffect(() => {
    if (!managementAction || !normalizedTargetQuery) {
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
        const nextResults = (data.results ?? []).filter((item) => {
          if (
            ((managementAction.kind !== "giftcard" ||
              !managementAction.isUnlinked) &&
              item.id === selectedClientId) ||
            seen.has(item.id)
          ) {
            return false;
          }
          seen.add(item.id);
          return true;
        });
        setTargetResults(nextResults);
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
  }, [managementAction, normalizedTargetQuery, selectedClientId]);

  useEffect(() => {
    if (
      managementAction?.kind !== "merge" ||
      !selectedClientId ||
      !targetClient
    ) {
      setMergePreview(null);
      return;
    }

    let cancelled = false;
    const targetClientId = targetClient.id;
    async function loadMergePreview() {
      try {
        setManagementState("loading");
        setManagementMessage(null);
        const response = await fetch(
          `/api/admin/clients/${selectedClientId}/merge-preview?targetClientId=${targetClientId}`,
          { cache: "no-store" },
        );
        const data = (await response.json()) as {
          ok: boolean;
          preview?: ClientMergePreview;
          error?: string;
        };
        if (!response.ok || !data.ok || !data.preview) {
          throw new Error(data.error || `HTTP ${response.status}`);
        }
        if (cancelled) return;
        setMergePreview(data.preview);
        setManagementState("idle");
      } catch (error: unknown) {
        if (cancelled) return;
        setMergePreview(null);
        setManagementState("error");
        setManagementMessage(
          error instanceof Error ? error.message : "Aperçu impossible",
        );
      }
    }

    void loadMergePreview();
    return () => {
      cancelled = true;
    };
  }, [managementAction, selectedClientId, targetClient]);

  const canSaveNotes = Boolean(profile) && notesSaveState !== "saving";

  async function onSaveNotes() {
    if (!profile || !selectedClientId) return;

    try {
      setNotesSaveState("saving");
      setNotesSaveMessage(null);

      const response = await fetch(
        `/api/admin/clients/${selectedClientId}/notes`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            notesPerso: notesDraft,
          }),
        },
      );

      const data = (await response.json()) as {
        ok: boolean;
        error?: string;
        client?: { id: number; notesPerso: string | null };
      };

      if (!response.ok || !data.ok || !data.client) {
        throw new Error(data.error || `HTTP ${response.status}`);
      }

      setProfile((current) => {
        if (!current) return current;
        return {
          ...current,
          client: {
            ...current.client,
            notesPerso: data.client?.notesPerso ?? null,
          },
        };
      });
      setNotesDraft(data.client.notesPerso ?? "");
      setNotesSaveState("saved");
      setNotesSaveMessage("Notes enregistrées.");
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Erreur de sauvegarde";
      setNotesSaveState("error");
      setNotesSaveMessage(message);
    }
  }

  function openManagementAction(action: ManagementAction) {
    setManagementAction(action);
    setTargetQuery("");
    setTargetResults([]);
    setTargetClient(null);
    setTargetError(null);
    setMergePreview(null);
    setMergeNote("");
    setManagementState("idle");
    setManagementMessage(null);
    setManagementSuccess(null);
  }

  function closeManagementAction() {
    setManagementAction(null);
    setTargetQuery("");
    setTargetResults([]);
    setTargetClient(null);
    setTargetError(null);
    setMergePreview(null);
    setMergeNote("");
    setManagementState("idle");
    setManagementMessage(null);
  }

  function getManagementActionLabel(action: ManagementAction): string {
    if (action.kind === "merge") return "Fusionner cette fiche";
    if (action.kind === "massage") return "Réattribuer cette réservation";
    if (action.isUnlinked) return "Attribuer à une fiche client";
    return action.role === "buyer"
      ? "Réattribuer l'acheteur"
      : "Réattribuer le bénéficiaire";
  }

  function formatInvoiceReassignmentMessage(status: unknown): string {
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

  async function submitManagementAction() {
    if (!managementAction || !selectedClientId || !targetClient) return;
    if (managementAction.kind === "merge" && !mergePreview) return;

    try {
      setManagementState("submitting");
      setManagementMessage(null);
      setManagementSuccess(null);

      let endpoint = "";
      let body: Record<string, unknown> = {
        targetClientId: targetClient.id,
      };

      if (managementAction.kind === "merge") {
        endpoint = `/api/admin/clients/${selectedClientId}/merge`;
        body = { ...body, note: mergeNote };
      } else if (managementAction.kind === "giftcard") {
        endpoint = managementAction.isUnlinked
          ? `/api/admin/giftcards/${encodeURIComponent(managementAction.giftcardId)}/assign`
          : `/api/admin/clients/${selectedClientId}/giftcards/${encodeURIComponent(managementAction.giftcardId)}/reassign`;
        body = { ...body, role: managementAction.role };
      } else {
        endpoint = `/api/admin/clients/${selectedClientId}/massages/${managementAction.ingestionId}/reassign`;
      }

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as {
        ok: boolean;
        error?: string;
        result?: {
          targetClient?: { id: number; nomComplet: string };
          invoiceClientStatus?: string;
        };
      };
      if (!response.ok || !data.ok || !data.result) {
        throw new Error(data.error || `HTTP ${response.status}`);
      }

      if (managementAction.kind === "merge") {
        const mergedTarget = data.result.targetClient ?? targetClient;
        setManagementSuccess(
          `La fiche a été fusionnée avec ${mergedTarget.nomComplet}.`,
        );
        closeManagementAction();
        setQuery("");
        setSelectedClientId(mergedTarget.id);
        setHighlightedGiftcardId(null);
        updateClientUrl(mergedTarget.id);
        return;
      }

      const actionLabel = getManagementActionLabel(managementAction);
      setManagementSuccess(
        `${actionLabel} effectué.${formatInvoiceReassignmentMessage(data.result.invoiceClientStatus)}`,
      );
      closeManagementAction();
      setProfileReloadKey((value) => value + 1);
    } catch (error: unknown) {
      setManagementState("error");
      setManagementMessage(
        error instanceof Error ? error.message : "Correction impossible",
      );
    }
  }

  function renderKnownPeopleLine(label: string, people: KnownClientRelation[]) {
    if (people.length === 0) return null;

    return (
      <p className={styles.relationshipLine}>
        <strong>{label} :</strong>{" "}
        {people.map((person, index) => (
          <Fragment key={`${person.clientId ?? "name"}-${person.name}`}>
            {index > 0 ? ", " : null}
            {person.clientId ? (
              <a
                href={`/admin/clients?clientId=${person.clientId}`}
                target="_blank"
                rel="noreferrer"
                className={styles.relationshipLink}
              >
                {person.name}
              </a>
            ) : (
              person.name
            )}
          </Fragment>
        ))}
        .
      </p>
    );
  }

  return (
    <main className={styles.page}>
      <div className={styles.sidebar}>
        <section className={styles.createPanel}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => {
              setIsCreateClientFormOpen((current) => !current);
              setCreateClientMessage(null);
              setCreateClientState("idle");
            }}
          >
            Créer un nouveau client
          </button>

          {isCreateClientFormOpen && (
            <form className={styles.createClientForm} onSubmit={onCreateClient}>
              <label className={styles.label} htmlFor="new-client-first-name">
                Prénom
              </label>
              <input
                id="new-client-first-name"
                className={styles.searchInput}
                type="text"
                autoComplete="given-name"
                value={newClientFirstName}
                onChange={(event) => setNewClientFirstName(event.target.value)}
                required
              />
              <label className={styles.label} htmlFor="new-client-last-name">
                Nom
              </label>
              <input
                id="new-client-last-name"
                className={styles.searchInput}
                type="text"
                autoComplete="family-name"
                value={newClientLastName}
                onChange={(event) => setNewClientLastName(event.target.value)}
                required
              />
              <div className={styles.notesActions}>
                <button
                  type="submit"
                  className={styles.saveButton}
                  disabled={createClientState === "submitting"}
                >
                  {createClientState === "submitting"
                    ? "Création en cours..."
                    : "Créer le client"}
                </button>
                {createClientMessage && (
                  <span className={styles.errorInline}>
                    {createClientMessage}
                  </span>
                )}
              </div>
            </form>
          )}
        </section>

        <section className={styles.searchPanel}>
          <h1 className={styles.title}>Recherche client</h1>
          <input
            id="client-search"
            className={styles.searchInput}
            type="search"
            inputMode="search"
            autoComplete="off"
            placeholder="Ex: Agnès Varda ou 260422.2"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />

          {searchLoading && (
            <p className={styles.info}>Recherche en cours...</p>
          )}
          {searchError && <p className={styles.error}>{searchError}</p>}

          {!searchLoading &&
            normalizedQuery &&
            results.length === 0 &&
            !searchError && <p className={styles.info}>Aucun résultat.</p>}

          <div className={styles.resultsList}>
            {results.map((item, index) => {
              const selected = item.id === selectedClientId;
              return (
                <button
                  key={`${item.id}-${item.searchKind ?? "name"}-${item.matchedGiftcardId ?? "none"}-${index}`}
                  type="button"
                  className={`${styles.resultButton} ${
                    selected ? styles.resultButtonSelected : ""
                  }`}
                  onClick={() => {
                    setSelectedClientId(item.id);
                    const nextGiftcardId =
                      item.searchKind === "giftcard" && item.matchedGiftcardId
                        ? item.matchedGiftcardId
                        : null;
                    setHighlightedGiftcardId(nextGiftcardId);
                    updateClientUrl(item.id, nextGiftcardId);
                  }}
                >
                  <span className={styles.resultName}>{item.nomComplet}</span>
                  {item.searchKind === "giftcard" && item.matchedGiftcardId ? (
                    <span className={styles.resultMeta}>
                      Carte #{item.matchedGiftcardId} - ID #{item.id}
                    </span>
                  ) : (
                    <span className={styles.resultMeta}>ID #{item.id}</span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      <section className={styles.profilePanel}>
        {!selectedClientId && (
          <p className={styles.info}>
            Sélectionnez un client pour afficher sa fiche.
          </p>
        )}

        {profileLoading && (
          <p className={styles.info}>Chargement du profil...</p>
        )}
        {profileError && <p className={styles.error}>{profileError}</p>}

        {profile && !profileLoading && !profileError && (
          <div className={styles.profileContent}>
            <header className={styles.profileHeader}>
              <h2>{profile.client.nomComplet}</h2>
              <span>ID client #{profile.client.id}</span>
              {renderKnownPeopleLine(
                "Cadeaux reçus de",
                knownClientRelations.cadeauxRecusDe,
              )}
              {renderKnownPeopleLine(
                "Cadeaux offerts à",
                knownClientRelations.cadeauxOffertsA,
              )}
              {profile.client.adressePostale && (
                <span>Adresse: {profile.client.adressePostale}</span>
              )}
            </header>

            <div className={styles.block}>
              <h3>Corriger une association</h3>
              <p className={styles.managementIntro}>
                Utilisez la fusion pour un doublon. Pour une erreur isolée,
                réattribuez directement la carte cadeau ou la réservation
                concernée.
              </p>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => openManagementAction({ kind: "merge" })}
              >
                Fusionner cette fiche avec une autre
              </button>
              {managementSuccess && (
                <p className={styles.successInline}>{managementSuccess}</p>
              )}

              {managementAction && (
                <div className={styles.managementForm}>
                  <h4>{getManagementActionLabel(managementAction)}</h4>
                  <p className={styles.info}>
                    {managementAction.kind === "merge"
                      ? "Toutes les associations de cette fiche seront déplacées vers la fiche cible. Les noms, factures, PDFs et événements historiques ne seront pas réécrits."
                      : "Sélectionnez la fiche qui doit porter cette association."}
                  </p>

                  <label
                    className={styles.label}
                    htmlFor="client-target-search"
                  >
                    Rechercher la fiche cible
                  </label>
                  <input
                    id="client-target-search"
                    className={styles.searchInput}
                    type="search"
                    autoComplete="off"
                    placeholder="Ex: Agnès Varda"
                    value={targetQuery}
                    onChange={(event) => {
                      setTargetQuery(event.target.value);
                      setTargetClient(null);
                      setMergePreview(null);
                      setManagementMessage(null);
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
                  <div className={styles.targetResultsList}>
                    {targetResults.map((item) => (
                      <button
                        key={`target-${item.id}`}
                        type="button"
                        className={`${styles.targetResultButton} ${
                          targetClient?.id === item.id
                            ? styles.targetResultButtonSelected
                            : ""
                        }`}
                        onClick={() => {
                          setTargetClient(item);
                          setTargetQuery(item.nomComplet);
                          setMergePreview(null);
                          setManagementMessage(null);
                        }}
                      >
                        {item.nomComplet} <span>ID #{item.id}</span>
                      </button>
                    ))}
                  </div>

                  {targetClient && (
                    <p className={styles.targetSelection}>
                      Fiche cible : <strong>{targetClient.nomComplet}</strong>{" "}
                      (ID #{targetClient.id})
                    </p>
                  )}

                  {managementAction.kind === "merge" && targetClient && (
                    <>
                      {managementState === "loading" && (
                        <p className={styles.info}>
                          Préparation de l&apos;aperçu...
                        </p>
                      )}
                      {mergePreview && (
                        <div className={styles.mergePreview}>
                          <p>
                            <strong>Aperçu de la fusion :</strong>
                          </p>
                          <ul>
                            <li>
                              {mergePreview.giftcardBuyerCount} carte(s) cadeau
                              comme acheteur
                            </li>
                            <li>
                              {mergePreview.giftcardRecipientCount} carte(s)
                              cadeau comme bénéficiaire
                            </li>
                            <li>
                              {mergePreview.livreRecettesCount} facture(s) ou
                              ligne(s) de livre de recettes
                            </li>
                            <li>
                              {mergePreview.calendarIngestionCount}{" "}
                              réservation(s) Google Agenda synchronisée(s)
                            </li>
                          </ul>
                          {mergePreview.sourceNotesWillBePreserved && (
                            <p>
                              Les notes de la fiche source seront conservées.
                            </p>
                          )}
                          {mergePreview.sourceAddressWillBeCopied && (
                            <p>
                              L&apos;adresse source sera ajoutée à la fiche
                              cible.
                            </p>
                          )}
                        </div>
                      )}
                      <label className={styles.label} htmlFor="merge-note">
                        Note de fusion facultative
                      </label>
                      <textarea
                        id="merge-note"
                        className={styles.managementTextarea}
                        value={mergeNote}
                        onChange={(event) => setMergeNote(event.target.value)}
                        maxLength={2000}
                        rows={3}
                        placeholder="Ex: faute de frappe lors de la réservation"
                      />
                    </>
                  )}

                  {managementMessage && (
                    <p className={styles.errorInline}>{managementMessage}</p>
                  )}
                  <div className={styles.notesActions}>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      disabled={managementState === "submitting"}
                      onClick={closeManagementAction}
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      className={styles.saveButton}
                      disabled={
                        !targetClient ||
                        managementState === "loading" ||
                        managementState === "submitting" ||
                        (managementAction.kind === "merge" && !mergePreview)
                      }
                      onClick={() => void submitManagementAction()}
                    >
                      {managementState === "submitting"
                        ? "Correction en cours..."
                        : managementAction.kind === "merge"
                          ? "Confirmer la fusion"
                          : "Confirmer la réattribution"}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className={styles.block}>
              <h3>Notes globales</h3>
              <textarea
                className={styles.notesInput}
                value={notesDraft}
                onChange={(event) => {
                  setNotesDraft(event.target.value);
                  if (notesSaveState !== "saving") {
                    setNotesSaveState("idle");
                    setNotesSaveMessage(null);
                  }
                }}
                placeholder="Ajoutez vos notes globales sur ce client..."
                rows={5}
              />
              <div className={styles.notesActions}>
                <button
                  type="button"
                  className={styles.saveButton}
                  disabled={!canSaveNotes}
                  onClick={() => void onSaveNotes()}
                >
                  {notesSaveState === "saving"
                    ? "Enregistrement..."
                    : "Enregistrer"}
                </button>
                {notesSaveMessage && (
                  <span
                    className={
                      notesSaveState === "error"
                        ? styles.errorInline
                        : styles.successInline
                    }
                  >
                    {notesSaveMessage}
                  </span>
                )}
              </div>
            </div>

            <div className={styles.block}>
              <h3>Historique des massages</h3>
              {profile.massages.length === 0 && (
                <p className={styles.info}>Aucun massage trouvé.</p>
              )}
              <div className={styles.stack}>
                {profile.massages.map((massage) => (
                  <article
                    key={massage.ingestionId}
                    className={`${styles.itemCard} ${styles.itemCardRegularMassage}`}
                  >
                    {massage.eventKind === "giftcard" && (
                      <p className={styles.massageGiftcardFlag}>
                        Utilisation CC {massage.giftcardId ?? "inconnue"}
                      </p>
                    )}
                    <p>
                      <strong>Date :</strong>{" "}
                      {formatDate(massage.eventStartDate)}
                    </p>
                    <p>
                      <strong>Durée :</strong>{" "}
                      {massage.massageDurationRaw || "Montant personnalisé"}
                    </p>
                    {massage.massageTitle && (
                      <p>
                        <strong>Détail :</strong> {massage.massageTitle}
                      </p>
                    )}
                    {massage.eventNotes && (
                      <p>
                        <strong>Notes :</strong> {massage.eventNotes}
                      </p>
                    )}
                    <button
                      type="button"
                      className={styles.inlineActionButton}
                      onClick={() =>
                        openManagementAction({
                          kind: "massage",
                          ingestionId: massage.ingestionId,
                        })
                      }
                    >
                      Réattribuer cette réservation
                    </button>
                  </article>
                ))}
              </div>
            </div>

            <div className={styles.block}>
              <h3>Cartes cadeau</h3>
              {profile.giftcards.length === 0 && (
                <p className={styles.info}>Aucune carte cadeau liée.</p>
              )}
              <div className={styles.stack}>
                {profile.giftcards.map((giftcard) => {
                  const giftcardStatusClass =
                    giftcard.amountLeft <= 0
                      ? styles.itemCardGiftcardConsumed
                      : giftcard.montantConsomme <= 0
                        ? styles.itemCardGiftcardUnused
                        : styles.itemCardGiftcardPartiallyConsumed;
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
                      className={`${styles.itemCard} ${giftcardStatusClass} ${
                        highlightedGiftcardId === giftcard.id
                          ? styles.itemCardHighlighted
                          : ""
                      }`}
                    >
                      {giftcard.lastErrorCode !== null && (
                        <p>
                          <strong>Erreur :</strong> {giftcard.lastErrorCode}
                        </p>
                      )}
                      <div className={styles.roleBadges}>
                        {giftcard.isBuyer && (
                          <span
                            className={`${styles.roleBadge} ${styles.roleBadgeBuyer}`}
                          >
                            Acheteur
                          </span>
                        )}
                        {giftcard.isRecipient && (
                          <span
                            className={`${styles.roleBadge} ${styles.roleBadgeRecipient}`}
                          >
                            Bénéficiaire
                          </span>
                        )}
                      </div>
                      <p>
                        <strong>CC {giftcard.id} :</strong> {giftcard.quantity}{" "}
                        x {giftcard.title}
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
                        {formatGiftcardAmount(
                          giftcard.montantConsomme,
                          giftcard.montantTotal,
                        )}
                        {giftcard.amountLeft !== 0 && (
                          <> (Reste {formatEur(giftcard.amountLeft)})</>
                        )}
                      </p>
                      {giftcard.massagesRealises.length > 0 && (
                        <p>
                          <strong>Massages réalisés :</strong>{" "}
                          {giftcard.massagesRealises
                            .map(
                              (usage) =>
                                `${formatDate(usage.massageDate)} - ${formatEur(usage.montantConsomme)}`,
                            )
                            .join(", ")}
                        </p>
                      )}
                      {!giftcard.isBuyer && (
                        <p>
                          <strong>De la part de :</strong>{" "}
                          {formatPersonName(
                            giftcard.buyerFirstName,
                            giftcard.buyerName,
                          ) || "Inconnu"}
                          {!giftcard.buyerClientId && (
                            <button
                              type="button"
                              className={styles.inlineActionButton}
                              onClick={() =>
                                openManagementAction({
                                  kind: "giftcard",
                                  giftcardId: giftcard.id,
                                  role: "buyer",
                                  isUnlinked: true,
                                })
                              }
                            >
                              Attribuer à une fiche client
                            </button>
                          )}
                        </p>
                      )}
                      {!giftcard.isRecipient && (
                        <p>
                          <strong>Pour :</strong>{" "}
                          {formatPersonName(
                            giftcard.recipientFirstName,
                            giftcard.recipientName,
                          ) || "Inconnu"}
                          {!giftcard.recipientClientId && (
                            <button
                              type="button"
                              className={styles.inlineActionButton}
                              onClick={() =>
                                openManagementAction({
                                  kind: "giftcard",
                                  giftcardId: giftcard.id,
                                  role: "recipient",
                                  isUnlinked: true,
                                })
                              }
                            >
                              Attribuer à une fiche client
                            </button>
                          )}
                        </p>
                      )}
                      {giftcard.message && (
                        <p>
                          <strong>Message de la carte cadeau :</strong>{" "}
                          {giftcard.message}
                        </p>
                      )}
                      <div className={styles.inlineActions}>
                        {giftcard.isBuyer && (
                          <button
                            type="button"
                            className={styles.inlineActionButton}
                            onClick={() =>
                              openManagementAction({
                                kind: "giftcard",
                                giftcardId: giftcard.id,
                                role: "buyer",
                              })
                            }
                          >
                            Réattribuer l&apos;acheteur
                          </button>
                        )}
                        {giftcard.isRecipient && (
                          <button
                            type="button"
                            className={styles.inlineActionButton}
                            onClick={() =>
                              openManagementAction({
                                kind: "giftcard",
                                giftcardId: giftcard.id,
                                role: "recipient",
                              })
                            }
                          >
                            Réattribuer le bénéficiaire
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
