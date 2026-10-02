import fs from "fs";
import path from "path";
import {
  PDFDocument,
  StandardFonts,
  rgb,
  PDFFont,
  PDFPage,
  PDFImage,
} from "pdf-lib";

export type ReceiptFields = {
  nomDestinataire: string;
  nomAcheteur: string;
  soin: string;
  dateExpiration: string;
  idCarteCadeau: string;
  message: string;
};

const TEMPLATE_PATH = path.join(
  process.cwd(),
  "src",
  "lib",
  "templates",
  "templateCarteCadeau.pdf",
);

const TWEMOJI_ASSET_DIRECTORY = path.join(
  process.cwd(),
  "public",
  "assets",
  "twemoji",
  "72x72",
);
const EMOJI_GRAPHEME_PATTERN =
  /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20E3]/u;

export type EmojiSegment =
  | { type: "text"; value: string }
  | { type: "emoji"; value: string; assetKey: string };

export function parseEmoji(value: string): EmojiSegment[] {
  const segments: EmojiSegment[] = [];
  let textBuffer = "";
  const graphemes = new Intl.Segmenter(undefined, {
    granularity: "grapheme",
  }).segment(value);

  for (const { segment } of graphemes) {
    if (!EMOJI_GRAPHEME_PATTERN.test(segment)) {
      textBuffer += segment;
      continue;
    }

    if (textBuffer) {
      segments.push({ type: "text", value: textBuffer });
      textBuffer = "";
    }

    const normalizedForTwemoji = segment.includes("\u200d")
      ? segment
      : segment.replace(/\ufe0f/g, "");
    const assetKey = Array.from(normalizedForTwemoji)
      .map((character) => character.codePointAt(0)?.toString(16))
      .filter((codePoint): codePoint is string => Boolean(codePoint))
      .join("-");

    segments.push({ type: "emoji", value: segment, assetKey });
  }

  if (textBuffer) {
    segments.push({ type: "text", value: textBuffer });
  }

  return segments;
}

// Mapping de positions (x,y, size, fontName) par champ sur la page 1.
// Coordonnées depuis le coin inférieur gauche.
// Ajuste ces valeurs pour correspondre à ton template.
const DEFAULT_POSITIONS: Record<
  keyof Required<ReceiptFields>,
  { x: number; y: number; size?: number; color?: [number, number, number] }
> = {
  soin: { x: 126.5, y: 440, size: 12 },
  nomDestinataire: { x: 126.5, y: 394.9, size: 12 },
  nomAcheteur: { x: 126.5, y: 350, size: 12 },
  dateExpiration: { x: 126.5, y: 305.6, size: 12 },
  message: { x: 330, y: 330, size: 12 },
  idCarteCadeau: { x: 467.9, y: 305.6, size: 11 },
};

async function loadTemplateBytes(): Promise<Uint8Array> {
  if (!fs.existsSync(TEMPLATE_PATH)) {
    throw new Error(`Template PDF introuvable : ${TEMPLATE_PATH}`);
  }
  return fs.readFileSync(TEMPLATE_PATH);
}

async function embedFont(pdfDoc: PDFDocument): Promise<PDFFont> {
  return pdfDoc.embedFont(StandardFonts.Helvetica);
}

export async function downloadPDF(fields: ReceiptFields) {
  const date = new Date();
  const dateJourHeureMinute = `j${String(date.getDate()).padStart(
    2,
    "0",
  )} ${String(date.getHours()).padStart(2, "0")}h${String(
    date.getMinutes(),
  ).padStart(2, "0")}`;
  const outputPath = path.join(
    process.cwd(),
    "temp_test_pdf",
    `test_généré_${dateJourHeureMinute}.pdf`,
  );

  const pdf: Uint8Array = await generatePDF(fields);
  fs.writeFileSync(outputPath, pdf);

  console.log(`✅ PDF généré : ${outputPath}`);
}

/**
 * Génère un PDF à partir du template en incrustant les champs fournis.
 * Renvoie les bytes du PDF (Uint8Array).
 */
