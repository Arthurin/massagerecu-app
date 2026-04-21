import { sendMail } from "@/lib/email/mailer";
import {
  CalendarMassageSyncAttachment,
  CalendarMassageSyncDetail,
  CalendarMassageSyncSummary,
} from "@/lib/calendarMassage/runCalendarMassageSync";

type SendCalendarMassageSyncSummaryInput = {
  summary: CalendarMassageSyncSummary;
  details: CalendarMassageSyncDetail[];
  attachments?: CalendarMassageSyncAttachment[];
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

function formatDateFr(value: Date): string {
  const day = String(value.getDate()).padStart(2, "0");
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const year = value.getFullYear();
  return `${day}/${month}/${year}`;
}

function formatDayMonthFr(value: Date): string {
  const day = String(value.getDate()).padStart(2, "0");
  const month = String(value.getMonth() + 1).padStart(2, "0");
  return `${day}/${month}`;
}

function normalizeTitleForSubject(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function shorten(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, Math.max(0, maxLength - 3))}...`;
}

function buildProcessedTitlesLabel(
  details: CalendarMassageSyncDetail[],
): string {
  const processedTitles = details
    .filter((detail) => detail.status.startsWith("processed_"))
    .map((detail) => normalizeTitleForSubject(detail.summary))
    .filter((title) => title.length > 0);

  const uniqueTitles: string[] = [];
  for (const title of processedTitles) {
    if (!uniqueTitles.includes(title)) {
      uniqueTitles.push(title);
    }
  }

  if (uniqueTitles.length === 0) {
    return "Aucun \u00E9v\u00E9nement trait\u00E9";
  }

  const maxTitlesInSubject = 3;
  const visibleTitles = uniqueTitles
    .slice(0, maxTitlesInSubject)
    .map((title) => shorten(title, 42));

  const suffix =
    uniqueTitles.length > maxTitlesInSubject
      ? ` +${uniqueTitles.length - maxTitlesInSubject}`
      : "";

  return `${visibleTitles.join(" | ")}${suffix}`;
}

function buildTextBody(
  summary: CalendarMassageSyncSummary,
  details: CalendarMassageSyncDetail[],
): string {
  const lines: string[] = [];

  lines.push("Synchronisation Google Calendar - massages");
  lines.push("");
  lines.push(`Date : ${formatDateTimeFr(new Date())}`);
  lines.push(
    `\u00C9v\u00E9nements d\u00E9tect\u00E9s : ${summary.detectedEvents}`,
  );
  lines.push(`Cartes cadeaux trait\u00E9es : ${summary.processedGiftcards}`);
  lines.push(`Massages factur\u00E9s : ${summary.processedMassages}`);
  lines.push(`Ignor\u00E9s (invalides) : ${summary.ignoredInvalid}`);
  lines.push(
    `Ignor\u00E9s (d\u00E9j\u00E0 trait\u00E9s) : ${summary.skippedAlreadyProcessed}`,
  );
  lines.push(`Annul\u00E9s : ${summary.skippedCancelled}`);
  lines.push(`Avertissements : ${summary.warnings}`);
  lines.push(`Erreurs : ${summary.errors}`);
  lines.push(
    `Sync token utilis\u00E9 : ${summary.usedSyncToken ? "oui" : "non"}`,
  );
  lines.push(
    `Sync token mis \u00E0 jour : ${summary.syncTokenUpdated ? "oui" : "non"}`,
  );
  lines.push("");
  lines.push("D\u00E9tails :");

  for (const detail of details.slice(0, 80)) {
    const eventDateLabel = detail.eventStartDate
      ? formatDateFr(detail.eventStartDate)
      : "date inconnue";
    lines.push(`- ${eventDateLabel} | ${detail.summary} : ${detail.message}`);
  }

  if (details.length > 80) {
    lines.push(
      `- ... (${details.length - 80} d\u00E9tail(s) suppl\u00E9mentaire(s))`,
    );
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
      const eventDateLabel = detail.eventStartDate
        ? formatDateFr(detail.eventStartDate)
        : "date inconnue";
      return `<li>${escapeHtml(eventDateLabel)} | ${escapeHtml(detail.summary)} : ${escapeHtml(detail.message)}</li>`;
    })
    .join("");

  const extraDetails =
    details.length > 80
      ? `<p style="margin:12px 0 0 0;">... ${details.length - 80} d\u00E9tail(s) suppl\u00E9mentaire(s)</p>`
      : "";

  return `
<!doctype html>
<html lang="fr">
  <body style="font-family:Arial,Helvetica,sans-serif;background:#f7f4ef;color:#2b2b2b;padding:24px;">
    <table role="presentation" cellspacing="0" cellpadding="0" style="max-width:860px;width:100%;background:#ffffff;border:1px solid #e7dfd2;border-radius:12px;">
      <tr>
        <td style="padding:20px 24px;border-bottom:1px solid #eee4d4;">
          <h1 style="margin:0;font-size:22px;color:#1f2937;">Synchronisation Google Calendar - massages</h1>
          <p style="margin:10px 0 0 0;font-size:14px;color:#4b5563;">Date : ${escapeHtml(formatDateTimeFr(new Date()))}</p>
        </td>
      </tr>
      <tr>
        <td style="padding:20px 24px;"> 
        
          <h2 style="margin:0 0 8px 0;font-size:16px;color:#1f2937;">D\u00E9tails</h2>
            <ul style="margin:0 0 16px 18px;padding:0;">${detailItems}</ul>
          ${extraDetails}
          
          <p style="margin:0 0 8px 0;">\u00C9v\u00E9nements d\u00E9tect\u00E9s : <strong>${summary.detectedEvents}</strong></p>
          <p style="margin:0 0 8px 0;">Cartes cadeaux trait\u00E9es : <strong>${summary.processedGiftcards}</strong></p>
          <p style="margin:0 0 8px 0;">Massages factur\u00E9s : <strong>${summary.processedMassages}</strong></p>
          <p style="margin:0 0 8px 0;">Ignor\u00E9s invalides : <strong>${summary.ignoredInvalid}</strong></p>
          <p style="margin:0 0 8px 0;">Ignor\u00E9s d\u00E9j\u00E0 trait\u00E9s : <strong>${summary.skippedAlreadyProcessed}</strong></p>
          <p style="margin:0 0 8px 0;">Annul\u00E9s : <strong>${summary.skippedCancelled}</strong></p>
          <p style="margin:0 0 8px 0;">Avertissements : <strong>${summary.warnings}</strong></p>
          <p style="margin:0 0 8px 0;">Erreurs : <strong>${summary.errors}</strong></p>
          <p style="margin:0 0 8px 0;">Sync token utilis\u00E9 : <strong>${summary.usedSyncToken ? "oui" : "non"}</strong></p>
          <p style="margin:0 0 16px 0;">Sync token mis \u00E0 jour : <strong>${summary.syncTokenUpdated ? "oui" : "non"}</strong></p>

         
        </td>
      </tr>
    </table>
  </body>
</html>
`;
}

function buildErrorAlertText(
  summary: CalendarMassageSyncSummary,
  details: CalendarMassageSyncDetail[],
): string {
  const lines: string[] = [];
  const errors = details.filter((detail) => detail.status === "error");

  lines.push(
    "Erreur de traitement detectee pendant la synchronisation Google Calendar.",
  );
  lines.push("");
  lines.push(`Date : ${formatDateTimeFr(new Date())}`);
  lines.push(`Agenda : ${summary.calendarId}`);
  lines.push(`Erreurs : ${summary.errors}`);
  lines.push("");

  for (const error of errors.slice(0, 20)) {
    lines.push(`- ${error.summary} (${error.eventId}) : ${error.message}`);
  }

  return lines.join("\n");
}

export async function sendCalendarMassageSyncSummary(
  input: SendCalendarMassageSyncSummaryInput,
): Promise<void> {
  const to = requiredEnv("ENV_MAIL_NOTIFICATIONS");
  const now = new Date();
  const dayMonth = formatDayMonthFr(now);
  const processedTitlesLabel = buildProcessedTitlesLabel(input.details);
  const summarySubject = `[ADMIN][SYNC ${dayMonth}] ${processedTitlesLabel}`;

  const attachments =
    input.attachments && input.attachments.length > 0
      ? input.attachments.map((attachment) => ({
          filename: attachment.fileName,
          content: Buffer.from(attachment.pdfBytes),
          contentType: "application/pdf",
        }))
      : undefined;

  await sendMail({
    to,
    subject: summarySubject,
    text: buildTextBody(input.summary, input.details),
    html: buildHtmlBody(input.summary, input.details),
    attachments,
  });

  if (input.summary.errors > 0) {
    const errorSubject = `[ADMIN][SYNC ${dayMonth}] Erreur de traitement`;
    const errorText = buildErrorAlertText(input.summary, input.details);

    await sendMail({
      to,
      subject: errorSubject,
      text: errorText,
      html: `<pre style="font-family:Arial,Helvetica,sans-serif;white-space:pre-wrap;">${escapeHtml(errorText)}</pre>`,
    });
  }
}
