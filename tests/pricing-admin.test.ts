import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeId,
  validateFinishing,
  validateMachine,
  validatePaper,
  validatePaperPrice,
  validateRounding,
  validateTable,
} from "../lib/pricing-admin";

const paper = {
  name: "كوشيه 350",
  type: "coated",
  gsm: "350",
  widthCm: "70",
  heightCm: "100",
  unit: "sheet",
  sheetsPerUnit: "",
  supplier: "",
  notes: "",
  active: true,
};

test("paper validation enforces unit-specific requirements", () => {
  const valid = validatePaper(paper);
  assert.equal(valid.ok, true);

  const ream = validatePaper({ ...paper, unit: "ream" });
  assert.equal(ream.ok, false);
  if (!ream.ok) assert.ok(ream.errors.sheetsPerUnit);

  const reamValid = validatePaper({ ...paper, unit: "ream", sheetsPerUnit: "500" });
  assert.equal(reamValid.ok, true);

  const kg = validatePaper({ ...paper, unit: "kg", gsm: "", widthCm: "", heightCm: "" });
  assert.equal(kg.ok, false);
  if (!kg.ok) {
    assert.ok(kg.errors.gsm);
    assert.ok(kg.errors.widthCm);
    assert.ok(kg.errors.heightCm);
  }

  const badUnit = validatePaper({ ...paper, unit: "box" });
  assert.equal(badUnit.ok, false);

  const negative = validatePaper({ ...paper, gsm: "-1" });
  assert.equal(negative.ok, false);

  const longName = validatePaper({ ...paper, name: "x".repeat(161) });
  assert.equal(longName.ok, false);

  const fractionalSheets = validatePaper({
    ...paper,
    unit: "ream",
    sheetsPerUnit: "500.5",
  });
  assert.equal(fractionalSheets.ok, false);
});

test("paper price validation requires a positive amount and a real date", () => {
  assert.equal(validatePaperPrice({ price: "2.5", effectiveFrom: "2026-01-01" }).ok, true);
  assert.equal(validatePaperPrice({ price: "0", effectiveFrom: "2026-01-01" }).ok, false);
  assert.equal(validatePaperPrice({ price: "2.5", effectiveFrom: "2026-02-31" }).ok, false);
  assert.equal(validatePaperPrice({ price: "2.5", effectiveFrom: "01/02/2026" }).ok, false);
  assert.equal(validatePaperPrice({ price: "abc", effectiveFrom: "2026-01-01" }).ok, false);
});