export async function generatePDF(fields: ReceiptFields): Promise<Uint8Array> {
  const templateBytes = await loadTemplateBytes();
  const pdfDoc = await PDFDocument.load(templateBytes);

  const font = await embedFont(pdfDoc);
  const italicFont = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  // Ciblage de la première page
  const pages = pdfDoc.getPages();
  const firstPage = pages[0];

  // Fonction utilitaire pour dessiner du texte avec fallback
  const draw = (
    text: string,
    x: number,
    y: number,
    size = 12,
    color = rgb(0, 0, 0),
  ) => {
    // clamp y to page bounds if necessary
    firstPage.drawText(text, {
      x,
      y,
      size,
      font,
      color,
    });
  };

  // Récupère les valeurs et dessine si présentes
  const {
    nomDestinataire,
    nomAcheteur,
    soin,
    dateExpiration,
    idCarteCadeau,
    message,
  } = fields;

  if (nomDestinataire) {
    const pos = DEFAULT_POSITIONS.nomDestinataire;
    draw(nomDestinataire, pos.x, pos.y, pos.size);
  }

  if (nomAcheteur) {
    const pos = DEFAULT_POSITIONS.nomAcheteur;
    draw(nomAcheteur, pos.x, pos.y, pos.size);
  }

  if (soin) {
    const pos = DEFAULT_POSITIONS.soin;
    draw(soin, pos.x, pos.y, pos.size);
  }

  if (dateExpiration) {
    const pos = DEFAULT_POSITIONS.dateExpiration;
    draw(dateExpiration, pos.x, pos.y, pos.size);
  }

  if (idCarteCadeau) {
    const pos = DEFAULT_POSITIONS.idCarteCadeau;
    draw(idCarteCadeau, pos.x, pos.y, pos.size);
  }

  // Si besoin d'ajouter du texte multi-lignes, tu peux implémenter un wrap simple ici.

  if (message) {
    const pos = DEFAULT_POSITIONS.message;
    const safeMessage = sanitizeText(message);
    // le message ne doit pas dépasser 250 caractères pour être sûr que tout rentre
    await drawJustifiedTextBlock({
      pdfDoc,
      page: firstPage,
      text: safeMessage,
      font: italicFont,
      fontSize: pos.size || 12,
      boxX: pos.x,
      boxY: pos.y,
      boxWidth: 190,
      boxHeight: 130,
    });
  }

  const bytes = await pdfDoc.save();
  return bytes;
}

function sanitizeText(input?: string | null): string {
  if (!input) return "";

  return input
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\t/g, " ")
    .slice(0, 800); // limite raisonnable pour une carte cadeau
}

/* ============================================================
   Wrap du texte selon une largeur donnée
   ============================================================ */
function wrapTextByWidth(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    const candidateWidth = font.widthOfTextAtSize(candidate, fontSize);

    if (candidateWidth <= maxWidth) {
      currentLine = candidate;
    } else {
      if (currentLine) lines.push(currentLine);
      currentLine = word;
    }
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines;
}

/* ============================================================
   Dessin du texte :
   - wrap automatique
   - hauteur max automatique
   - centrage vertical
   - centrage horizontal
   ============================================================ */
export function drawCenteredTextBlock({
  page,
  text,
  font,
  fontSize,
  boxX,
  boxY,
  boxWidth,
  boxHeight,
}: {
  page: any;
  text?: string | null;
  font: PDFFont;
  fontSize: number;
  boxX: number;
  boxY: number;
  boxWidth: number;
  boxHeight: number;
}) {
  const safeText = sanitizeText(text);
  if (!safeText) return;

  const lineHeight = fontSize * 1.3;

  // 1️⃣ wrap selon la largeur
  const wrappedLines = wrapTextByWidth(safeText, font, fontSize, boxWidth);

  // 2️⃣ calcul automatique du nombre max de lignes
  const maxLines = Math.floor(boxHeight / lineHeight);

  const visibleLines = wrappedLines.slice(0, maxLines);

  // 3️⃣ hauteur réelle du texte
  const textBlockHeight = visibleLines.length * lineHeight;

  // 4️⃣ point de départ vertical (centrage)
  const startY =
    boxY + (boxHeight - textBlockHeight) / 2 + textBlockHeight - fontSize;

  // 5️⃣ dessin ligne par ligne avec centrage horizontal
  visibleLines.forEach((line, index) => {
    const lineWidth = font.widthOfTextAtSize(line, fontSize);
    const centeredX = boxX + (boxWidth - lineWidth) / 2;

    page.drawText(line, {
      x: centeredX,
      y: startY - index * lineHeight,
      size: fontSize,
      font,
      color: rgb(0, 0, 0),
    });
  });
}

interface JustifiedTextOptions {
  pdfDoc: PDFDocument;
  page: PDFPage;
  text: string;
  font: PDFFont;
  fontSize: number;
  boxX: number;
  boxY: number;
  boxWidth: number;
  boxHeight: number;
  lineHeight?: number;
}

type PdfWord = {
  segments: EmojiSegment[];
  width: number;
};

function measureSegments(
  segments: EmojiSegment[],
  font: PDFFont,
  fontSize: number,
): number {
  return segments.reduce((width, segment) => {
    if (segment.type === "emoji") {
      return width + fontSize;
    }
    return width + font.widthOfTextAtSize(segment.value, fontSize);
  }, 0);
}

function createPdfWord(
  value: string,
  font: PDFFont,
  fontSize: number,
): PdfWord {
  const segments = parseEmoji(value);
  return {
    segments,
    width: measureSegments(segments, font, fontSize),
  };
}

function getLineWidth(words: PdfWord[], spaceWidth: number): number {
  return words.reduce(
    (width, word, index) => width + word.width + (index > 0 ? spaceWidth : 0),
    0,
  );
}

