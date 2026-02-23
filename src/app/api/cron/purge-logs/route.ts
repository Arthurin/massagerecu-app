import { NextRequest, NextResponse } from "next/server";
import { purgeOldAppLogs } from "@/lib/db/appLogs";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api.cron.purge-logs");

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
      event: "app_logs.purge_unauthorized",
      message: "Unauthorized purge attempt",
      dedupeKey: "app_logs.purge_unauthorized",
    });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const days = Number(process.env.APP_LOG_RETENTION_DAYS ?? 30);
  const safeDays = Number.isFinite(days) && days > 0 ? Math.floor(days) : 30;

  try {
    const deletedCount = await purgeOldAppLogs(safeDays);
    logger.audit({
      event: "app_logs.purged",
      message: "Old app logs purged",
      context: {
        daysToKeep: safeDays,
        deletedCount,
      },
      dedupeKey: `app_logs.purged|${safeDays}`,
    });

    return NextResponse.json({
      ok: true,
      daysToKeep: safeDays,
      deletedCount,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown purge error";
    logger.error({
      event: "app_logs.purge_failed",
      message,
      context: {
        daysToKeep: safeDays,
      },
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
