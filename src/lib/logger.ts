import { AppLogLevel, insertAppLog } from "@/lib/db/appLogs";

type LogContext = Record<string, unknown>;

type LogInput = {
  event: string;
  message?: string;
  context?: LogContext;
  paymentIntentId?: string;
  giftcardId?: string;
  dedupeKey?: string;
  persist?: boolean;
};

const PERSISTED_LEVELS = new Set<AppLogLevel>(["warn", "error", "audit"]);
const SENSITIVE_KEY_RE = /(password|pass|token|secret|authorization|cookie)/i;
const DEDUPE_TTL_MS = 30_000;
const MAX_MESSAGE_LENGTH = 500;
const MAX_STRING_LENGTH = 300;
const MAX_CONTEXT_DEPTH = 4;
const MAX_CONTEXT_KEYS = 25;
const MAX_CONTEXT_JSON_LENGTH = 1_500;

const dedupeMemory = new Map<string, number>();

function truncateString(input: string, maxLength: number): string {
  if (input.length <= maxLength) return input;
  return `${input.slice(0, Math.max(0, maxLength - 3))}...`;
}

function sanitizeValue(
  value: unknown,
  depth: number,
  seen: WeakSet<object>,
): unknown {
  if (value == null) return value;
  if (typeof value === "string") return truncateString(value, MAX_STRING_LENGTH);
  if (typeof value === "number" || typeof value === "boolean") return value;

  if (value instanceof Date) return value.toISOString();

  if (value instanceof Error) {
    return {
      name: value.name,
      message: truncateString(value.message || "Unknown error", MAX_STRING_LENGTH),
    };
  }

  if (depth >= MAX_CONTEXT_DEPTH) {
    return "[depth-truncated]";
  }

  if (typeof value !== "object") {
    return String(value);
  }

  if (seen.has(value as object)) {
    return "[circular]";
  }

  seen.add(value as object);

  if (Array.isArray(value)) {
    return value.slice(0, MAX_CONTEXT_KEYS).map((item) => {
      return sanitizeValue(item, depth + 1, seen);
    });
  }

  const objectValue = value as Record<string, unknown>;
  const output: Record<string, unknown> = {};
  let count = 0;

  for (const [key, nestedValue] of Object.entries(objectValue)) {
    if (count >= MAX_CONTEXT_KEYS) {
      output._truncated = true;
      break;
    }

    output[key] = SENSITIVE_KEY_RE.test(key)
      ? "[redacted]"
      : sanitizeValue(nestedValue, depth + 1, seen);
    count += 1;
  }

  return output;
}

function normalizeContext(context?: LogContext): LogContext | undefined {
  if (!context) return undefined;

  const normalized = sanitizeValue(context, 0, new WeakSet()) as LogContext;
  const asText = JSON.stringify(normalized);

  if (!asText || asText.length <= MAX_CONTEXT_JSON_LENGTH) {
    return normalized;
  }

  return {
    _truncated: true,
    preview: truncateString(asText, MAX_CONTEXT_JSON_LENGTH),
  };
}

function shouldPersistToDb(level: AppLogLevel, input: LogInput): boolean {
  if (input.persist !== undefined) return input.persist;
  return PERSISTED_LEVELS.has(level);
}

function shouldSkipByDedupe(dedupeKey?: string): boolean {
  if (!dedupeKey) return false;

  const now = Date.now();
  const lastAt = dedupeMemory.get(dedupeKey);
  if (lastAt && now - lastAt < DEDUPE_TTL_MS) {
    return true;
  }

  dedupeMemory.set(dedupeKey, now);

  if (dedupeMemory.size > 500) {
    for (const [key, timestamp] of dedupeMemory.entries()) {
      if (now - timestamp > DEDUPE_TTL_MS) {
        dedupeMemory.delete(key);
      }
    }
  }

  return false;
}

function getDefaultDedupeKey(source: string, level: AppLogLevel, input: LogInput) {
  if (input.dedupeKey) return input.dedupeKey;
  return `${source}|${level}|${input.event}|${input.message ?? ""}`.slice(0, 200);
}

function writeConsole(level: AppLogLevel, source: string, input: LogInput) {
  const safeContext = normalizeContext(input.context);
  const payload = {
    ts: new Date().toISOString(),
    source,
    level,
    event: input.event,
    message: input.message,
    paymentIntentId: input.paymentIntentId,
    giftcardId: input.giftcardId,
    context: safeContext,
  };

  if (level === "error") {
    console.error(payload);
    return;
  }

  if (level === "warn") {
    console.warn(payload);
    return;
  }

  console.log(payload);
}

async function writeDb(level: AppLogLevel, source: string, input: LogInput) {
  const dedupeKey = getDefaultDedupeKey(source, level, input);
  if (shouldSkipByDedupe(dedupeKey)) return;

  try {
    await insertAppLog({
      level,
      source,
      event: input.event,
      message: input.message ? truncateString(input.message, MAX_MESSAGE_LENGTH) : null,
      paymentIntentId: input.paymentIntentId ?? null,
      giftcardId: input.giftcardId ?? null,
      dedupeKey,
      context: normalizeContext(input.context) ?? null,
    });
  } catch (dbErr) {
    console.error({
      ts: new Date().toISOString(),
      source: "logger",
      level: "error",
      event: "db_write_failed",
      message: "Failed to persist log in app_logs",
      context: sanitizeValue(dbErr, 0, new WeakSet()),
    });
  }
}

function log(level: AppLogLevel, source: string, input: LogInput) {
  writeConsole(level, source, input);

  if (!shouldPersistToDb(level, input)) return;

  void writeDb(level, source, input);
}

export function createLogger(source: string) {
  return {
    debug: (input: LogInput) => log("debug", source, input),
    info: (input: LogInput) => log("info", source, input),
    warn: (input: LogInput) => log("warn", source, input),
    error: (input: LogInput) => log("error", source, input),
    audit: (input: LogInput) => log("audit", source, input),
  };
}
