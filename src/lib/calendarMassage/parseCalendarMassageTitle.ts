export type ParsedCalendarGiftcardEvent = {
  kind: "giftcard";
  giftcardId: string;
  massageDurationRaw: string | null;
  massageName: string | null;
  prestationLabel: string;
  montantEur: number;
  hasCustomAmount: boolean;
};

export type ParsedCalendarMassageDirectEvent = {
  kind: "massage";
  giftcardId: null;
  massageDurationRaw: string | null;
  massageName: string | null;
  prestationLabel: string;
  montantEur: number;
  clientNom: string;
  hasCustomAmount: boolean;
};

export type ParsedCalendarMassageEvent =
  | ParsedCalendarGiftcardEvent
  | ParsedCalendarMassageDirectEvent;

export type ParseCalendarMassageTitleResult =
  | {
      ok: true;
      value: ParsedCalendarMassageEvent;
    }
  | {
      ok: false;
      reason: string;
    };

type MassageDurationConfig = {
  amountEur: number;
  defaultLabel: string;
};

export type MassageDurationMap = Record<string, MassageDurationConfig>;

const DEFAULT_MASSAGE_DURATION_MAP: MassageDurationMap = {
  "45min": { amountEur: 50, defaultLabel: "Massage de 45min" },
  "1h": { amountEur: 60, defaultLabel: "Massage de 1h" },
  "1h30": { amountEur: 80, defaultLabel: "Massage de 1h30" },
  "2h": { amountEur: 100, defaultLabel: "Massage de 2h" },
};

function normalizeText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function normalizeMassageDurationKey(value: string): string {
  return normalizeText(value).toLowerCase().replace(/\s+/g, "");
}

function parseCustomAmount(raw: string): number | null {
  const clean = normalizeText(raw)
    .replace(/\u20AC/g, "")
    .replace(/eur/gi, "")
    .replace(/,/g, ".")
    .trim();

  if (!clean) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) {
    return null;
  }

  const parsed = Number(clean);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }

  return Number(parsed.toFixed(0));
}

type ParsedDurationOrAmount = {
  massageDurationRaw: string | null;
  montantEur: number;
  hasCustomAmount: boolean;
  defaultLabel: string;
};

function parseDurationOrAmountToken(
  rawToken: string,
  durationMap: MassageDurationMap,
): ParsedDurationOrAmount | null {
  const normalizedToken = normalizeText(rawToken);
  const durationConfig =
    durationMap[normalizeMassageDurationKey(normalizedToken)];

  if (durationConfig) {
    return {
      massageDurationRaw: normalizedToken,
      montantEur: durationConfig.amountEur,
      hasCustomAmount: false,
      defaultLabel: durationConfig.defaultLabel,
    };
  }

  const customAmount = parseCustomAmount(normalizedToken);
  if (customAmount === null) {
    return null;
  }

  return {
    massageDurationRaw: null,
    montantEur: customAmount,
    hasCustomAmount: true,
    defaultLabel: "Massage",
  };
}

function parseGiftcardSegment(rawToken: string): string | null {
  const match = /^CC\s+(.+)$/i.exec(rawToken);
  if (!match) {
    return null;
  }

  const giftcardId = normalizeText(match[1] ?? "");
  return giftcardId || null;
}

export function parseCalendarMassageTitle(
  summary: string,
  options?: { massageDurationMap?: MassageDurationMap },
): ParseCalendarMassageTitleResult {
  const normalizedSummary = normalizeText(summary);
  if (!normalizedSummary) {
    return {
      ok: false,
      reason: "Titre vide",
    };
  }

  const chunks = normalizedSummary
    .split("/")
    .map((part) => normalizeText(part));

  if (chunks.some((part) => !part)) {
    return {
      ok: false,
      reason: "Format invalide (segment vide)",
    };
  }

  if (chunks.length < 2) {
    return {
      ok: false,
      reason:
        "Format invalide. Attendu: <massage_duration||montant_custom> / CC <id_carte_cadeau> [/<massage_name>] ou <massage_duration||montant_custom> / <prenom nom> [/<massage_name>]",
    };
  }

  const massageDurationMap =
    options?.massageDurationMap || DEFAULT_MASSAGE_DURATION_MAP;

  const durationOrAmount = parseDurationOrAmountToken(
    chunks[0],
    massageDurationMap,
  );
  if (!durationOrAmount) {
    return {
      ok: false,
      reason:
        "1er segment invalide. Attendu: massage_duration (45min, 1h, 1h30, 2h) ou montant_custom",
    };
  }

  const secondSegment = chunks[1];
  const trailingSegment =
    chunks.length > 2 ? chunks.slice(2).join(" / ") : null;

  const hasCcPrefixInSecondSegment = /^CC\b/i.test(secondSegment);
  const giftcardId = parseGiftcardSegment(secondSegment);
  if (hasCcPrefixInSecondSegment && !giftcardId) {
    return {
      ok: false,
      reason: "ID carte cadeau manquant apres le prefixe CC",
    };
  }

  const massageName = trailingSegment || null;
  const prestationLabel = massageName || durationOrAmount.defaultLabel;

  if (giftcardId) {
    return {
      ok: true,
      value: {
        kind: "giftcard",
        giftcardId,
        massageDurationRaw: durationOrAmount.massageDurationRaw,
        massageName,
        prestationLabel,
        montantEur: durationOrAmount.montantEur,
        hasCustomAmount: durationOrAmount.hasCustomAmount,
      },
    };
  }

  const clientNom = normalizeText(secondSegment);
  if (!clientNom) {
    return {
      ok: false,
      reason: "Nom client manquant",
    };
  }

  return {
    ok: true,
    value: {
      kind: "massage",
      giftcardId: null,
      massageDurationRaw: durationOrAmount.massageDurationRaw,
      massageName,
      prestationLabel,
      montantEur: durationOrAmount.montantEur,
      clientNom,
      hasCustomAmount: durationOrAmount.hasCustomAmount,
    },
  };
}