test("machine validation checks plate and print rule JSON", () => {
  const valid = validateMachine({
    name: "ماكينة",
    method: "offset",
    plateRuleJson: JSON.stringify({
      mode: "per_color_per_side",
      perPlate: "3",
      setup: "20",
    }),
    printRuleJson: JSON.stringify({
      basis: "per_sheet",
      rate: "0.4",
      thousandRounding: "exact",
      perColor: false,
      backFactor: "1",
      setup: "10",
      minCharge: "0",
      tiers: [],
      extras: [],
    }),
    active: true,
  });
  assert.equal(valid.ok, true);

  const badJson = validateMachine({
    name: "ماكينة",
    method: "",
    plateRuleJson: "{",
    printRuleJson: "{}",
    active: true,
  });
  assert.equal(badJson.ok, false);
  if (!badJson.ok) assert.ok(badJson.errors.plateRuleJson);

  const badPlateMode = validateMachine({
    name: "ماكينة",
    method: "",
    plateRuleJson: JSON.stringify({ mode: "wrong" }),
    printRuleJson: JSON.stringify({ basis: "per_sheet", rate: "1" }),
    active: true,
  });
  assert.equal(badPlateMode.ok, false);

  const badBasis = validateMachine({
    name: "ماكينة",
    method: "",
    plateRuleJson: JSON.stringify({ mode: "none" }),
    printRuleJson: JSON.stringify({ basis: "per_magic", rate: "1" }),
    active: true,
  });
  assert.equal(badBasis.ok, false);

  const negativeRate = validateMachine({
    name: "ماكينة",
    method: "",
    plateRuleJson: "{}",
    printRuleJson: JSON.stringify({ basis: "per_sheet", rate: "-1" }),
    active: true,
  });
  assert.equal(negativeRate.ok, false);

  const badTier = validateMachine({
    name: "ماكينة",
    method: "",
    plateRuleJson: "{}",
    printRuleJson: JSON.stringify({
      basis: "tiered_sheets",
      tierPriceType: "flat",
      tiers: [{ from: "100", to: "50", value: "10" }],
    }),
    active: true,
  });
  assert.equal(badTier.ok, false);

  const machine = (plate: unknown, print: unknown) =>
    validateMachine({
      name: "ماكينة",
      method: "",
      plateRuleJson: JSON.stringify(plate),
      printRuleJson: JSON.stringify(print),
      active: true,
    });

  const plateWithoutPrice = machine(
    { mode: "per_color" },
    { basis: "per_sheet", rate: "0.4" },
  );
  assert.equal(plateWithoutPrice.ok, false);

  const fixedWithoutCount = machine(
    { mode: "fixed" },
    { basis: "per_sheet", rate: "0.4" },
  );
  assert.equal(fixedWithoutCount.ok, false);

  const fixedValid = machine(
    { mode: "fixed", fixedCount: "2" },
    { basis: "per_sheet", rate: "0.4" },
  );
  assert.equal(fixedValid.ok, true);

  const printWithoutRate = machine({ mode: "none" }, { basis: "per_unit" });
  assert.equal(printWithoutRate.ok, false);

  const tieredWithoutTiers = machine(
    { mode: "none" },
    { basis: "tiered_sheets", tierPriceType: "flat", tiers: [] },
  );
  assert.equal(tieredWithoutTiers.ok, false);

  const tieredWithoutPriceType = machine(
    { mode: "none" },
    {
      basis: "tiered_sheets",
      tiers: [{ from: "1", to: "1000", value: "10" }],
    },
  );
  assert.equal(tieredWithoutPriceType.ok, false);

  const tieredValid = machine(
    { mode: "none" },
    {
      basis: "tiered_sheets",
      tierPriceType: "flat",
      tiers: [{ from: "1", to: "1000", value: "10" }],
    },
  );
  assert.equal(tieredValid.ok, true);

  const thousandWithoutRounding = machine(
    { mode: "none" },
    { basis: "per_1000_sheets", rate: "10" },
  );
  assert.equal(thousandWithoutRounding.ok, false);

  const thousandValid = machine(
    { mode: "none" },
    { basis: "per_1000_sheets", rate: "10", thousandRounding: "ceil" },
  );
  assert.equal(thousandValid.ok, true);
});

test("finishing validation requires at least one price and tier basis", () => {
  const base = {
    name: "سلوفان",
    method: "",
    fixed: "25",
    perSheet: "",
    perUnit: "",
    perOperation: "",
    minCharge: "",
    repeatMode: "variable",
    tierBasis: "",
    tierPriceType: "",
    tiersJson: "[]",
    active: true,
  };
  assert.equal(validateFinishing(base).ok, true);

  const noPrice = validateFinishing({ ...base, fixed: "" });
  assert.equal(noPrice.ok, false);

  const tiersWithoutBasis = validateFinishing({
    ...base,
    fixed: "",
    tiersJson: JSON.stringify([{ from: "100", to: "500", value: "20" }]),
  });
  assert.equal(tiersWithoutBasis.ok, false);

  const validTiers = validateFinishing({
    ...base,
    fixed: "",
    tierBasis: "sheets",
    tierPriceType: "flat",
    tiersJson: JSON.stringify([{ from: "100", to: "500", value: "20" }]),
  });
  assert.equal(validTiers.ok, true);

  const tiersWithoutPriceType = validateFinishing({
    ...base,
    fixed: "",
    tierBasis: "sheets",
    tiersJson: JSON.stringify([{ from: "100", to: "500", value: "20" }]),
  });
  assert.equal(tiersWithoutPriceType.ok, false);
  if (!tiersWithoutPriceType.ok) {
    assert.ok(tiersWithoutPriceType.errors.tierPriceType);
  }

  const negative = validateFinishing({ ...base, perSheet: "-0.1" });
  assert.equal(negative.ok, false);

  const badRepeat = validateFinishing({ ...base, repeatMode: "sometimes" });
  assert.equal(badRepeat.ok, false);
});

