import { google } from "googleapis";
import { processOfflineMassageAdministration } from "@/lib/administration/processOfflineMassageAdministration";
import {
  createCalendarIngestion,
  finalizeCalendarIngestion,
  getCalendarIngestionByEventVersion,
  getLatestAmbiguityFingerprintForEvent,
  hasSuccessfulIngestionForEvent,
  markCalendarIngestionProcessing,
} from "@/lib/db/calendarEventIngestions";
import {
  consumeGiftcardFromCalendarEvent,
  ConsumeGiftcardFromCalendarResult,
} from "@/lib/db/giftcardConsumption";
import {
  getCalendarSyncToken,
  upsertCalendarSyncToken,
} from "@/lib/db/calendarSyncState";
import { parseCalendarMassageTitle } from "./parseCalendarMassageTitle";
import { getMassageDurationMapActiveForHistory } from "@/lib/db/massageDurations";
import { getCalendarDescriptionIgnorePrefix } from "@/lib/db/appSettings";
import {
  resolveOrCreateClientByName,
  type ClientResolutionResult,
} from "@/lib/db/clients";
import {
  attachClientIdToLivreRecettesEntry,
  linkLivreRecettesClientFromGiftcardBuyer,
} from "@/lib/db/livreRecettes";
import {
  attachGiftcardBuyerClientId,
  attachGiftcardRecipientClientId,
  getGiftcardClientResolutionData,
} from "@/lib/db/cartecadeau";

const GOOGLE_CALENDAR_SCOPE =
  "https://www.googleapis.com/auth/calendar.readonly";
const CALENDAR_SYNC_SOURCE_PREFIX = "google_calendar_massages";
const DEFAULT_TIMEZONE = "Europe/Paris";

function formatGiftcardPersonName(
  firstName: string | null,
  lastName: string | null,
): string {
  return [firstName, lastName].filter(Boolean).join(" ").trim();
}

type CalendarEventLite = {
  id: string;
  updated: Date;
  summary: string;
  description: string | null;
  status: string;
  startDate: Date | null;
};

export type CalendarMassageSyncSummary = {
  calendarId: string;
  detectedEvents: number;
  processedGiftcards: number;
  processedMassages: number;
  skippedAlreadyProcessed: number;
  skippedCancelled: number;
  ignoredInvalid: number;
  warnings: number;
  errors: number;
  usedSyncToken: boolean;
  syncTokenUpdated: boolean;
};

export type CalendarMassageSyncDetail = {
  eventId: string;
  eventStartDate?: Date | null;
  summary: string;
  status: string;
  message: string;
};

export type CalendarMassageSyncAttachment = {
  fileName: string;
  pdfBytes: Uint8Array;
};

export type CalendarMassageSyncResult = {
  summary: CalendarMassageSyncSummary;
  details: CalendarMassageSyncDetail[];
  attachments: CalendarMassageSyncAttachment[];
};

type FetchCalendarChangesResult = {
  events: CalendarEventLite[];
  nextSyncToken: string;
  usedSyncToken: boolean;
};

type ClientResolutionSnapshot = {
  parsedClientName: string | null;
  resolvedClientId: number | null;
  clientResolutionStatus: string | null;
  clientResolutionSuggestions: unknown;
  clientResolutionFingerprint: string | null;
  warningMessage: string | null;
  warningShouldNotify: boolean;
};

function createEmptyResolutionSnapshot(
  parsedClientName: string | null,
): ClientResolutionSnapshot {
  return {
    parsedClientName,
    resolvedClientId: null,
    clientResolutionStatus: "empty",
    clientResolutionSuggestions: [],
    clientResolutionFingerprint: null,
    warningMessage: null,
    warningShouldNotify: false,
  };
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Variable d'environnement manquante: ${name}`);
  }
  return value.trim();
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function normalizeDurationKey(value: string): string {
  return normalizeText(value).toLowerCase().replace(/\s+/g, "");
}

