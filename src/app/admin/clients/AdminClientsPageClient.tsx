"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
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
  };
  massages: ClientProfileMassage[];
  giftcards: ClientProfileGiftcard[];
};

type KnownClientRelation = {
  clientId: number | null;
  name: string;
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

  const [selectedClientId, setSelectedClientId] = useState<number | null>(null);
  const [highlightedGiftcardId, setHighlightedGiftcardId] = useState<
    string | null
  >(null);
  const [profile, setProfile] = useState<ClientProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [notesDraft, setNotesDraft] = useState("");
  const [notesSaveState, setNotesSaveState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [notesSaveMessage, setNotesSaveMessage] = useState<string | null>(null);

  const normalizedQuery = useMemo(
    () => query.replace(/\s+/g, " ").trim(),
    [query],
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
  }, [selectedClientId]);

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

        {searchLoading && <p className={styles.info}>Recherche en cours...</p>}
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
                    className={`${styles.itemCard} ${
                      massage.eventKind === "giftcard"
                        ? styles.itemCardGiftcardMassage
                        : styles.itemCardRegularMassage
                    }`}
                  >
                    {massage.eventKind === "giftcard" && (
                      <p className={styles.massageGiftcardFlag}>
                        Utilisation d&apos;une carte cadeau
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
                {profile.giftcards.map((giftcard) => (
                  <article
                    key={giftcard.id}
                    className={`${styles.itemCard} ${
                      highlightedGiftcardId === giftcard.id
                        ? styles.itemCardHighlighted
                        : ""
                    }`}
                  >
                    <div className={styles.roleBadges}>
                      {giftcard.isBuyer && (
                        <span
                          className={`${styles.roleBadge} ${styles.roleBadgeBuyer}`}
                        >
                          Acheteur·euse
                        </span>
                      )}
                      {giftcard.isRecipient && (
                        <span
                          className={`${styles.roleBadge} ${styles.roleBadgeRecipient}`}
                        >
                          Bénéficiair·e
                        </span>
                      )}
                    </div>
                    <p>
                      <strong>CC {giftcard.id} :</strong> {giftcard.quantity} x{" "}
                      {giftcard.title}
                    </p>
                    <p>
                      <strong>Expire le :</strong>{" "}
                      {formatDate(giftcard.dateExpiration)}
                    </p>
                    <p>
                      <strong>Montant consommé :</strong>{" "}
                      {formatGiftcardAmount(
                        giftcard.montantConsomme,
                        giftcard.montantTotal,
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
                    <p>
                      <strong>Reste :</strong>{" "}
                      {formatGiftcardAmount(
                        giftcard.amountLeft,
                        giftcard.montantTotal,
                      )}
                    </p>
                    {!giftcard.isBuyer && (
                      <p>
                        <strong>De la part de :</strong>{" "}
                        {formatPersonName(
                          giftcard.buyerFirstName,
                          giftcard.buyerName,
                        ) || "Inconnu"}
                      </p>
                    )}
                    {!giftcard.isRecipient && (
                      <p>
                        <strong>Pour :</strong>{" "}
                        {formatPersonName(
                          giftcard.recipientFirstName,
                          giftcard.recipientName,
                        ) || "Inconnu"}
                      </p>
                    )}
                    {giftcard.message && (
                      <p>
                        <strong>Message de la carte cadeau :</strong>{" "}
                        {giftcard.message}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
