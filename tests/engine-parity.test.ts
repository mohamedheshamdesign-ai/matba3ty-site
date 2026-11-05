import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Decimal from "decimal.js";
import { pricingEngine } from "../lib/pricing/engine";
import type { EngineConfig, PricingInput, PricingResult } from "../lib/pricing/types";

type ReferenceFactory = (lib: typeof Decimal) => {
  calculate: (input: PricingInput, config: EngineConfig) => PricingResult;
};

function loadReferenceEngine(): ReferenceFactory {
  const htmlPath = path.join(process.cwd(), "reference", "Print-Calc.html");
  const html = fs.readFileSync(htmlPath, "utf8");
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(
    (match) => match[1],
  );
  const source = scripts.find((script) => script.includes("function makePricingEngine"));
  assert.ok(source, "the original pricing engine script was not found");
  const moduleObject: { exports: Record<string, unknown> } = { exports: {} };
  const evaluate = new Function("module", "exports", source) as (
    module: typeof moduleObject,
    exports: Record<string, unknown>,
  ) => void;
  evaluate(moduleObject, moduleObject.exports);
  const factory = moduleObject.exports.makePricingEngine as ReferenceFactory | undefined;
  assert.ok(factory, "makePricingEngine was not exported by the reference script");
  return factory;
}

function normalized(result: PricingResult) {
  return {
    ok: result.ok,
    errorCodes: result.errors.map((error) => error.code).sort(),
    warningCodes: result.warnings.map((warning) => warning.code).sort(),
    components: result.components.map((component) => ({
      key: component.key,
      amount: component.amount,
    })),
    costKnown: result.costKnown,
    productionCost: result.productionCost,
    multiplier: result.multiplier,
    suggestedBeforeRounding: result.suggestedBeforeRounding,
    suggestedAfterRounding: result.suggestedAfterRounding,
    finalSuggested: result.finalSuggested,
    actualPrice: result.actualPrice,
    unitPrice: result.unitPrice,
    profit: result.profit,
    marginPct: result.marginPct,
    markupPct: result.markupPct,
    minPriceApplied: result.minPriceApplied,
  };
}

const paper = {
  id: "paper-1",
  name: "ورق تجربة",
  type: "coated",
  gsm: "350",
  widthCm: "70",
  heightCm: "100",
  unit: "sheet" as const,
  sheetsPerUnit: null,
  active: true,
  prices: [{ price: "2.5", effectiveFrom: "2024-01-01" }],
};

const machine = {
  id: "machine-1",
  name: "ماكينة تجربة",
  method: "offset",
  active: true,
  plateRule: { mode: "per_color_per_side" as const, perPlate: "3", setup: "20" },
  printRule: {
    basis: "per_sheet" as const,
    rate: "0.4",
    thousandRounding: "exact" as const,
    perColor: false,
    backFactor: "1",
    setup: "10",
    extras: [],
    minCharge: "0",
  },
};

const finishingOp = {
  id: "cut",
  name: "قص",
  fixed: "25",
  perSheet: "0.02",
  minCharge: "10",
  repeatMode: "variable" as const,
  tiers: [],
};

const rounding = {
  id: "round-1",
  name: "تقريب للوحدة",
  mode: "up_unit" as const,
  increment: null,
  bands: [],
};

const baseProduct = {
  id: "product-1",
  name: "منتج تجربة",
  strategy: "detailed" as const,
  unitLabel: "قطعة",
  active: true,
  components: { paper: true, plates: true, printing: true, finishing: true },
  allowedMachines: [machine.id],
  allowedFinishing: [finishingOp.id],
  multiplier: "2.2",
  minPrice: "100",
  roundingPolicyId: rounding.id,
};

