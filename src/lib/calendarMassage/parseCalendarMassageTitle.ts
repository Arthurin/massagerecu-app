export type ParsedCalendarGiftcardEvent = {
  kind: "giftcard";
  giftcardId: string;
  prestationRaw: string;
  prestationLabel: string;
  montantEur: number;
  hasCustomAmount: boolean;
};

export type ParsedCalendarMassageDirectEvent = {
  kind: "massage";
  giftcardId: null;
  prestationRaw: string;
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

type PrestationConfig = {
  amountEur: number;
  label: string;
};

const PRESTATION_MAP: Record<string, PrestationConfig> = {
  "45min": { amountEur: 50, label: "Massage de 45min" },
  "1h": { amountEur: 60, label: "Massage de 1h" },
  "1h30": { amountEur: 80, label: "Massage de 1h30" },
  "2h": { amountEur: 100, label: "Massage de 2h" },
};

function normalizeText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function normalizePrestationKey(value: string): string {
  return normalizeText(value).toLowerCase().replace(/\s+/g, "");
}

function parseCustomAmount(raw: string): number | null {
  const clean = normalizeText(raw)
    .replace(/€/g, "")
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

export function parseCalendarMassageTitle(
  summary: string,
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

  const ccMatch = /^CC\s+(.+)$/i.exec(chunks[0]);
  const isGiftcard = Boolean(ccMatch);

  if (isGiftcard) {
    if (chunks.length !== 2 && chunks.length !== 3) {
      return {
        ok: false,
        reason:
          "Format carte cadeau invalide. Attendu: CC <id> / <prestation>[/<montant>]",
      };
    }

    const giftcardId = normalizeText(ccMatch?.[1] ?? "");
    if (!giftcardId) {
      return {
        ok: false,
        reason: "ID carte cadeau manquant apres le prefixe CC",
      };
    }

    const prestationRaw = chunks[1];
    const prestationKey = normalizePrestationKey(prestationRaw);
    const prestationConfig = PRESTATION_MAP[prestationKey];
    if (!prestationConfig) {
      return {
        ok: false,
        reason: `Prestation inconnue: ${prestationRaw}`,
      };
    }

    const customAmount = chunks[2] ? parseCustomAmount(chunks[2]) : null;
    if (chunks[2] && customAmount === null) {
      return {
        ok: false,
        reason: "Montant custom invalide",
      };
    }

    return {
      ok: true,
      value: {
        kind: "giftcard",
        giftcardId,
        prestationRaw,
        prestationLabel: prestationConfig.label,
        montantEur: customAmount ?? prestationConfig.amountEur,
        hasCustomAmount: customAmount !== null,
      },
    };
  }

  if (chunks.length !== 2 && chunks.length !== 3) {
    return {
      ok: false,
      reason:
        "Format massage invalide. Attendu: <prestation> / <prenom nom>[/<montant>]",
    };
  }

  const prestationRaw = chunks[0];
  const prestationKey = normalizePrestationKey(prestationRaw);
  const prestationConfig = PRESTATION_MAP[prestationKey];
  if (!prestationConfig) {
    return {
      ok: false,
      reason: `Prestation inconnue: ${prestationRaw}`,
    };
  }

  const clientNom = chunks[1];
  const customAmount = chunks[2] ? parseCustomAmount(chunks[2]) : null;
  if (chunks[2] && customAmount === null) {
    return {
      ok: false,
      reason: "Montant custom invalide",
    };
  }

  return {
    ok: true,
    value: {
      kind: "massage",
      giftcardId: null,
      prestationRaw,
      prestationLabel: prestationConfig.label,
      montantEur: customAmount ?? prestationConfig.amountEur,
      clientNom,
      hasCustomAmount: customAmount !== null,
    },
  };
}
