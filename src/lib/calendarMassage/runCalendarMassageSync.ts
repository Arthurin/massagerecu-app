import { google } from "googleapis";
import { processOfflineMassageAdministration } from "@/lib/administration/processOfflineMassageAdministration";
import {
  createCalendarIngestion,
  finalizeCalendarIngestion,
  getCalendarIngestionByEventVersion,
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

const GOOGLE_CALENDAR_SCOPE =
  "https://www.googleapis.com/auth/calendar.readonly";
const CALENDAR_SYNC_SOURCE_PREFIX = "google_calendar_massages";
const DEFAULT_TIMEZONE = "Europe/Paris";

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

function normalizeOptionalText(
  value: string | null | undefined,
): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function sanitizeEventNotes(value: string | null | undefined): string | null {
  const normalized = normalizeOptionalText(value);
  if (!normalized) return null;

  const compareValue = normalized
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  if (compareValue.startsWith("je vous invite a")) {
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

async function fetchCalendarChanges(
  calendarId: string,
  timeZone: string,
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
        description: sanitizeEventNotes(item.description),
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

  const changes = await fetchCalendarChanges(calendarId, timeZone);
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

      const parsed = parseCalendarMassageTitle(event.summary);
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
            prestationLabel: parsedEvent.prestationLabel,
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

        const finalStatus = consumption.overConsumed
          ? "processed_cc_warning"
          : "processed_cc";
        const finalMessage = consumption.overConsumed
          ? `Carte cadeau consommee avec avertissement (montant restant: ${consumption.amountLeft} EUR)`
          : `Carte cadeau consommee (montant restant: ${consumption.amountLeft} EUR)`;

        await finalizeCalendarIngestion({
          ingestionId,
          status: finalStatus,
          message: finalMessage,
          eventKind: "giftcard",
          giftcardId: consumption.giftcardId,
          giftcardUsageId: consumption.usageId,
        });

        summary.processedGiftcards += 1;
        if (consumption.overConsumed) {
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
        prestationLabel: parsedEvent.prestationLabel,
        montantEncaisse: parsedEvent.montantEur,
        moyenPaiement: "Carte bancaire",
      });

      await finalizeCalendarIngestion({
        ingestionId,
        status: "processed_massage",
        message: `Facture ${administration.numeroFactureFormate} generee et upload R2`,
        eventKind: "massage",
        livreRecettesId: administration.livreRecettesId,
        numeroFacture: administration.numeroFacture,
      });

      summary.processedMassages += 1;
      attachments.push({
        fileName: administration.invoiceFileName,
        pdfBytes: administration.invoicePdfBytes,
      });
      details.push({
        eventId: event.id,
        eventStartDate: event.startDate,
        summary: eventSummary,
        status: "processed_massage",
        message: `Facture ${administration.numeroFactureFormate} generee`,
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
