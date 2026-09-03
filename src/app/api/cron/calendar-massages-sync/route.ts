import { NextRequest, NextResponse } from "next/server";
import { runCalendarMassageSync } from "@/lib/calendarMassage/runCalendarMassageSync";
import { sendCalendarMassageSyncSummary } from "@/lib/email/sendCalendarMassageSyncSummary";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api.cron.calendar-massages-sync");

export const runtime = "nodejs";

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;

  const bearer = req.headers.get("authorization");
  const headerSecret = req.headers.get("x-cron-secret");

  if (headerSecret && headerSecret === secret) return true;
  if (bearer && bearer === `Bearer ${secret}`) return true;

  return false;
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    logger.warn({
      event: "calendar_massage_sync.unauthorized",
      message: "Unauthorized calendar massage sync attempt",
      dedupeKey: "calendar_massage_sync.unauthorized",
    });

    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const syncResult = await runCalendarMassageSync();
    const { summary, details, attachments } = syncResult;

    let notificationSent = false;
    if (summary.detectedEvents > 0 || summary.errors > 0) {
      await sendCalendarMassageSyncSummary({ summary, details, attachments });
      notificationSent = true;
    }

    logger.audit({
      event: "calendar_massage_sync.completed",
      message: "Calendar massage sync completed",
      context: {
        ...summary,
        notificationSent,
      },
      dedupeKey: `calendar_massage_sync.completed|${summary.calendarId}|${summary.detectedEvents}|${summary.errors}`,
    });

    return NextResponse.json({
      ok: true,
      summary,
      notificationSent,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Unknown calendar massage sync error";

    try {
      await sendCalendarMassageSyncSummary({
        summary: {
          calendarId:
            process.env.GOOGLE_CALENDAR_MASSAGE_CALENDAR_ID ?? "non_renseigne",
          detectedEvents: 0,
          processedGiftcards: 0,
          processedMassages: 0,
          skippedAlreadyProcessed: 0,
          skippedCancelled: 0,
          ignoredInvalid: 0,
          warnings: 0,
          errors: 1,
          usedSyncToken: false,
          syncTokenUpdated: false,
        },
        details: [
          {
            eventId: "run_error",
            summary: "Synchronisation globale",
            status: "error",
            message,
          },
        ],
      });
    } catch {
      // no-op: we still return the original cron error
    }

    logger.error({
      event: "calendar_massage_sync.failed",
      message,
      dedupeKey: `calendar_massage_sync.failed|${message}`,
    });

    return NextResponse.json(
      {
        ok: false,
        error: message,
      },
      { status: 500 },
    );
  }
}
