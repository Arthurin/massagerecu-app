import sanitizeHtml from "sanitize-html";

/**
 * Nettoie une chaîne de texte en supprimant toute balise HTML ou attribut dangereux.
 * À utiliser pour les sujets, adresses email, textes simples, etc.
 */
export function sanitizeText(input: string): string {
  return sanitizeHtml(input, { allowedTags: [], allowedAttributes: {} }).trim();
}

/**
 * Nettoie un contenu HTML tout en autorisant une mise en forme basique.
 * À utiliser uniquement si tu veux envoyer des emails HTML enrichis.
 */
export function sanitizeRichHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      "html",
      "body",
      "table",
      "thead",
      "tbody",
      "tr",
      "td",
      "th",
      "div",
      "span",
      "h1",
      "h2",
      "h3",
      "p",
      "a",
      "br",
      "ul",
      "li",
      "ol",
      "b",
      "i",
      "em",
      "strong",
    ],
    allowedAttributes: {
      a: ["href", "title"],
      "*": [
        "style",
        "role",
        "align",
        "valign",
        "width",
        "height",
        "cellspacing",
        "cellpadding",
        "colspan",
        "rowspan",
      ],
    },
    allowedSchemes: ["http", "https", "mailto"],
    // We generate these emails server-side, so we keep inline styles intact.
    parseStyleAttributes: false,
  }).trim();
}