async function getEmojiImage(
  pdfDoc: PDFDocument,
  assetKey: string,
  imageCache: Map<string, PDFImage | null>,
): Promise<PDFImage | null> {
  const cachedImage = imageCache.get(assetKey);
  if (cachedImage !== undefined) return cachedImage;

  const assetPath = path.join(TWEMOJI_ASSET_DIRECTORY, `${assetKey}.png`);
  if (!fs.existsSync(assetPath)) {
    imageCache.set(assetKey, null);
    return null;
  }

  const image = await pdfDoc.embedPng(fs.readFileSync(assetPath));
  imageCache.set(assetKey, image);
  return image;
}

async function drawPdfWord({
  pdfDoc,
  page,
  word,
  x,
  y,
  font,
  fontSize,
  imageCache,
}: {
  pdfDoc: PDFDocument;
  page: PDFPage;
  word: PdfWord;
  x: number;
  y: number;
  font: PDFFont;
  fontSize: number;
  imageCache: Map<string, PDFImage | null>;
}): Promise<void> {
  let cursorX = x;

  for (const segment of word.segments) {
    if (segment.type === "text") {
      page.drawText(segment.value, { x: cursorX, y, size: fontSize, font });
      cursorX += font.widthOfTextAtSize(segment.value, fontSize);
      continue;
    }

    const image = await getEmojiImage(pdfDoc, segment.assetKey, imageCache);
    if (image) {
      page.drawImage(image, {
        x: cursorX,
        y: y - fontSize * 0.18,
        width: fontSize,
        height: fontSize,
      });
    }
    cursorX += fontSize;
  }
}

export async function drawJustifiedTextBlock({
  pdfDoc,
  page,
  text,
  font,
  fontSize,
  boxX,
  boxY,
  boxWidth,
  boxHeight,
  lineHeight = fontSize * 1.3,
}: JustifiedTextOptions) {
  if (!text.trim()) return;

  // --- 1. Découpage en mots
  const words = text
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((word) => createPdfWord(word, font, fontSize));
  const spaceWidth = font.widthOfTextAtSize(" ", fontSize);
  const lines: PdfWord[][] = [];
  let currentLine: PdfWord[] = [];

  for (const word of words) {
    const testWidth = getLineWidth([...currentLine, word], spaceWidth);

    if (testWidth > boxWidth && currentLine.length > 0) {
      lines.push(currentLine);
      currentLine = [word];
    } else {
      currentLine.push(word);
    }
  }
  if (currentLine.length) lines.push(currentLine);

  // --- 2. Limite de lignes par hauteur
  const maxLines = Math.floor(boxHeight / lineHeight);
  const visibleLines = lines.slice(0, maxLines);

  const isTruncated = lines.length > maxLines;

  // --- 3. Si tronqué → ajouter […]
  if (isTruncated && visibleLines.length > 0) {
    const ellipsis = createPdfWord("[…]", font, fontSize);

    const lastLine = [...visibleLines[visibleLines.length - 1]];

    while (lastLine.length > 0) {
      const testWidth = getLineWidth([...lastLine, ellipsis], spaceWidth);

      if (testWidth <= boxWidth) {
        lastLine.push(ellipsis);
        break;
      }

      lastLine.pop();
    }

    visibleLines[visibleLines.length - 1] = lastLine;
  }

  // --- 4. Centrage vertical
  const totalHeight = visibleLines.length * lineHeight;
  let y = boxY + boxHeight - (boxHeight - totalHeight) / 2 - fontSize;
  const imageCache = new Map<string, PDFImage | null>();

  // --- 5. Dessin ligne par ligne
  for (const [index, lineWords] of visibleLines.entries()) {
    const isLastLine = index === visibleLines.length - 1;
    const textWidth = getLineWidth(lineWords, spaceWidth);

    const x = boxX;

    if (!isLastLine && lineWords.length > 1) {
      // --- Justification
      const gaps = lineWords.length - 1;
      const extraSpace = (boxWidth - textWidth) / gaps;

      let cursorX = x;

      for (const [wordIndex, word] of lineWords.entries()) {
        await drawPdfWord({
          pdfDoc,
          page,
          word,
          x: cursorX,
          y,
          font,
          fontSize,
          imageCache,
        });
        cursorX +=
          word.width + spaceWidth + (wordIndex < gaps ? extraSpace : 0);
      }
    } else {
      // --- Dernière ligne (non justifiée)
      let cursorX = x;
      for (const [wordIndex, word] of lineWords.entries()) {
        await drawPdfWord({
          pdfDoc,
          page,
          word,
          x: cursorX,
          y,
          font,
          fontSize,
          imageCache,
        });
        cursorX +=
          word.width + (wordIndex < lineWords.length - 1 ? spaceWidth : 0);
      }
    }

    y -= lineHeight;
  }
}