const cases: {
  name: string;
  input: PricingInput;
  config: EngineConfig;
}[] = [
  {
    name: "detailed: paper + plates + printing + finishing + rounding",
    input: {
      quantity: 1000,
      paperId: paper.id,
      paperSheets: 500,
      machineId: machine.id,
      sides: 2,
      colorsFront: 4,
      colorsBack: 1,
      finishing: [{ opId: finishingOp.id, repeats: 1 }],
    },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP", lowMarginPct: "10" },
      product: baseProduct,
      paper,
      machine,
      finishingOps: { [finishingOp.id]: finishingOp },
      rounding,
    },
  },
  {
    name: "table: selling total tiers",
    input: { quantity: 500 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: {
        id: "product-table",
        name: "جدول تجربة",
        strategy: "table",
        unitLabel: "قطعة",
        active: true,
      },
      table: {
        id: "table-1",
        name: "جدول تجربة",
        priceType: "total",
        valueType: "selling",
        entries: [
          { qty: "100", price: "600" },
          { qty: "500", price: "2200" },
          { qty: "1000", price: "3800" },
        ],
      },
    },
  },
  {
    name: "hybrid: cost table + paper + printing + multiplier",
    input: {
      quantity: 500,
      paperId: paper.id,
      paperSheets: 250,
      machineId: machine.id,
      sides: 1,
      colorsFront: 4,
    },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP", lowMarginPct: "10" },
      product: {
        id: "product-hybrid",
        name: "مختلط تجربة",
        strategy: "hybrid",
        unitLabel: "قطعة",
        active: true,
        components: { paper: true, printing: true },
        allowedMachines: [machine.id],
        multiplier: "1.8",
      },
      paper,
      machine,
      table: {
        id: "table-hybrid",
        name: "تكلفة تجربة",
        priceType: "total",
        valueType: "cost",
        entries: [
          { qty: "100", price: "200" },
          { qty: "500", price: "800" },
        ],
      },
    },
  },
  {
    name: "rounding bands on detailed pricing",
    input: {
      quantity: 250,
      paperId: paper.id,
      paperSheets: 125,
      machineId: machine.id,
      sides: 1,
      colorsFront: 1,
    },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: {
        ...baseProduct,
        minPrice: null,
        multiplier: "3",
      },
      paper,
      machine,
      rounding: {
        id: "round-bands",
        name: "نطاقات",
        mode: "bands",
        bands: [
          { upTo: "1000", increment: "5", direction: "up" },
          { upTo: null, increment: "10", direction: "nearest" },
        ],
      },
    },
  },
  {
    name: "manual price and reason",
    input: {
      quantity: 100,
      paperId: paper.id,
      paperSheets: 50,
      machineId: machine.id,
      sides: 1,
      colorsFront: 1,
      manualPrice: "777",
      manualReason: "اتفاق خاص",
    },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: baseProduct,
      paper,
      machine,
      rounding,
    },
  },
  {
    name: "unsupported strategy produces the same error code",
    input: { quantity: 100 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: {
        id: "product-bad",
        name: "غير مدعوم",
        strategy: "bogus" as unknown as "detailed",
        active: true,
      },
    },
  },
  {
    name: "zero quantity is rejected",
    input: { quantity: 0, paperId: paper.id, paperSheets: 10, machineId: machine.id, sides: 1, colorsFront: 1 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: baseProduct,
      paper,
      machine,
      rounding,
    },
  },
  {
    name: "non-numeric quantity is rejected",
    input: { quantity: "abc", paperId: paper.id, paperSheets: 10, machineId: machine.id, sides: 1, colorsFront: 1 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: baseProduct,
      paper,
      machine,
      rounding,
    },
  },
  {
    name: "paper with no price effective on the calculation date",
    input: { quantity: 100, paperId: "paper-future", paperSheets: 50, machineId: machine.id, sides: 1, colorsFront: 1 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: baseProduct,
      paper: {
        ...paper,
        id: "paper-future",
        prices: [{ price: "3", effectiveFrom: "2027-01-01" }],
      },
      machine,
      rounding,
    },
  },
  {
    name: "inactive paper is rejected",
    input: { quantity: 100, paperId: "paper-off", paperSheets: 50, machineId: machine.id, sides: 1, colorsFront: 1 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: baseProduct,
      paper: {
        ...paper,
        id: "paper-off",
        active: false,
        prices: [{ price: "3", effectiveFrom: "2024-01-01" }],
      },
      machine,
      rounding,
    },
  },
  {
    name: "ream paper converts price using sheets per ream",
    input: { quantity: 1000, paperId: "paper-ream", paperSheets: 500, machineId: machine.id, sides: 1, colorsFront: 1 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: baseProduct,
      paper: {
        ...paper,
        id: "paper-ream",
        unit: "ream",
        sheetsPerUnit: "500",
        prices: [{ price: "250", effectiveFrom: "2024-01-01" }],
      },
      machine,
      rounding,
    },
  },
  {
    name: "kg paper converts price using gsm and dimensions",
    input: { quantity: 1000, paperId: "paper-kg", paperSheets: 500, machineId: machine.id, sides: 1, colorsFront: 1 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: baseProduct,
      paper: {
        ...paper,
        id: "paper-kg",
        unit: "kg",
        gsm: "350",
        widthCm: "70",
        heightCm: "100",
        sheetsPerUnit: null,
        prices: [{ price: "80", effectiveFrom: "2024-01-01" }],
      },
      machine,
      rounding,
    },
  },
  {
    name: "machine not allowed by the product is rejected",
    input: { quantity: 100, paperId: paper.id, paperSheets: 50, machineId: machine.id, sides: 1, colorsFront: 1 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: { ...baseProduct, allowedMachines: ["machine-other"] },
      paper,
      machine,
      rounding,
    },
  },
  {
    name: "required finishing operation missing is rejected",
    input: { quantity: 100, paperId: paper.id, paperSheets: 50, machineId: machine.id, sides: 1, colorsFront: 1 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: { ...baseProduct, requiredFinishing: [finishingOp.id] },
      paper,
      machine,
      finishingOps: { [finishingOp.id]: finishingOp },
      rounding,
    },
  },
  {
    name: "finishing operation not allowed is rejected",
    input: {
      quantity: 100,
      paperId: paper.id,
      paperSheets: 50,
      machineId: machine.id,
      sides: 1,
      colorsFront: 1,
      finishing: [{ opId: finishingOp.id, repeats: 1 }],
    },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: { ...baseProduct, allowedFinishing: ["other-finishing"] },
      paper,
      machine,
      finishingOps: { [finishingOp.id]: finishingOp },
      rounding,
    },
  },
  {
    name: "per-unit selling price table",
    input: { quantity: 500 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: {
        id: "product-table-unit",
        name: "جدول وحدة",
        strategy: "table",
        unitLabel: "قطعة",
        active: true,
      },
      table: {
        id: "table-unit",
        name: "جدول وحدة",
        priceType: "per_unit",
        valueType: "selling",
        entries: [{ qty: "500", price: "4.5" }],
      },
    },
  },
  {
    name: "conflicting duplicate table rows are rejected",
    input: { quantity: 500 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: {
        id: "product-table-dup",
        name: "جدول مكرر",
        strategy: "table",
        unitLabel: "قطعة",
        active: true,
      },
      table: {
        id: "table-dup",
        name: "جدول مكرر",
        priceType: "total",
        valueType: "selling",
        entries: [
          { qty: "500", price: "2000" },
          { qty: "500", price: "2100" },
        ],
      },
    },
  },
  {
    name: "missing table quantity is reported with the same error",
    input: { quantity: 250 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: {
        id: "product-table-missing",
        name: "جدول ناقص",
        strategy: "table",
        unitLabel: "قطعة",
        active: true,
      },
      table: {
        id: "table-missing",
        name: "جدول ناقص",
        priceType: "total",
        valueType: "selling",
        entries: [{ qty: "500", price: "2000" }],
      },
    },
  },
  {
    name: "table strategy without a table is rejected",
    input: { quantity: 500 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: {
        id: "product-no-table",
        name: "بدون جدول",
        strategy: "table",
        unitLabel: "قطعة",
        active: true,
      },
    },
  },
  {
    name: "rounding: none",
    input: { quantity: 250, paperId: paper.id, paperSheets: 125, machineId: machine.id, sides: 1, colorsFront: 1 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: { ...baseProduct, minPrice: null, multiplier: "3" },
      paper,
      machine,
      rounding: { ...rounding, mode: "none", increment: null, bands: [] },
    },
  },
  {
    name: "rounding: nearest unit",
    input: { quantity: 250, paperId: paper.id, paperSheets: 125, machineId: machine.id, sides: 1, colorsFront: 1 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: { ...baseProduct, minPrice: null, multiplier: "3" },
      paper,
      machine,
      rounding: { ...rounding, mode: "nearest_unit", increment: null, bands: [] },
    },
  },
  {
    name: "rounding: up increment",
    input: { quantity: 250, paperId: paper.id, paperSheets: 125, machineId: machine.id, sides: 1, colorsFront: 1 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: { ...baseProduct, minPrice: null, multiplier: "3" },
      paper,
      machine,
      rounding: { ...rounding, mode: "up_increment", increment: "2.5", bands: [] },
    },
  },
  {
    name: "rounding: nearest increment",
    input: { quantity: 250, paperId: paper.id, paperSheets: 125, machineId: machine.id, sides: 1, colorsFront: 1 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: { ...baseProduct, minPrice: null, multiplier: "3" },
      paper,
      machine,
      rounding: { ...rounding, mode: "nearest_increment", increment: "7", bands: [] },
    },
  },
  {
    name: "minimum price is applied",
    input: { quantity: 100, paperId: paper.id, paperSheets: 50, machineId: machine.id, sides: 1, colorsFront: 1 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: { ...baseProduct, minPrice: "99999" },
      paper,
      machine,
      rounding,
    },
  },
  {
    name: "per 1000 sheets print basis with ceil rounding",
    input: { quantity: 1000, paperId: paper.id, paperSheets: 700, machineId: "machine-1000", sides: 1, colorsFront: 1 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: { ...baseProduct, allowedMachines: ["machine-1000"] },
      paper,
      machine: {
        ...machine,
        id: "machine-1000",
        printRule: {
          basis: "per_1000_sheets",
          rate: "50",
          thousandRounding: "ceil",
          setup: "0",
        },
      },
      rounding,
    },
  },
  {
    name: "per unit print basis",
    input: { quantity: 1000, paperId: paper.id, paperSheets: 500, machineId: "machine-unit", sides: 1, colorsFront: 1 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: { ...baseProduct, allowedMachines: ["machine-unit"] },
      paper,
      machine: {
        ...machine,
        id: "machine-unit",
        printRule: { basis: "per_unit", rate: "0.4", setup: "0" },
      },
      rounding,
    },
  },
  {
    name: "tiered sheets with flat tiers",
    input: { quantity: 1000, paperId: paper.id, paperSheets: 700, machineId: "machine-tiered", sides: 1, colorsFront: 1 },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: { ...baseProduct, allowedMachines: ["machine-tiered"] },
      paper,
      machine: {
        ...machine,
        id: "machine-tiered",
        printRule: {
          basis: "tiered_sheets",
          tierPriceType: "flat",
          tiers: [
            { from: "1", to: "1000", value: "500" },
            { from: "1001", to: null, value: "800" },
          ],
          setup: "0",
        },
      },
      rounding,
    },
  },
  {
    name: "negative manual price is rejected",
    input: {
      quantity: 100,
      paperId: paper.id,
      paperSheets: 50,
      machineId: machine.id,
      sides: 1,
      colorsFront: 1,
      manualPrice: "-5",
      manualReason: "خطأ",
    },
    config: {
      calcDate: "2026-01-01",
      settings: { currency: "EGP" },
      product: baseProduct,
      paper,
      machine,
      rounding,
    },
  },
];

test("TypeScript engine matches the original calculator engine", () => {
  const reference = loadReferenceEngine()(Decimal);

  for (const sample of cases) {
    const expected = normalized(reference.calculate(sample.input, sample.config));
    const actual = normalized(pricingEngine.calculate(sample.input, sample.config));
    assert.deepEqual(actual, expected, sample.name);
  }
});
