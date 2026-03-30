import { google } from "googleapis";
import { sanitizeText } from "@/lib/sanitizeInput";
import { createLogger } from "@/lib/logger";

const logger = createLogger("recipe_book");

const DEFAULT_SHEET_NAME = "LivreRecettes";
const DEFAULT_PAYMENT_METHOD = "Carte bancaire";
const DEFAULT_REGISTER = "prestations de services";
const HEADERS = [
  "Date",
  "Label",
  "Commentaire",
  "Montant",
  "Moyen de paiement",
  "Registre",
  "PaymentIntentId",
] as const;

type SheetsClient = ReturnType<typeof google.sheets>;

export type RecipeBookEntryInput = {
  paymentIntentId: string;
  date: Date;
  label: string;
  comment: string;
  amountEur: number;
  paymentMethod?: string;
  register?: string;
};

export type RecipeBookAppendResult =
  | {
      appended: true;
      rowNumber: number | null;
      sheetName: string;
    }
  | {
      appended: false;
      reason: "duplicate";
      sheetName: string;
    };

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Variable d'environnement manquante: ${name}`);
  }
  return value.trim();
}

function getSheetName(): string {
  return (
    process.env.GOOGLE_SHEETS_RECIPE_SHEET_NAME?.trim() || DEFAULT_SHEET_NAME
  );
}

function getSheetsClient(): SheetsClient {
  const auth = new google.auth.JWT({
    email: requiredEnv("GOOGLE_SHEETS_CLIENT_EMAIL"),
    key: requiredEnv("GOOGLE_SHEETS_PRIVATE_KEY").replace(/\\n/g, "\n"),
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });

  return google.sheets({ version: "v4", auth });
}

function safeSheetText(value: string): string {
  const sanitized = sanitizeText(value).replace(/\s+/g, " ").trim();
  if (!sanitized) return "";

  // Evite l'evaluation d'une formule si un texte commence par = + - @
  if (/^[=+\-@]/.test(sanitized)) {
    return `'${sanitized}`;
  }

  return sanitized;
}

function formatDateFr(value: Date): string {
  const day = String(value.getDate()).padStart(2, "0");
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const year = value.getFullYear();
  return `${day}-${month}-${year}`;
}

function formatAmountFr(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("amountEur doit etre un nombre strictement positif");
  }
  return value.toFixed(2).replace(".", ",");
}

function parseUpdatedRowNumber(updatedRange?: string | null): number | null {
  if (!updatedRange) return null;

  const match = updatedRange.match(/![A-Z]+(\d+):[A-Z]+(\d+)/);
  if (!match) return null;

  return Number(match[1]) || null;
}

async function ensureSheetExists(
  sheets: SheetsClient,
  spreadsheetId: string,
  sheetName: string,
) {
  const spreadsheet = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: "sheets.properties.title",
  });

  const exists = (spreadsheet.data.sheets || []).some((sheet: any) => {
    return sheet.properties?.title === sheetName;
  });

  if (exists) return;

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          addSheet: {
            properties: {
              title: sheetName,
            },
          },
        },
      ],
    },
  });
}

async function ensureHeaders(
  sheets: SheetsClient,
  spreadsheetId: string,
  sheetName: string,
) {
  const headerRange = `${sheetName}!A1:G1`;
  const currentHeaders = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: headerRange,
  });

  const row = currentHeaders.data.values?.[0] || [];
  const hasExpectedHeaders = HEADERS.every(
    (header, index) => row[index] === header,
  );

  if (hasExpectedHeaders) return;

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: headerRange,
    valueInputOption: "RAW",
    requestBody: {
      values: [Array.from(HEADERS)],
    },
  });
}

async function isPaymentIntentAlreadyLogged(
  sheets: SheetsClient,
  spreadsheetId: string,
  sheetName: string,
  paymentIntentId: string,
): Promise<boolean> {
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${sheetName}!G2:G`,
  });

  const rows = response.data.values || [];
  return rows.some((row: any[]) => row[0] === paymentIntentId);
}

export async function appendRecipeBookEntry(
  input: RecipeBookEntryInput,
): Promise<RecipeBookAppendResult> {
  const spreadsheetId = requiredEnv("GOOGLE_SHEETS_SPREADSHEET_ID");
  const sheetName = getSheetName();
  const paymentIntentId = safeSheetText(input.paymentIntentId);

  if (!paymentIntentId) {
    throw new Error("paymentIntentId est obligatoire");
  }

  const sheets = getSheetsClient();
  await ensureSheetExists(sheets, spreadsheetId, sheetName);
  await ensureHeaders(sheets, spreadsheetId, sheetName);

  const duplicate = await isPaymentIntentAlreadyLogged(
    sheets,
    spreadsheetId,
    sheetName,
    paymentIntentId,
  );
  if (duplicate) {
    logger.audit({
      event: "recipe_book.duplicate_skip",
      message: "PaymentIntent deja present dans le livre de recettes",
      paymentIntentId,
    });

    return {
      appended: false,
      reason: "duplicate",
      sheetName,
    };
  }

  const rowValues = [
    formatDateFr(input.date),
    safeSheetText(input.label),
    safeSheetText(input.comment),
    formatAmountFr(input.amountEur),
    safeSheetText(input.paymentMethod || DEFAULT_PAYMENT_METHOD),
    safeSheetText(input.register || DEFAULT_REGISTER),
    paymentIntentId,
  ];

  const appendResponse = await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `${sheetName}!A:G`,
    valueInputOption: "USER_ENTERED",
    requestBody: {
      values: [rowValues],
    },
  });

  const rowNumber = parseUpdatedRowNumber(
    appendResponse.data.updates?.updatedRange || null,
  );

  logger.audit({
    event: "recipe_book.entry_appended",
    message: "Entree ajoutee dans le livre de recettes",
    paymentIntentId,
    context: {
      rowNumber,
      sheetName,
      amount: rowValues[3],
    },
  });

  return {
    appended: true,
    rowNumber,
    sheetName,
  };
}
