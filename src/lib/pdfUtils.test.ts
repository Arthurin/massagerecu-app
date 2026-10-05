import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { drawJustifiedTextBlock, generatePDF, parseEmoji } from "./pdfUtils";

describe("parseEmoji", () => {
  it("conserve les sequences emoji complexes en segments uniques", () => {
    expect(parseEmoji("Bonjour ❤️ 👍🏽 👨‍👩‍👧‍👦 !")).toEqual([
      { type: "text", value: "Bonjour " },
      { type: "emoji", value: "❤️", assetKey: "2764" },
      { type: "text", value: " " },
      { type: "emoji", value: "👍🏽", assetKey: "1f44d-1f3fd" },
      { type: "text", value: " " },
      {
        type: "emoji",
        value: "👨‍👩‍👧‍👦",
        assetKey: "1f468-200d-1f469-200d-1f467-200d-1f466",
      },
      { type: "text", value: " !" },
    ]);
  });
});

describe("drawJustifiedTextBlock", () => {
  it("dessine du texte et des emojis Twemoji sans erreur d'encodage WinAnsi", async () => {
    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([400, 240]);
    const font = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

    await expect(
      drawJustifiedTextBlock({
        pdfDoc,
        page,
        text: "Une pensée ❤️ avec un pouce 👍🏽 pour toute la famille 👨‍👩‍👧‍👦.",
        font,
        fontSize: 12,
        boxX: 30,
        boxY: 30,
        boxWidth: 340,
        boxHeight: 180,
      }),
    ).resolves.toBeUndefined();

    const bytes = await pdfDoc.save();
    expect(bytes.length).toBeGreaterThan(1_000);
  });

  it("génère une carte cadeau dont le message contient des emojis", async () => {
    const bytes = await generatePDF({
      nomDestinataire: "Agnès Varda",
      nomAcheteur: "Jean Dupont",
      soin: "Massage de 1h",
      dateExpiration: "01/04/2027",
      idCarteCadeau: "CC-TEST",
      message: "Profite de ce moment ❤️ 👍🏽 👨‍👩‍👧‍👦",
    });

    expect(bytes.length).toBeGreaterThan(1_000);
  });
});
