import { pool } from "./pool";

export type CalendarEventIngestionStatus =
  | "processing"
  | "processed_cc"
  | "processed_massage"
  | "processed_cc_warning"
  | "ignored_invalid"
  | "skipped_cancelled"
  | "skipped_already_processed"
  | "error";

export type CreateCalendarIngestionInput = {
  calendarId: string;
  calendarEventId: string;
  calendarEventUpdated: Date;
  eventStartDate: Date | null;
  eventSummary: string | null;
  eventNotes?: string | null;
  massageDurationRaw?: string | null;
  massageTitle?: string | null;
  massageTypeLabel?: string | null;
  parsedClientName?: string | null;
  resolvedClientId?: number | null;
  clientResolutionStatus?: string | null;
  clientResolutionSuggestions?: unknown;
  clientResolutionFingerprint?: string | null;
  eventKind: string | null;
  status?: CalendarEventIngestionStatus;
  message?: string | null;
};

export type FinalizeCalendarIngestionInput = {
  ingestionId: number;
  status: CalendarEventIngestionStatus;
  message?: string | null;
  eventKind?: string | null;
  giftcardId?: string | null;
  giftcardUsageId?: number | null;
  livreRecettesId?: number | null;
  massageDurationRaw?: string | null;
  massageTitle?: string | null;
  massageTypeLabel?: string | null;
  parsedClientName?: string | null;
  resolvedClientId?: number | null;
  clientResolutionStatus?: string | null;
  clientResolutionSuggestions?: unknown;
  clientResolutionFingerprint?: string | null;
};

export type CalendarEventVersionIngestion = {
  id: number;
  status: CalendarEventIngestionStatus;
};

function normalizeRequiredText(value: string, fieldName: string): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) {
    throw new Error(`${fieldName} est obligatoire`);
  }
  return normalized;
}

export async function hasSuccessfulIngestionForEvent(
  calendarEventId: string,
): Promise<boolean> {
  const eventId = normalizeRequiredText(calendarEventId, "calendarEventId");

  const result = await pool.query(
    `
    SELECT 1
    FROM calendar_event_ingestions
    WHERE calendar_event_id = $1
      AND status IN ('processed_cc', 'processed_massage', 'processed_cc_warning')
    LIMIT 1
    `,
    [eventId],
  );

  return (result.rowCount ?? 0) > 0;
}

export async function createCalendarIngestion(
  input: CreateCalendarIngestionInput,
): Promise<number | null> {
  const result = await pool.query<{ id: number }>(
    `
    INSERT INTO calendar_event_ingestions (
      calendar_id,
      calendar_event_id,
      calendar_event_updated,
      event_start_date,
      event_summary,
      event_notes,
      massage_duration_raw,
      massage_title,
      massage_type_label,
      parsed_client_name,
      resolved_client_id,
      client_resolution_status,
      client_resolution_suggestions,
      client_resolution_fingerprint,
      event_kind,
      status,
      message
    )
    VALUES (
      $1, $2, $3, $4, $5, $6,
      $7, $8, $9,
      $10, $11, $12, $13::jsonb, $14, $15, $16, $17
    )
    ON CONFLICT (calendar_event_id, calendar_event_updated)
    DO NOTHING
    RETURNING id
    `,
    [
      normalizeRequiredText(input.calendarId, "calendarId"),
      normalizeRequiredText(input.calendarEventId, "calendarEventId"),
      input.calendarEventUpdated,
      input.eventStartDate,
      input.eventSummary,
      input.eventNotes ?? null,
      input.massageDurationRaw ?? null,
      input.massageTitle ?? null,
      input.massageTypeLabel ?? null,
      input.parsedClientName ?? null,
      input.resolvedClientId ?? null,
      input.clientResolutionStatus ?? null,
      input.clientResolutionSuggestions
        ? JSON.stringify(input.clientResolutionSuggestions)
        : null,
      input.clientResolutionFingerprint ?? null,
      input.eventKind,
      input.status ?? "processing",
      input.message ?? null,
    ],
  );

  return result.rows[0]?.id ?? null;
}

export async function getCalendarIngestionByEventVersion(
  calendarEventId: string,
  calendarEventUpdated: Date,
): Promise<CalendarEventVersionIngestion | null> {
  const eventId = normalizeRequiredText(calendarEventId, "calendarEventId");

  const result = await pool.query<CalendarEventVersionIngestion>(
    `
    SELECT
      id,
      status
    FROM calendar_event_ingestions
    WHERE calendar_event_id = $1
      AND calendar_event_updated = $2
    LIMIT 1
    `,
    [eventId, calendarEventUpdated],
  );

  return result.rows[0] ?? null;
}

export async function getLatestAmbiguityFingerprintForEvent(
  calendarEventId: string,
): Promise<string | null> {
  const eventId = normalizeRequiredText(calendarEventId, "calendarEventId");

  const result = await pool.query<{ fingerprint: string | null }>(
    `
    SELECT
      client_resolution_fingerprint AS fingerprint
    FROM calendar_event_ingestions
    WHERE calendar_event_id = $1
      AND client_resolution_status = 'ambiguous'
      AND client_resolution_fingerprint IS NOT NULL
    ORDER BY id DESC
    LIMIT 1
    `,
    [eventId],
  );

  return result.rows[0]?.fingerprint ?? null;
}

export async function markCalendarIngestionProcessing(
  ingestionId: number,
  message = "Retry de traitement",
): Promise<void> {
  await pool.query(
    `
    UPDATE calendar_event_ingestions
    SET
      status = 'processing',
      message = $1
    WHERE id = $2
    `,
    [message, ingestionId],
  );
}

export async function finalizeCalendarIngestion(
  input: FinalizeCalendarIngestionInput,
): Promise<void> {
  await pool.query(
    `
    UPDATE calendar_event_ingestions
    SET
      status = $1,
      message = $2,
      event_kind = COALESCE($3, event_kind),
      giftcard_id = $4,
      giftcard_usage_id = $5,
      livre_recettes_id = $6,
      massage_duration_raw = COALESCE($7, massage_duration_raw),
      massage_title = COALESCE($8, massage_title),
      massage_type_label = COALESCE($9, massage_type_label),
      parsed_client_name = COALESCE($10, parsed_client_name),
      resolved_client_id = COALESCE($11, resolved_client_id),
      client_resolution_status = COALESCE($12, client_resolution_status),
      client_resolution_suggestions = COALESCE($13::jsonb, client_resolution_suggestions),
      client_resolution_fingerprint = COALESCE($14, client_resolution_fingerprint)
    WHERE id = $15
    `,
    [
      input.status,
      input.message ?? null,
      input.eventKind ?? null,
      input.giftcardId ?? null,
      input.giftcardUsageId ?? null,
      input.livreRecettesId ?? null,
      input.massageDurationRaw ?? null,
      input.massageTitle ?? null,
      input.massageTypeLabel ?? null,
      input.parsedClientName ?? null,
      input.resolvedClientId ?? null,
      input.clientResolutionStatus ?? null,
      input.clientResolutionSuggestions
        ? JSON.stringify(input.clientResolutionSuggestions)
        : null,
      input.clientResolutionFingerprint ?? null,
      input.ingestionId,
    ],
  );
}