function buildMassageServiceLabel(
  massageDurationMap: Record<
    string,
    { amountEur: number; defaultLabel: string }
  >,
  event: { massageDurationRaw: string | null },
): string {
  if (event.massageDurationRaw) {
    const durationConfig =
      massageDurationMap[normalizeDurationKey(event.massageDurationRaw)];
    if (durationConfig?.defaultLabel) {
      return durationConfig.defaultLabel;
    }
  }

  return "Massage";
}

function toPositiveIntOrNull(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

function normalizeOptionalText(
  value: string | null | undefined,
): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function normalizeForComparison(value: string): string {
  return normalizeText(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function sanitizeEventNotes(
  value: string | null | undefined,
  ignorePrefix: string,
): string | null {
  const normalized = normalizeOptionalText(value);
  if (!normalized) return null;

  const compareValue = normalizeForComparison(normalized);
  const comparePrefix = normalizeForComparison(ignorePrefix);

  if (comparePrefix && compareValue.startsWith(comparePrefix)) {
    return null;
  }

  return normalized;
}

function toDateOnlyFromYmd(ymd: string): Date {
  return new Date(`${ymd}T12:00:00.000Z`);
}

function toYmdInTimezone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function getTimezoneOffsetString(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "longOffset",
  }).formatToParts(date);

  const tzName =
    parts.find((part) => part.type === "timeZoneName")?.value ?? "";
  const match = /GMT([+-]\d{2}:\d{2})/.exec(tzName);
  return match?.[1] ?? "+00:00";
}

function startOfTodayInTimezone(timeZone: string): Date {
  const todayYmd = toYmdInTimezone(new Date(), timeZone);
  const offset = getTimezoneOffsetString(
    new Date(`${todayYmd}T12:00:00.000Z`),
    timeZone,
  );
  return new Date(`${todayYmd}T00:00:00${offset}`);
}

function parseEventStartDate(
  start: { date?: string | null; dateTime?: string | null } | undefined,
  timeZone: string,
): Date | null {
  if (!start) return null;

  if (start.date) {
    return toDateOnlyFromYmd(start.date);
  }

  if (!start.dateTime) {
    return null;
  }

  const raw = new Date(start.dateTime);
  if (Number.isNaN(raw.getTime())) {
    return null;
  }

  return toDateOnlyFromYmd(toYmdInTimezone(raw, timeZone));
}

function isSyncTokenExpiredError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const maybeStatus = (error as { code?: number }).code;
  if (maybeStatus === 410) return true;

  if ("response" in error) {
    const responseStatus = (error as { response?: { status?: number } })
      .response?.status;
    return responseStatus === 410;
  }

  return false;
}

function formatClientSuggestions(
  suggestions: Array<{ id: number; nomComplet: string }>,
): string {
  return suggestions
    .slice(0, 5)
    .map((suggestion) => `${suggestion.nomComplet} (#${suggestion.id})`)
    .join(", ");
}

function buildMassageClientResolutionSnapshot(
  parsedClientName: string,
  resolution: ClientResolutionResult,
  shouldNotifyAmbiguity: boolean,
): ClientResolutionSnapshot {
  if (resolution.status === "matched" || resolution.status === "created") {
    return {
      parsedClientName,
      resolvedClientId: resolution.clientId,
      clientResolutionStatus: resolution.status,
      clientResolutionSuggestions: resolution.suggestions,
      clientResolutionFingerprint: resolution.fingerprint,
      warningMessage: null,
      warningShouldNotify: false,
    };
  }

  if (resolution.status === "ambiguous") {
    const warningMessage = shouldNotifyAmbiguity
      ? `Ambiguite client (${parsedClientName}) : ${formatClientSuggestions(resolution.suggestions)}`
      : null;

    return {
      parsedClientName,
      resolvedClientId: null,
      clientResolutionStatus: "ambiguous",
      clientResolutionSuggestions: resolution.suggestions,
      clientResolutionFingerprint: resolution.fingerprint,
      warningMessage,
      warningShouldNotify: shouldNotifyAmbiguity,
    };
  }

  return {
    ...createEmptyResolutionSnapshot(parsedClientName),
    clientResolutionStatus: "empty",
  };
}

