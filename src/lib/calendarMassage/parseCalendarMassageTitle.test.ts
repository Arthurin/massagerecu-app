import { describe, expect, it } from "vitest";
import { parseCalendarMassageTitle } from "./parseCalendarMassageTitle";

describe("parseCalendarMassageTitle", () => {
  it("parse un evenement carte cadeau standard", () => {
    const parsed = parseCalendarMassageTitle("CC 260127.1 / 1h");

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.kind).toBe("giftcard");
    expect(parsed.value.giftcardId).toBe("260127.1");
    expect(parsed.value.montantEur).toBe(60);
    expect(parsed.value.prestationLabel).toBe("Massage de 1h");
  });

  it("parse un evenement massage standard", () => {
    const parsed = parseCalendarMassageTitle("1h30 / John Doe");

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.kind).toBe("massage");
    expect(parsed.value.giftcardId).toBeNull();
    expect(parsed.value.montantEur).toBe(80);
    expect(parsed.value.prestationLabel).toBe("Massage de 1h30");
  });

  it("supporte 45min", () => {
    const parsed = parseCalendarMassageTitle("45min / Client Test");

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.montantEur).toBe(50);
    expect(parsed.value.prestationLabel).toBe("Massage de 45min");
  });

  it("supporte un montant custom", () => {
    const parsed = parseCalendarMassageTitle("1h / Client Test / 75");

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.montantEur).toBe(75);
    expect(parsed.value.hasCustomAmount).toBe(true);
  });

  it("supporte un montant custom sur carte cadeau", () => {
    const parsed = parseCalendarMassageTitle("CC 260127.1 / 1h / 75");

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.kind).toBe("giftcard");
    expect(parsed.value.montantEur).toBe(75);
    expect(parsed.value.hasCustomAmount).toBe(true);
  });

  it("retourne invalide si format non strict", () => {
    const parsed = parseCalendarMassageTitle("CC / 1h / Client Test");

    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;

    expect(parsed.reason.length).toBeGreaterThan(0);
  });
});
