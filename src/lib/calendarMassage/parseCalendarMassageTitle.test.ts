import assert from "node:assert/strict";
import { parseCalendarMassageTitle } from "./parseCalendarMassageTitle";

type TestCase = {
  name: string;
  run: () => void;
};

const TEST_CLIENT_NAME = "Agnès Varda";
const TEST_MASSAGE_DURATION_MAP = {
  "45min": { amountEur: 50, defaultLabel: "Massage de 45min" },
  "1h": { amountEur: 60, defaultLabel: "Massage de 1h" },
  "1h30": { amountEur: 80, defaultLabel: "Massage de 1h30" },
  "2h": { amountEur: 100, defaultLabel: "Massage de 2h" },
};

const tests: TestCase[] = [
  {
    name: "parse un evenement carte cadeau standard avec duree",
    run: () => {
      const parsed = parseCalendarMassageTitle("1h · CC 260127.1", {
        massageDurationMap: TEST_MASSAGE_DURATION_MAP,
      });

      assert.equal(parsed.ok, true);
      if (!parsed.ok) return;

      assert.equal(parsed.value.kind, "giftcard");
      if (parsed.value.kind !== "giftcard") return;

      assert.equal(parsed.value.giftcardId, "260127.1");
      assert.equal(parsed.value.montantEur, 60);
      assert.equal(parsed.value.massageName, null);
      assert.equal(parsed.value.massageDurationRaw, "1h");
    },
  },
  {
    name: "supporte un massage_name optionnel sur carte cadeau",
    run: () => {
      const parsed = parseCalendarMassageTitle(
        "1h · CC 260127.1 · Deep Tissue",
        { massageDurationMap: TEST_MASSAGE_DURATION_MAP },
      );

      assert.equal(parsed.ok, true);
      if (!parsed.ok) return;

      assert.equal(parsed.value.kind, "giftcard");
      if (parsed.value.kind !== "giftcard") return;

      assert.equal(parsed.value.montantEur, 60);
      assert.equal(parsed.value.hasCustomAmount, false);
      assert.equal(parsed.value.massageName, "Deep Tissue");
    },
  },
  {
    name: "supporte un texte optionnel libre apres l'id de carte cadeau",
    run: () => {
      const parsed = parseCalendarMassageTitle(
        "1h · CC 260127.1 · Agnès Varda verification",
        { massageDurationMap: TEST_MASSAGE_DURATION_MAP },
      );

      assert.equal(parsed.ok, true);
      if (!parsed.ok) return;

      assert.equal(parsed.value.kind, "giftcard");
      if (parsed.value.kind !== "giftcard") return;

      assert.equal(parsed.value.giftcardId, "260127.1");
      assert.equal(parsed.value.massageName, "Agnès Varda verification");
    },
  },
  {
    name: "supporte montant custom sur carte cadeau",
    run: () => {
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
    },
  },
  {
    name: "parse un evenement massage standard",
    run: () => {
      const parsed = parseCalendarMassageTitle(`1h30 · ${TEST_CLIENT_NAME}`, {
        massageDurationMap: TEST_MASSAGE_DURATION_MAP,
      });

      assert.equal(parsed.ok, true);
      if (!parsed.ok) return;

      assert.equal(parsed.value.kind, "massage");
      if (parsed.value.kind !== "massage") return;

      assert.equal(parsed.value.giftcardId, null);
      assert.equal(parsed.value.montantEur, 80);
      assert.equal(parsed.value.clientNom, TEST_CLIENT_NAME);
      assert.equal(parsed.value.massageName, null);
    },
  },
  {
    name: "accepte un libelle de duree et un separateur final sans massage_name",
    run: () => {
      const parsed = parseCalendarMassageTitle(
        `Massage de 1h · ${TEST_CLIENT_NAME} ·`,
        { massageDurationMap: TEST_MASSAGE_DURATION_MAP },
      );

      assert.equal(parsed.ok, true);
      if (!parsed.ok) return;

      assert.equal(parsed.value.kind, "massage");
      if (parsed.value.kind !== "massage") return;

      assert.equal(parsed.value.montantEur, 60);
      assert.equal(parsed.value.clientNom, TEST_CLIENT_NAME);
      assert.equal(parsed.value.massageName, null);
    },
  },
  {
    name: "supporte montant custom hors carte cadeau",
    run: () => {
      const parsed = parseCalendarMassageTitle(
        `75 · ${TEST_CLIENT_NAME} · Massage cocooning`,
        { massageDurationMap: TEST_MASSAGE_DURATION_MAP },
      );

      assert.equal(parsed.ok, true);
      if (!parsed.ok) return;

      assert.equal(parsed.value.kind, "massage");
      if (parsed.value.kind !== "massage") return;

      assert.equal(parsed.value.montantEur, 75);
      assert.equal(parsed.value.hasCustomAmount, true);
      assert.equal(parsed.value.massageName, "Massage cocooning");
    },
  },
  {
    name: "retourne invalide sur ancien format carte cadeau",
    run: () => {
      const parsed = parseCalendarMassageTitle("CC 260127.1 · 1h", {
        massageDurationMap: TEST_MASSAGE_DURATION_MAP,
      });

      assert.equal(parsed.ok, false);
      if (parsed.ok) return;

      assert.ok(parsed.reason.length > 0);
    },
  },
  {
    name: "retourne invalide avec l'ancien delimiteur slash",
    run: () => {
      const parsed = parseCalendarMassageTitle("1h / CC 260127.1", {
        massageDurationMap: TEST_MASSAGE_DURATION_MAP,
      });

      assert.equal(parsed.ok, false);
      if (parsed.ok) return;

      assert.ok(parsed.reason.length > 0);
    },
  },
  {
    name: "retourne invalide si premier segment n'est ni duree ni montant",
    run: () => {
      const parsed = parseCalendarMassageTitle(`blabla · ${TEST_CLIENT_NAME}`, {
        massageDurationMap: TEST_MASSAGE_DURATION_MAP,
      });

      assert.equal(parsed.ok, false);
      if (parsed.ok) return;

      assert.ok(parsed.reason.length > 0);
    },
  },
];

function runAllTests() {
  let passed = 0;

  for (const test of tests) {
    try {
      test.run();
      passed += 1;
      console.log(`OK - ${test.name}`);
    } catch (error) {
      console.error(`KO - ${test.name}`);
      throw error;
    }
  }

  console.log(`\\n${passed}/${tests.length} tests passed.`);
}

runAllTests();
