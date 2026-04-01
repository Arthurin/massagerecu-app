import { PDFDocument, PDFFont, StandardFonts, rgb } from "pdf-lib";

export type InvoiceAddress = {
  line1: string;
  line2?: string;
  postalCode: string;
  city: string;
  country?: string;
};

export type InvoicePdfInput = {
  invoiceNumber: string;
  issueDate: Date;
  saleOrServiceDate: Date;
  customerName: string;
  customerAddress?: InvoiceAddress | null;
  serviceLabel: string;
  quantity: number;
  unitPriceEur: number;
};

const SELLER_LINES = [
  "Massage Reçu",
  "Arthur FRIN Entrepreneur individuel",
  "1 Le Grand Long Pré",
  "35150 Brie",
  "massagerecu@gmail.com",
  "07 69 48 84 50",
];

const FOOTER_LINES = [
  "TVA non applicable, art. 293 B du CGI",
  "Dispensé d'immatriculation au registre du commerce et des sociétés (RCS)",
];

const FALLBACK_CUSTOMER_ADDRESS: InvoiceAddress = {
  line1: "Adresse client à compléter",
  postalCode: "00000",
  city: "Ville de test",
  country: "France",
};

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const LEFT_MARGIN = 48;
const RIGHT_MARGIN = 48;
const TOP_MARGIN = 48;
const BOTTOM_MARGIN = 54;

type DrawTextOptions = {
  text: string;
  x: number;
  y: number;
  font: PDFFont;
  size: number;
  color?: { red: number; green: number; blue: number };
};

type WrapTextOptions = {
  text: string;
  font: PDFFont;
  size: number;
  maxWidth: number;
};

function formatDate(value: Date): string {
  const day = String(value.getDate()).padStart(2, "0");
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const year = value.getFullYear();
  return `${day}/${month}/${year}`;
}

function formatEur(value: number): string {
  return `${value.toFixed(0)} EUR`;
}

function sanitizeLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function toRgb(r: number, g: number, b: number) {
  return rgb(r / 255, g / 255, b / 255);
}

function wrapText({ text, font, size, maxWidth }: WrapTextOptions): string[] {
  const clean = sanitizeLine(text);
  if (!clean) return [""];

  const words = clean.split(" ");
  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    const candidateWidth = font.widthOfTextAtSize(candidate, size);

    if (candidateWidth <= maxWidth) {
      currentLine = candidate;
      continue;
    }

    if (currentLine) {
      lines.push(currentLine);
    }
    currentLine = word;
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines;
}

function drawTextLine(
  page: import("pdf-lib").PDFPage,
  options: DrawTextOptions,
): void {
  const { text, x, y, font, size } = options;
  const color = options.color ?? { red: 0, green: 0, blue: 0 };
  page.drawText(text, {
    x,
    y,
    font,
    size,
    color: rgb(color.red, color.green, color.blue),
  });
}

function drawRightAlignedText(
  page: import("pdf-lib").PDFPage,
  {
    text,
    rightX,
    y,
    font,
    size,
    color,
  }: {
    text: string;
    rightX: number;
    y: number;
    font: PDFFont;
    size: number;
    color?: { red: number; green: number; blue: number };
  },
): void {
  const textWidth = font.widthOfTextAtSize(text, size);
  drawTextLine(page, {
    text,
    x: rightX - textWidth,
    y,
    font,
    size,
    color,
  });
}

function drawBlock(
  page: import("pdf-lib").PDFPage,
  lines: string[],
  x: number,
  yStart: number,
  font: PDFFont,
  size: number,
  lineHeight = size * 1.3,
) {
  let y = yStart;
  for (const line of lines) {
    drawTextLine(page, {
      text: line,
      x,
      y,
      font,
      size,
    });
    y -= lineHeight;
  }
  return y;
}

function getCustomerAddress(
  customerAddress?: InvoiceAddress | null,
): InvoiceAddress {
  if (!customerAddress) return FALLBACK_CUSTOMER_ADDRESS;
  return {
    line1: sanitizeLine(
      customerAddress.line1 || FALLBACK_CUSTOMER_ADDRESS.line1,
    ),
    line2: customerAddress.line2
      ? sanitizeLine(customerAddress.line2)
      : undefined,
    postalCode: sanitizeLine(
      customerAddress.postalCode || FALLBACK_CUSTOMER_ADDRESS.postalCode,
    ),
    city: sanitizeLine(customerAddress.city || FALLBACK_CUSTOMER_ADDRESS.city),
    country: customerAddress.country
      ? sanitizeLine(customerAddress.country)
      : FALLBACK_CUSTOMER_ADDRESS.country,
  };
}

