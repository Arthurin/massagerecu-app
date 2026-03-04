import { NextResponse } from "next/server";
import { upsertNewsletterSubscriber } from "@/lib/db/newsletter";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api.subscribe-newsletter");

const NEWSLETTER_EMAIL_FIELD = "email";
const NEWSLETTER_SOURCE_FIELD = "source";
const HONEYPOT_FIELD = "company";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const runtime = "nodejs";

function normalizeEmail(value: FormDataEntryValue | null): string {
  return String(value ?? "").trim().toLowerCase();
}

function normalizeSource(value: FormDataEntryValue | null): string {
  const raw = String(value ?? "").trim();
  if (!raw || raw.length > 120) return "unknown";
  if (!raw.startsWith("/")) return "unknown";
  return raw;
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const honeypot = String(formData.get(HONEYPOT_FIELD) ?? "").trim();

    // Bot trap: ignore silently and return success to avoid signal.
    if (honeypot.length > 0) {
      return NextResponse.json({ ok: true }, { status: 202 });
    }

    const email = normalizeEmail(formData.get(NEWSLETTER_EMAIL_FIELD));
    const source = normalizeSource(formData.get(NEWSLETTER_SOURCE_FIELD));

    if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { ok: false, error: "Adresse email invalide" },
        { status: 400 },
      );
    }

    const inserted = await upsertNewsletterSubscriber(email, `footer:${source}`);

    logger.audit({
      event: inserted
        ? "newsletter.subscriber_created"
        : "newsletter.subscriber_exists",
      message: inserted
        ? "Newsletter subscriber created"
        : "Newsletter subscriber already exists",
      context: { email, source },
      dedupeKey: `newsletter.subscribe|${email}`,
    });

    return NextResponse.json({ ok: true, inserted }, { status: 200 });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Unknown newsletter error";

    logger.error({
      event: "newsletter.subscribe_failed",
      message,
    });

    return NextResponse.json(
      { ok: false, error: "Erreur serveur" },
      { status: 500 },
    );
  }
}