test("table validation checks entries and duplicates", () => {
  const base = {
    name: "جدول",
    priceType: "total",
    valueType: "selling",
    entriesJson: JSON.stringify([{ qty: "500", variant: null, price: "2000" }]),
    active: true,
  };
  assert.equal(validateTable(base).ok, true);

  const empty = validateTable({ ...base, entriesJson: "[]" });
  assert.equal(empty.ok, false);

  const badQty = validateTable({
    ...base,
    entriesJson: JSON.stringify([{ qty: "0", price: "2000" }]),
  });
  assert.equal(badQty.ok, false);

  const fractionalQty = validateTable({
    ...base,
    entriesJson: JSON.stringify([{ qty: "10.5", price: "2000" }]),
  });
  assert.equal(fractionalQty.ok, false);

  const badVariant = validateTable({
    ...base,
    entriesJson: JSON.stringify([
      { qty: "500", variant: "x".repeat(81), price: "2000" },
    ]),
  });
  assert.equal(badVariant.ok, false);

  const badJson = validateTable({ ...base, entriesJson: "{" });
  assert.equal(badJson.ok, false);

  const duplicate = validateTable({
    ...base,
    entriesJson: JSON.stringify([
      { qty: "500", variant: "مطفي", price: "2000" },
      { qty: "500", variant: "مطفي", price: "2100" },
    ]),
  });
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) assert.match(duplicate.errors.entriesJson, /مكرر/);

  const differentVariants = validateTable({
    ...base,
    entriesJson: JSON.stringify([
      { qty: "500", variant: "مطفي", price: "2000" },
      { qty: "500", variant: "لامع", price: "2100" },
    ]),
  });
  assert.equal(differentVariants.ok, true);
});

test("rounding validation matches engine modes", () => {
  const base = {
    name: "تقريب",
    mode: "up_unit",
    increment: "",
    bandsJson: "[]",
    active: true,
  };
  assert.equal(validateRounding(base).ok, true);

  const incrementRequired = validateRounding({ ...base, mode: "up_increment" });
  assert.equal(incrementRequired.ok, false);

  const incrementValid = validateRounding({
    ...base,
    mode: "nearest_increment",
    increment: "5",
  });
  assert.equal(incrementValid.ok, true);

  const bandsRequired = validateRounding({ ...base, mode: "bands" });
  assert.equal(bandsRequired.ok, false);

  const bandsValid = validateRounding({
    ...base,
    mode: "bands",
    bandsJson: JSON.stringify([
      { upTo: "1000", increment: "5", direction: "up" },
      { upTo: null, increment: "10", direction: "nearest" },
    ]),
  });
  assert.equal(bandsValid.ok, true);

  const badDirection = validateRounding({
    ...base,
    mode: "bands",
    bandsJson: JSON.stringify([{ upTo: "1000", increment: "5", direction: "down" }]),
  });
  assert.equal(badDirection.ok, false);

  const badMode = validateRounding({ ...base, mode: "roundish" });
  assert.equal(badMode.ok, false);
});

test("ids are normalized and validated", () => {
  assert.deepEqual(normalizeId(" Paper-1 "), { ok: true, id: "paper-1" });
  const generated = normalizeId("", () => "generated");
  assert.deepEqual(generated, { ok: true, id: "generated" });
  assert.equal(normalizeId("bad id").ok, false);
  assert.equal(normalizeId("A").ok, false);
  assert.equal(normalizeId("paper_1").ok, false);
});