function assertPositiveInteger(value: number, fieldName: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${fieldName} doit être un entier strictement positif`);
  }
}

function assertPositiveNumber(value: number, fieldName: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${fieldName} doit être un nombre strictement positif`);
  }
}

export async function generateInvoicePdf(
  input: InvoicePdfInput,
): Promise<Uint8Array> {
  if (!input.invoiceNumber.trim()) {
    throw new Error("invoiceNumber est obligatoire");
  }
  if (!input.customerName.trim()) {
    throw new Error("customerName est obligatoire");
  }
  if (!input.serviceLabel.trim()) {
    throw new Error("serviceLabel est obligatoire");
  }

  assertPositiveInteger(input.quantity, "quantity");
  assertPositiveNumber(input.unitPriceEur, "unitPriceEur");

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  let y = PAGE_HEIGHT - TOP_MARGIN;

  drawTextLine(page, {
    text: "FACTURE",
    x: LEFT_MARGIN,
    y,
    font: fontBold,
    size: 22,
    color: { red: 0.1, green: 0.1, blue: 0.1 },
  });

  const headerMetaX = PAGE_WIDTH - RIGHT_MARGIN - 210;
  const headerMetaSize = 11;

  drawTextLine(page, {
    text: `Facture n° : ${sanitizeLine(input.invoiceNumber)}`,
    x: headerMetaX,
    y: y - 4,
    font: fontRegular,
    size: headerMetaSize,
  });
  drawTextLine(page, {
    text: `Date d'émission : ${formatDate(input.issueDate)}`,
    x: headerMetaX,
    y: y - 20,
    font: fontRegular,
    size: headerMetaSize,
  });
  const saleDateLabel = "Date de la vente ou de la prestation de";
  const saleDateLabelLines = wrapText({
    text: saleDateLabel,
    font: fontRegular,
    size: headerMetaSize,
    maxWidth: 205,
  });
  let saleDateY = y - 36;
  for (const line of saleDateLabelLines) {
    drawTextLine(page, {
      text: line,
      x: headerMetaX,
      y: saleDateY,
      font: fontRegular,
      size: headerMetaSize,
    });
    saleDateY -= 12;
  }
  drawTextLine(page, {
    text: `services : ${formatDate(input.saleOrServiceDate)}`,
    x: headerMetaX,
    y: saleDateY,
    font: fontRegular,
    size: headerMetaSize,
  });

  y -= 56;

  drawTextLine(page, {
    text: "Prestataire",
    x: LEFT_MARGIN,
    y,
    font: fontBold,
    size: 12,
  });
  y -= 18;

  y = drawBlock(page, SELLER_LINES, LEFT_MARGIN, y, fontRegular, 11);
  y -= 20;

  drawTextLine(page, {
    text: "Client",
    x: LEFT_MARGIN,
    y,
    font: fontBold,
    size: 12,
  });
  y -= 18;

  const customerAddress = getCustomerAddress(input.customerAddress);
  const customerLines = [
    sanitizeLine(input.customerName),
    customerAddress.line1,
    ...(customerAddress.line2 ? [customerAddress.line2] : []),
    `${customerAddress.postalCode} ${customerAddress.city}`,
    customerAddress.country || "France",
  ];
  y = drawBlock(page, customerLines, LEFT_MARGIN, y, fontRegular, 11);
  y -= 22;

  const tableX = LEFT_MARGIN;
  const tableWidth = PAGE_WIDTH - LEFT_MARGIN - RIGHT_MARGIN;
  const tableHeaderHeight = 20;

  const colDesc = 280;
  const colQty = 65;
  const colUnit = 90;
  const colTotal = tableWidth - colDesc - colQty - colUnit;

  page.drawRectangle({
    x: tableX,
    y: y - tableHeaderHeight + 5,
    width: tableWidth,
    height: tableHeaderHeight,
    color: toRgb(240, 240, 240),
    borderColor: toRgb(190, 190, 190),
    borderWidth: 0.5,
  });

  drawTextLine(page, {
    text: "Description",
    x: tableX + 8,
    y: y - 9,
    font: fontBold,
    size: 10,
  });
  drawTextLine(page, {
    text: "Quantité",
    x: tableX + colDesc + 8,
    y: y - 9,
    font: fontBold,
    size: 10,
  });
  drawTextLine(page, {
    text: "Prix unitaire HT",
    x: tableX + colDesc + colQty + 8,
    y: y - 9,
    font: fontBold,
    size: 10,
  });
  drawTextLine(page, {
    text: "Montant",
    x: tableX + colDesc + colQty + colUnit + 8,
    y: y - 9,
    font: fontBold,
    size: 10,
  });

  y -= tableHeaderHeight + 6;

  const rowHeight = 24;
  const descriptionMaxWidth = colDesc - 16;
  const wrappedDescription = wrapText({
    text: input.serviceLabel,
    font: fontRegular,
    size: 10,
    maxWidth: descriptionMaxWidth,
  });
  const descriptionLine = wrappedDescription[0];

  page.drawRectangle({
    x: tableX,
    y: y - rowHeight + 6,
    width: tableWidth,
    height: rowHeight,
    borderColor: toRgb(210, 210, 210),
    borderWidth: 0.5,
  });

  drawTextLine(page, {
    text: descriptionLine,
    x: tableX + 8,
    y: y - 10,
    font: fontRegular,
    size: 10,
  });
  drawTextLine(page, {
    text: String(input.quantity),
    x: tableX + colDesc + 8,
    y: y - 10,
    font: fontRegular,
    size: 10,
  });
  drawTextLine(page, {
    text: formatEur(input.unitPriceEur),
    x: tableX + colDesc + colQty + 8,
    y: y - 10,
    font: fontRegular,
    size: 10,
  });

  const totalAmount = Number((input.unitPriceEur * input.quantity).toFixed(0));
  drawTextLine(page, {
    text: formatEur(totalAmount),
    x: tableX + colDesc + colQty + colUnit + 8,
    y: y - 10,
    font: fontRegular,
    size: 10,
  });

  y -= rowHeight + 28;

  const totalsX = tableX + colDesc + colQty;
  const totalsValueRightX = tableX + tableWidth - 8;
  drawTextLine(page, {
    text: "Total HT :",
    x: totalsX,
    y,
    font: fontBold,
    size: 11,
  });
  drawRightAlignedText(page, {
    text: formatEur(totalAmount),
    rightX: totalsValueRightX,
    y,
    font: fontRegular,
    size: 11,
  });
  y -= 16;

  drawTextLine(page, {
    text: "TVA :",
    x: totalsX,
    y,
    font: fontBold,
    size: 11,
  });
  drawRightAlignedText(page, {
    text: "0.00 EUR",
    rightX: totalsValueRightX,
    y,
    font: fontRegular,
    size: 11,
  });
  y -= 16;

  drawTextLine(page, {
    text: "Total TTC :",
    x: totalsX,
    y,
    font: fontBold,
    size: 11,
  });
  drawRightAlignedText(page, {
    text: formatEur(totalAmount),
    rightX: totalsValueRightX,
    y,
    font: fontBold,
    size: 11,
  });
  y -= 26;

  drawTextLine(page, {
    text: "Règlement : 45 jours fin de mois",
    x: LEFT_MARGIN,
    y,
    font: fontRegular,
    size: 10,
  });
  y -= 14;

  const latePaymentSentence =
    "En cas de retard de paiement, une pénalité de 3 fois le taux d'intérêt légal sera appliquée, à laquelle s'ajoutera une indemnité forfaitaire pour frais de recouvrement de 40 €.";
  const wrappedLatePaymentLines = wrapText({
    text: latePaymentSentence,
    font: fontRegular,
    size: 9,
    maxWidth: PAGE_WIDTH - LEFT_MARGIN - RIGHT_MARGIN,
  });
  drawBlock(page, wrappedLatePaymentLines, LEFT_MARGIN, y, fontRegular, 9, 12);

  const footerY = BOTTOM_MARGIN;
  drawTextLine(page, {
    text: FOOTER_LINES[0],
    x: LEFT_MARGIN,
    y: footerY,
    font: fontRegular,
    size: 9,
  });
  drawTextLine(page, {
    text: FOOTER_LINES[1],
    x: LEFT_MARGIN,
    y: footerY - 12,
    font: fontRegular,
    size: 9,
  });

  return pdfDoc.save();
}
