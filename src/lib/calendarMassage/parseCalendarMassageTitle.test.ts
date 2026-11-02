import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { parseCalendarMassageTitle } from "./parseCalendarMassageTitle";

const TEST_CLIENT_NAME = "Agnès Varda";

const TEST_MASSAGE_DURATION_MAP = {
  "45min": { amountEur: 60, defaultLabel: "Massage de 45min" },
  "1h": { amountEur: 75, defaultLabel: "Massage de 1h" },
  "1h30": { amountEur: 100, defaultLabel: "Massage de 1h30" },
  "2h": { amountEur: 120, defaultLabel: "Massage de 2h" },
};

describe("parseCalendarMassageTitle", () => {
  it("parse un evenement carte cadeau standard avec duree", () => {
    const parsed = parseCalendarMassageTitle("1h · CC 260127.1", {
      massageDurationMap: TEST_MASSAGE_DURATION_MAP,
    });

    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    assert.equal(parsed.value.kind, "giftcard");
    if (parsed.value.kind !== "giftcard") return;

    assert.equal(parsed.value.giftcardId, "260127.1");
    assert.equal(parsed.value.montantEur, 75);
    assert.equal(parsed.value.massageName, null);
    assert.equal(parsed.value.massageDurationRaw, "1h");
  });

  it("supporte un massage_name optionnel sur carte cadeau", () => {
    const parsed = parseCalendarMassageTitle("1h · CC 260127.1 · Deep Tissue", {
      massageDurationMap: TEST_MASSAGE_DURATION_MAP,
    });

    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    assert.equal(parsed.value.kind, "giftcard");
    if (parsed.value.kind !== "giftcard") return;

    assert.equal(parsed.value.montantEur, 75);
    assert.equal(parsed.value.hasCustomAmount, false);
    assert.equal(parsed.value.massageName, "Deep Tissue");
  });

  it("supporte un texte optionnel libre apres l'id de carte cadeau", () => {
    const parsed = parseCalendarMassageTitle(
      "1h · CC 260127.1 · Agnès Varda verification",
      {
        massageDurationMap: TEST_MASSAGE_DURATION_MAP,
      },
    );

    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    assert.equal(parsed.value.kind, "giftcard");
    if (parsed.value.kind !== "giftcard") return;

    assert.equal(parsed.value.giftcardId, "260127.1");
    assert.equal(parsed.value.massageName, "Agnès Varda verification");
  });

  it("supporte montant custom sur carte cadeau", () => {
    const parsed = parseCalendarMassageTitle("75 · CC 260127.1", {
      massageDurationMap: TEST_MASSAGE_DURATION_MAP,
    });

    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    assert.equal(parsed.value.kind, "giftcard");
    if (parsed.value.kind !== "giftcard") return;

    assert.equal(parsed.value.montantEur, 75);
    assert.equal(parsed.value.hasCustomAmount, true);
    assert.equal(parsed.value.massageDurationRaw, null);
    assert.equal(parsed.value.massageName, null);
  });

  it("parse un evenement massage standard", () => {
    const parsed = parseCalendarMassageTitle(`1h30 · ${TEST_CLIENT_NAME}`, {
      massageDurationMap: TEST_MASSAGE_DURATION_MAP,
    });

    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    assert.equal(parsed.value.kind, "massage");
    if (parsed.value.kind !== "massage") return;

    assert.equal(parsed.value.giftcardId, null);
    assert.equal(parsed.value.montantEur, 100);
    assert.equal(parsed.value.clientNom, TEST_CLIENT_NAME);
    assert.equal(parsed.value.massageName, null);
  });

  it("accepte un libelle de duree et un separateur final sans massage_name", () => {
    const parsed = parseCalendarMassageTitle(
      `Massage de 1h · ${TEST_CLIENT_NAME} ·`,
      {
        massageDurationMap: TEST_MASSAGE_DURATION_MAP,
      },
    );

    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    assert.equal(parsed.value.kind, "massage");
    if (parsed.value.kind !== "massage") return;

    assert.equal(parsed.value.montantEur, 75);
    assert.equal(parsed.value.clientNom, TEST_CLIENT_NAME);
    assert.equal(parsed.value.massageName, null);
  });

  it("supporte montant custom hors carte cadeau", () => {
    const parsed = parseCalendarMassageTitle(
      `75 · ${TEST_CLIENT_NAME} · Massage cocooning`,
      {
        massageDurationMap: TEST_MASSAGE_DURATION_MAP,
      },
    );

    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    assert.equal(parsed.value.kind, "massage");
    if (parsed.value.kind !== "massage") return;

    assert.equal(parsed.value.montantEur, 75);
    assert.equal(parsed.value.hasCustomAmount, true);
    assert.equal(parsed.value.massageName, "Massage cocooning");
  });

  it("retourne invalide sur ancien format carte cadeau", () => {
    const parsed = parseCalendarMassageTitle("CC 260127.1 · 1h", {
      massageDurationMap: TEST_MASSAGE_DURATION_MAP,
    });

    assert.equal(parsed.ok, false);
    if (parsed.ok) return;

    assert.ok(parsed.reason.length > 0);
  });

  it("retourne invalide avec l'ancien delimiteur slash", () => {
    const parsed = parseCalendarMassageTitle("1h / CC 260127.1", {
      massageDurationMap: TEST_MASSAGE_DURATION_MAP,
    });

    assert.equal(parsed.ok, false);
    if (parsed.ok) return;

    assert.ok(parsed.reason.length > 0);
  });

  it("retourne invalide si premier segment n'est ni duree ni montant", () => {
    const parsed = parseCalendarMassageTitle(`blabla · ${TEST_CLIENT_NAME}`, {
      massageDurationMap: TEST_MASSAGE_DURATION_MAP,
    });

    assert.equal(parsed.ok, false);
    if (parsed.ok) return;

    assert.ok(parsed.reason.length > 0);
  });
});
