import { sendMail } from "@/lib/email/mailer";
import {
  CalendarMassageSyncDetail,
  CalendarMassageSyncSummary,
} from "@/lib/calendarMassage/runCalendarMassageSync";

type SendCalendarMassageSyncSummaryInput = {
  summary: CalendarMassageSyncSummary;
  details: CalendarMassageSyncDetail[];
};

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Variable d'environnement manquante: ${name}`);
  }
  return value.trim();
}

function formatDateTimeFr(value: Date): string {
  const day = String(value.getDate()).padStart(2, "0");
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const year = value.getFullYear();
  const hour = String(value.getHours()).padStart(2, "0");
  const minute = String(value.getMinutes()).padStart(2, "0");
  return `${day}/${month}/${year} ${hour}:${minute}`;
}

function buildTextBody(
  summary: CalendarMassageSyncSummary,
  details: CalendarMassageSyncDetail[],
): string {
  const lines: string[] = [];

  lines.push("Synchronisation Google Calendar - massages");
  lines.push("");
  lines.push(`Date: ${formatDateTimeFr(new Date())}`);
  lines.push(`Agenda: ${summary.calendarId}`);
  lines.push(`Evenements detectes: ${summary.detectedEvents}`);
  lines.push(`Cartes cadeau traitees: ${summary.processedGiftcards}`);
  lines.push(`Massages factures: ${summary.processedMassages}`);
  lines.push(`Ignorés (invalides): ${summary.ignoredInvalid}`);
  lines.push(`Ignorés (deja traites): ${summary.skippedAlreadyProcessed}`);
  lines.push(`Annules: ${summary.skippedCancelled}`);
  lines.push(`Warnings: ${summary.warnings}`);
  lines.push(`Erreurs: ${summary.errors}`);
  lines.push(`Sync token utilise: ${summary.usedSyncToken ? "oui" : "non"}`);
  lines.push(
    `Sync token mis a jour: ${summary.syncTokenUpdated ? "oui" : "non"}`,
  );
  lines.push("");
  lines.push("Details:");

  for (const detail of details.slice(0, 80)) {
    lines.push(
      `- [${detail.status}] ${detail.eventId} | ${detail.summary} | ${detail.message}`,
    );
  }

  if (details.length > 80) {
    lines.push(`- ... (${details.length - 80} detail(s) supplementaire(s))`);
  }

  return lines.join("\n");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildHtmlBody(
  summary: CalendarMassageSyncSummary,
  details: CalendarMassageSyncDetail[],
): string {
  const detailItems = details
    .slice(0, 80)
    .map((detail) => {
      return `<li><strong>${escapeHtml(detail.status)}</strong> - ${escapeHtml(detail.eventId)} - ${escapeHtml(detail.summary)} - ${escapeHtml(detail.message)}</li>`;
    })
    .join("");

  const extraDetails =
    details.length > 80
      ? `<p style=\"margin:12px 0 0 0;\">... ${details.length - 80} detail(s) supplementaire(s)</p>`
      : "";

  return `
<!doctype html>
<html lang="fr">
  <body style="font-family:Arial,Helvetica,sans-serif;background:#f7f4ef;color:#2b2b2b;padding:24px;">
    <table role="presentation" cellspacing="0" cellpadding="0" style="max-width:860px;width:100%;background:#ffffff;border:1px solid #e7dfd2;border-radius:12px;">
      <tr>
        <td style="padding:20px 24px;border-bottom:1px solid #eee4d4;">
          <h1 style="margin:0;font-size:22px;color:#1f2937;">Synchronisation Google Calendar - massages</h1>
          <p style="margin:10px 0 0 0;font-size:14px;color:#4b5563;">Date: ${escapeHtml(formatDateTimeFr(new Date()))}</p>
        </td>
      </tr>
      <tr>
        <td style="padding:20px 24px;">
          <p style="margin:0 0 8px 0;">Agenda: <strong>${escapeHtml(summary.calendarId)}</strong></p>
          <p style="margin:0 0 8px 0;">Evenements detectes: <strong>${summary.detectedEvents}</strong></p>
          <p style="margin:0 0 8px 0;">Cartes cadeau traitees: <strong>${summary.processedGiftcards}</strong></p>
          <p style="margin:0 0 8px 0;">Massages factures: <strong>${summary.processedMassages}</strong></p>
          <p style="margin:0 0 8px 0;">Ignores invalides: <strong>${summary.ignoredInvalid}</strong></p>
          <p style="margin:0 0 8px 0;">Ignores deja traites: <strong>${summary.skippedAlreadyProcessed}</strong></p>
          <p style="margin:0 0 8px 0;">Annules: <strong>${summary.skippedCancelled}</strong></p>
          <p style="margin:0 0 8px 0;">Warnings: <strong>${summary.warnings}</strong></p>
          <p style="margin:0 0 8px 0;">Erreurs: <strong>${summary.errors}</strong></p>
          <p style="margin:0 0 8px 0;">Sync token utilise: <strong>${summary.usedSyncToken ? "oui" : "non"}</strong></p>
          <p style="margin:0 0 16px 0;">Sync token mis a jour: <strong>${summary.syncTokenUpdated ? "oui" : "non"}</strong></p>

          <h2 style="margin:0 0 8px 0;font-size:16px;color:#1f2937;">Details</h2>
          <ul style="margin:0 0 16px 18px;padding:0;">${detailItems}</ul>
          ${extraDetails}
        </td>
      </tr>
    </table>
  </body>
</html>
`;
}

export async function sendCalendarMassageSyncSummary(
  input: SendCalendarMassageSyncSummaryInput,
): Promise<void> {
  const to = requiredEnv("ENV_MAIL_NOTIFICATIONS");
  const now = new Date();
  const subject = `[ADMIN][SYNC CALENDAR] Massages ${formatDateTimeFr(now)}`;

  await sendMail({
    to,
    subject,
    text: buildTextBody(input.summary, input.details),
    html: buildHtmlBody(input.summary, input.details),
  });
}