async function resolveGiftcardClientsSnapshot(
  eventId: string,
  giftcardId: string,
): Promise<ClientResolutionSnapshot> {
  const giftcard = await getGiftcardClientResolutionData(giftcardId);
  if (!giftcard) {
    return {
      parsedClientName: null,
      resolvedClientId: null,
      clientResolutionStatus: "not_found",
      clientResolutionSuggestions: [],
      clientResolutionFingerprint: null,
      warningMessage: null,
      warningShouldNotify: false,
    };
  }

  const existingBuyerClientId = toPositiveIntOrNull(giftcard.buyerClientId);
  const existingRecipientClientId = toPositiveIntOrNull(
    giftcard.recipientClientId,
  );
  const linkedLivreRecettesId = toPositiveIntOrNull(giftcard.livreRecettesId);
  const recipientFullName = formatGiftcardPersonName(
    giftcard.recipientFirstName,
    giftcard.recipientName,
  );
  const buyerFullName = formatGiftcardPersonName(
    giftcard.buyerFirstName,
    giftcard.buyerName,
  );

  const recipientResolution =
    await resolveOrCreateClientByName(recipientFullName);
  if (
    (recipientResolution.status === "matched" ||
      recipientResolution.status === "created") &&
    existingRecipientClientId === null
  ) {
    await attachGiftcardRecipientClientId(
      giftcardId,
      recipientResolution.clientId,
    );
  }

  const buyerResolution = await resolveOrCreateClientByName(buyerFullName);
  if (
    (buyerResolution.status === "matched" ||
      buyerResolution.status === "created") &&
    existingBuyerClientId === null
  ) {
    await attachGiftcardBuyerClientId(giftcardId, buyerResolution.clientId);
  }

  const ambiguityParts: string[] = [];
  if (recipientResolution.status === "ambiguous") {
    ambiguityParts.push(`recipient:${recipientResolution.fingerprint}`);
  }
  if (buyerResolution.status === "ambiguous") {
    ambiguityParts.push(`buyer:${buyerResolution.fingerprint}`);
  }

  const combinedFingerprint =
    ambiguityParts.length > 0 ? ambiguityParts.sort().join("|") : null;
  const previousFingerprint = combinedFingerprint
    ? await getLatestAmbiguityFingerprintForEvent(eventId)
    : null;
  const ambiguityWarningShouldNotify =
    Boolean(combinedFingerprint) && combinedFingerprint !== previousFingerprint;

  const warnings: string[] = [];
  if (
    ambiguityWarningShouldNotify &&
    recipientResolution.status === "ambiguous"
  ) {
    warnings.push(
      `Ambiguite beneficiaire (${recipientFullName || "inconnu"}) : ${formatClientSuggestions(recipientResolution.suggestions)}`,
    );
  }
  if (ambiguityWarningShouldNotify && buyerResolution.status === "ambiguous") {
    warnings.push(
      `Ambiguite acheteur (${buyerFullName || "inconnu"}) : ${formatClientSuggestions(buyerResolution.suggestions)}`,
    );
  }

  const effectiveBuyerClientId =
    existingBuyerClientId ??
    (buyerResolution.status === "matched" ||
    buyerResolution.status === "created"
      ? buyerResolution.clientId
      : null);

  if (effectiveBuyerClientId !== null && linkedLivreRecettesId !== null) {
    try {
      const linkResult = await linkLivreRecettesClientFromGiftcardBuyer({
        livreRecettesId: linkedLivreRecettesId,
        clientId: effectiveBuyerClientId,
      });

      if (linkResult.status === "conflict_existing") {
        warnings.push(
          `Conflit liaison client/facture (livre_recettes.id=${linkResult.livreRecettesId}) : client actuel=${linkResult.existingClientId}, client acheteur=${linkResult.clientId}`,
        );
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Erreur inconnue lors de la liaison client/facture";
      warnings.push(
        `Liaison client/facture non bloquante en echec: ${message}`,
      );
    }
  }

  const resolvedClientId =
    recipientResolution.status === "matched" ||
    recipientResolution.status === "created"
      ? recipientResolution.clientId
      : null;

  const recipientSuggestions =
    recipientResolution.status === "ambiguous"
      ? recipientResolution.suggestions
      : [];
  const buyerSuggestions =
    buyerResolution.status === "ambiguous" ? buyerResolution.suggestions : [];

  const clientResolutionStatus = combinedFingerprint
    ? "ambiguous"
    : recipientResolution.status === "matched" ||
        recipientResolution.status === "created"
      ? recipientResolution.status
      : "empty";

  return {
    parsedClientName: recipientFullName || null,
    resolvedClientId,
    clientResolutionStatus,
    clientResolutionSuggestions: {
      recipient: recipientSuggestions,
      buyer: buyerSuggestions,
    },
    clientResolutionFingerprint: combinedFingerprint,
    warningMessage: warnings.length > 0 ? warnings.join(" | ") : null,
    warningShouldNotify: warnings.length > 0,
  };
}

async function fetchCalendarChanges(
  calendarId: string,
  timeZone: string,
  ignorePrefix: string,
): Promise<FetchCalendarChangesResult> {
  const serviceEmail = requiredEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL");
  const privateKeyRaw = requiredEnv("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY");
  const privateKey = privateKeyRaw.replace(/\\n/g, "\n");

  const auth = new google.auth.JWT({
    email: serviceEmail,
    key: privateKey,
    scopes: [GOOGLE_CALENDAR_SCOPE],
  });

  const calendar = google.calendar({ version: "v3", auth });
  const syncSource = `${CALENDAR_SYNC_SOURCE_PREFIX}:${calendarId}`;
  const existingSyncToken = await getCalendarSyncToken(syncSource);

  const extractEvents = (
    items:
      | Array<{
          id?: string | null;
          updated?: string | null;
          summary?: string | null;
          description?: string | null;
          status?: string | null;
          start?: { date?: string | null; dateTime?: string | null };
        }>
      | null
      | undefined,
  ): CalendarEventLite[] => {
    if (!items || items.length === 0) return [];

    const events: CalendarEventLite[] = [];
    for (const item of items) {
      const id = normalizeText(item.id ?? "");
      const updatedRaw = normalizeText(item.updated ?? "");
      if (!id || !updatedRaw) {
        continue;
      }

      const updatedDate = new Date(updatedRaw);
      if (Number.isNaN(updatedDate.getTime())) {
        continue;
      }

      events.push({
        id,
        updated: updatedDate,
        summary: item.summary ?? "",
        description: sanitizeEventNotes(item.description, ignorePrefix),
        status: item.status ?? "confirmed",
        startDate: parseEventStartDate(item.start, timeZone),
      });
    }

    return events;
  };

  const listInitialSync = async (): Promise<FetchCalendarChangesResult> => {
    const events: CalendarEventLite[] = [];
    let pageToken: string | undefined;
    let nextSyncToken: string | undefined;

    do {
      const response = await calendar.events.list({
        calendarId,
        updatedMin: startOfTodayInTimezone(timeZone).toISOString(),
        singleEvents: true,
        maxResults: 2500,
        pageToken,
      });

      events.push(...extractEvents(response.data.items));
      pageToken = response.data.nextPageToken ?? undefined;
      nextSyncToken = response.data.nextSyncToken ?? nextSyncToken;
    } while (pageToken);

    if (!nextSyncToken) {
      throw new Error("Google Calendar n'a pas retourne de nextSyncToken");
    }

    return {
      events,
      nextSyncToken,
      usedSyncToken: false,
    };
  };

  const listIncrementalSync = async (
    syncToken: string,
  ): Promise<FetchCalendarChangesResult> => {
    const events: CalendarEventLite[] = [];
    let pageToken: string | undefined;
    let nextSyncToken: string | undefined;

    do {
      const response = await calendar.events.list({
        calendarId,
        syncToken,
        showDeleted: true,
        maxResults: 2500,
        pageToken,
      });

      events.push(...extractEvents(response.data.items));
      pageToken = response.data.nextPageToken ?? undefined;
      nextSyncToken = response.data.nextSyncToken ?? nextSyncToken;
    } while (pageToken);

    if (!nextSyncToken) {
      throw new Error("Google Calendar n'a pas retourne de nextSyncToken");
    }

    return {
      events,
      nextSyncToken,
      usedSyncToken: true,
    };
  };

  if (!existingSyncToken) {
    return listInitialSync();
  }

  try {
    return await listIncrementalSync(existingSyncToken);
  } catch (error) {
    if (!isSyncTokenExpiredError(error)) {
      throw error;
    }

    await upsertCalendarSyncToken(syncSource, null);
    return listInitialSync();
  }
}

export async function runCalendarMassageSync(): Promise<CalendarMassageSyncResult> {
  const calendarId = requiredEnv("GOOGLE_CALENDAR_MASSAGE_CALENDAR_ID");
  const timeZone =
    process.env.GOOGLE_CALENDAR_TIMEZONE?.trim() || DEFAULT_TIMEZONE;
  const syncSource = `${CALENDAR_SYNC_SOURCE_PREFIX}:${calendarId}`;
  const massageDurationMap = await getMassageDurationMapActiveForHistory();
  const ignorePrefix = await getCalendarDescriptionIgnorePrefix();

  const changes = await fetchCalendarChanges(
    calendarId,
    timeZone,
    ignorePrefix,
  );
  const details: CalendarMassageSyncDetail[] = [];
  const attachments: CalendarMassageSyncAttachment[] = [];

  const summary: CalendarMassageSyncSummary = {
    calendarId,
    detectedEvents: changes.events.length,
    processedGiftcards: 0,
    processedMassages: 0,
    skippedAlreadyProcessed: 0,
    skippedCancelled: 0,
    ignoredInvalid: 0,
    warnings: 0,
    errors: 0,
    usedSyncToken: changes.usedSyncToken,
    syncTokenUpdated: false,
  };

  for (const event of changes.events) {
    const eventSummary = normalizeText(event.summary || "(sans titre)");

    const alreadyProcessed = await hasSuccessfulIngestionForEvent(event.id);
    if (alreadyProcessed) {
      await createCalendarIngestion({
        calendarId,
        calendarEventId: event.id,
        calendarEventUpdated: event.updated,
        eventStartDate: event.startDate,
        eventSummary: event.summary,
        eventNotes: event.description,
        eventKind: null,
        status: "skipped_already_processed",
        message: "Evenement ignore: deja traite precedemment",
      });

      summary.skippedAlreadyProcessed += 1;
      details.push({
        eventId: event.id,
        eventStartDate: event.startDate,
        summary: eventSummary,
        status: "skipped_already_processed",
        message: "Evenement ignore: deja traite precedemment",
      });
      continue;
    }

    let ingestionId: number;
    const existingVersion = await getCalendarIngestionByEventVersion(
      event.id,
      event.updated,
    );

    if (existingVersion) {
      if (
        existingVersion.status !== "error" &&
        existingVersion.status !== "processing"
      ) {
        summary.skippedAlreadyProcessed += 1;
        details.push({
          eventId: event.id,
          eventStartDate: event.startDate,
          summary: eventSummary,
          status: "skipped_already_processed",
          message: "Version evenement deja traitee",
        });
        continue;
      }

      ingestionId = existingVersion.id;
      await markCalendarIngestionProcessing(
        ingestionId,
        "Retry de traitement version evenement",
      );
    } else {
      const createdIngestionId = await createCalendarIngestion({
        calendarId,
        calendarEventId: event.id,
        calendarEventUpdated: event.updated,
        eventStartDate: event.startDate,
        eventSummary: event.summary,
        eventNotes: event.description,
        eventKind: null,
        status: "processing",
        message: "Traitement en cours",
      });

      if (!createdIngestionId) {
        summary.skippedAlreadyProcessed += 1;
        details.push({
          eventId: event.id,
          eventStartDate: event.startDate,
          summary: eventSummary,
          status: "skipped_already_processed",
          message: "Version evenement deja traitee",
        });
        continue;
      }

      ingestionId = createdIngestionId;
    }

    try {
      if (event.status === "cancelled") {
        await finalizeCalendarIngestion({
          ingestionId,
          status: "skipped_cancelled",
          message: "Evenement annule, aucune action declenchee",
        });

        summary.skippedCancelled += 1;
        details.push({
          eventId: event.id,
          eventStartDate: event.startDate,
          summary: eventSummary,
          status: "skipped_cancelled",
          message: "Evenement annule",
        });
        continue;
      }

      if (!event.startDate) {
        await finalizeCalendarIngestion({
          ingestionId,
          status: "ignored_invalid",
          message: "Date de debut manquante dans l'evenement",
        });

        summary.ignoredInvalid += 1;
        details.push({
          eventId: event.id,
          eventStartDate: event.startDate,
          summary: eventSummary,
          status: "ignored_invalid",
          message: "Date de debut manquante",
        });
        continue;
      }

      const parsed = parseCalendarMassageTitle(event.summary, {
        massageDurationMap,
      });
      if (!parsed.ok) {
        await finalizeCalendarIngestion({
          ingestionId,
          status: "ignored_invalid",
          message: parsed.reason,
        });

        summary.ignoredInvalid += 1;
        details.push({
          eventId: event.id,
          eventStartDate: event.startDate,
          summary: eventSummary,
          status: "ignored_invalid",
          message: parsed.reason,
        });
        continue;
      }

      const parsedEvent = parsed.value;

      if (parsedEvent.kind === "giftcard") {
        const consumption: ConsumeGiftcardFromCalendarResult =
          await consumeGiftcardFromCalendarEvent({
            giftcardId: parsedEvent.giftcardId,
            calendarEventId: event.id,
            massageDate: event.startDate,
            montantConsomme: parsedEvent.montantEur,
          });

        if (!consumption.inserted) {
          await finalizeCalendarIngestion({
            ingestionId,
            status: "skipped_already_processed",
            message: "Evenement carte cadeau deja consomme",
            giftcardId: consumption.giftcardId,
            giftcardUsageId: consumption.usageId,
          });

          summary.skippedAlreadyProcessed += 1;
          details.push({
            eventId: event.id,
            eventStartDate: event.startDate,
            summary: eventSummary,
            status: "skipped_already_processed",
            message: "Evenement carte cadeau deja consomme",
          });
          continue;
        }

        const clientResolution = await resolveGiftcardClientsSnapshot(
          event.id,
          consumption.giftcardId,
        ).catch((error) => {
          const message =
            error instanceof Error
              ? error.message
              : "Erreur inconnue de resolution client carte cadeau";

          return {
            ...createEmptyResolutionSnapshot(null),
            clientResolutionStatus: "resolution_error",
            warningMessage: `Resolution client non bloquante en echec: ${message}`,
            warningShouldNotify: true,
          } satisfies ClientResolutionSnapshot;
        });

        const finalStatus = consumption.overConsumed
          ? "processed_cc_warning"
          : "processed_cc";

        const finalMessage = [
          consumption.overConsumed
            ? `Carte cadeau consommee avec avertissement (montant restant: ${consumption.amountLeft} EUR)`
            : `Carte cadeau consommee (montant restant: ${consumption.amountLeft} EUR)`,
          clientResolution.warningMessage,
        ]
          .filter(Boolean)
          .join(" | ");

        await finalizeCalendarIngestion({
          ingestionId,
          status: finalStatus,
          message: finalMessage,
          eventKind: "giftcard",
          giftcardId: consumption.giftcardId,
          giftcardUsageId: consumption.usageId,
          massageDurationRaw: parsedEvent.massageDurationRaw,
          massageTitle: parsedEvent.massageName,
          parsedClientName: clientResolution.parsedClientName,
          resolvedClientId: clientResolution.resolvedClientId,
          clientResolutionStatus: clientResolution.clientResolutionStatus,
          clientResolutionSuggestions:
            clientResolution.clientResolutionSuggestions,
          clientResolutionFingerprint:
            clientResolution.clientResolutionFingerprint,
        });

        summary.processedGiftcards += 1;
        if (consumption.overConsumed || clientResolution.warningShouldNotify) {
          summary.warnings += 1;
        }

        details.push({
          eventId: event.id,
          eventStartDate: event.startDate,
          summary: eventSummary,
          status: finalStatus,
          message: finalMessage,
        });

        continue;
      }

      const administration = await processOfflineMassageAdministration({
        clientNom: parsedEvent.clientNom,
        dateEncaissement: event.startDate,
        serviceLabel: buildMassageServiceLabel(massageDurationMap, parsedEvent),
        montantEncaisse: parsedEvent.montantEur,
        moyenPaiement: "Carte bancaire",
      });

      let clientSnapshot = createEmptyResolutionSnapshot(parsedEvent.clientNom);
      try {
        const clientResolution = await resolveOrCreateClientByName(
          parsedEvent.clientNom,
        );

        let shouldNotifyAmbiguity = false;
        if (clientResolution.status === "ambiguous") {
          const previousFingerprint =
            await getLatestAmbiguityFingerprintForEvent(event.id);
          shouldNotifyAmbiguity =
            previousFingerprint !== clientResolution.fingerprint;
        }

        clientSnapshot = buildMassageClientResolutionSnapshot(
          parsedEvent.clientNom,
          clientResolution,
          shouldNotifyAmbiguity,
        );

        if (clientSnapshot.resolvedClientId) {
          await attachClientIdToLivreRecettesEntry(
            administration.livreRecettesId,
            clientSnapshot.resolvedClientId,
          );
        }
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Erreur inconnue de resolution client";
        clientSnapshot = {
          ...createEmptyResolutionSnapshot(parsedEvent.clientNom),
          clientResolutionStatus: "resolution_error",
          warningMessage: `Resolution client non bloquante en echec: ${message}`,
          warningShouldNotify: true,
        };
      }

      const messageParts = [
        `Facture ${administration.numeroFactureFormate} generee et upload R2`,
        clientSnapshot.warningMessage,
      ].filter(Boolean);

      await finalizeCalendarIngestion({
        ingestionId,
        status: "processed_massage",
        message: messageParts.join(" | "),
        eventKind: "massage",
        livreRecettesId: administration.livreRecettesId,
        massageDurationRaw: parsedEvent.massageDurationRaw,
        massageTitle: parsedEvent.massageName,
        parsedClientName: clientSnapshot.parsedClientName,
        resolvedClientId: clientSnapshot.resolvedClientId,
        clientResolutionStatus: clientSnapshot.clientResolutionStatus,
        clientResolutionSuggestions: clientSnapshot.clientResolutionSuggestions,
        clientResolutionFingerprint: clientSnapshot.clientResolutionFingerprint,
      });

      summary.processedMassages += 1;
      if (clientSnapshot.warningShouldNotify) {
        summary.warnings += 1;
      }
      attachments.push({
        fileName: administration.invoiceFileName,
        pdfBytes: administration.invoicePdfBytes,
      });
      details.push({
        eventId: event.id,
        eventStartDate: event.startDate,
        summary: eventSummary,
        status: "processed_massage",
        message: [
          `Facture ${administration.numeroFactureFormate} generee`,
          clientSnapshot.warningMessage,
        ]
          .filter(Boolean)
          .join(" | "),
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Erreur inconnue de traitement";

      await finalizeCalendarIngestion({
        ingestionId,
        status: "error",
        message,
      });

      summary.errors += 1;
      details.push({
        eventId: event.id,
        eventStartDate: event.startDate,
        summary: eventSummary,
        status: "error",
        message,
      });
    }
  }

  if (summary.errors === 0) {
    await upsertCalendarSyncToken(syncSource, changes.nextSyncToken);
    summary.syncTokenUpdated = true;
  }

  return {
    summary,
    details,
    attachments,
  };
}
