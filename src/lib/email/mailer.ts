import nodemailer from "nodemailer";
import { createLogger } from "@/lib/logger";
import { sanitizeText, sanitizeRichHtml } from "@/lib/sanitizeInput";

const logger = createLogger("email.mailer");

type Attachment = {
  filename: string;
  path?: string;
  content?: Buffer;
  contentType?: string;
};

type SendMailParams = {
  to: string;
  subject: string;
  text?: string;
  html?: string;
  attachments?: Attachment[];
};

export async function sendMail({
  to,
  subject,
  text,
  html,
  attachments,
}: SendMailParams) {
  const { GMAIL_SENDER, GMAIL_APP_PASSWORD } = process.env;

  if (!GMAIL_SENDER || !GMAIL_APP_PASSWORD) {
    throw new Error("Missing SMTP Gmail environment variables");
  }

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: GMAIL_SENDER,
      pass: GMAIL_APP_PASSWORD,
    },
  });

  const mailOptions = {
    from: `"Massage Recu" <${GMAIL_SENDER}>`,
    replyTo: GMAIL_SENDER,
    to: sanitizeText(to),
    subject: sanitizeText(subject),
    text: text ? sanitizeText(text) : undefined,
    html: html ? sanitizeRichHtml(html) : undefined,
    headers: {
      "Content-Language": "fr",
    },
    encoding: "utf-8",
    attachments,
  };

  try {
    const result = await transporter.sendMail(mailOptions);
    const normalizedSubject = sanitizeText(subject);
    const normalizedTo = sanitizeText(to);

    logger.audit({
      event: "mail.sent",
      message: "Email sent",
      dedupeKey: `mail.sent|${normalizedTo}|${normalizedSubject}|${result.messageId}`,
      context: {
        to: normalizedTo,
        subject: normalizedSubject,
      },
    });
    return;
  } catch (error) {
    logger.error({
      event: "mail.send_failed",
      message: error instanceof Error ? error.message : String(error),
      context: {
        to,
      },
      dedupeKey: `mail.send_failed|${to}`,
    });
    throw error;
  }
}
