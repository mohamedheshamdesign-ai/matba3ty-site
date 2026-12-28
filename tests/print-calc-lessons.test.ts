import { describe, expect, it } from "vitest";
import {
  autoPriceForSelection, calculateAutoPrice, finishingUnitPrice, masterSheetPrice, sheetLayout, sheetsPerParent, sheetUps,
} from "@/lib/auto-pricing";
import { costParts } from "@/components/price-ticket";
import { configSchema, defaultAutoPricing, finishingSchema, type AutoPricing } from "@/lib/schema";
import { demoConfig } from "@/lib/seed";
import { priceLine } from "@/lib/pricing";

const auto: AutoPricing = { ...defaultAutoPricing(), overheadPct: 0, markupPct: 50, roundingStep: 1, minPrice: "0" };
const paper = { id: "p", name: "كوشيه", group: "", unit: "sheet" as const, pricePerUnit: "8", gsm: 300, sizeCm: "32x45", sheetsPerReam: null };
const digital = {
  id: "d", name: "ديجيتال", sheetW: 320, sheetH: 450, clickCostPerSheet: "3", setupCost: "10",
  setupSheets: 0, runWastePct: 0, finishingWastePct: 0,
};
const offset = { ...digital, id: "o", name: "أوفست", method: "offset" as const, sheetW: 350, sheetH: 500, clickCostPerSheet: "0", plateCost: "100", thousandCost: "200" };

/** The count as it was worked out before the drawing existed. */
function oldUps(a: AutoPricing) {
  const W = a.sheetW - 10, H = a.sheetH - a.gripper - 5, w = a.itemW + 2 * a.bleed, h = a.itemH + 2 * a.bleed, g = a.gap;
  if (W <= 0 || H <= 0) return 0;
  const fit = (x: number, y: number, pw: number, ph: number) => Math.floor((x + g) / (pw + g)) * Math.floor((y + g) / (ph + g));
  const mixed = (pw: number, ph: number, rw: number, rh: number) => {
    const cols = Math.floor((W + g) / (pw + g)), rows = Math.floor((H + g) / (ph + g));
    if (!cols || !rows) return 0;
    const strip = H - (rows * ph + (rows - 1) * g) - g;
    return cols * rows + (strip > 0 ? fit(W, strip, rw, rh) : 0);
  };
  return Math.max(fit(W, H, w, h), fit(W, H, h, w), mixed(w, h, h, w), mixed(h, w, w, h));
}

describe("the sheet drawing is the sheet the price uses", () => {
  it("counts the same pieces as before, inside the sheet and never overlapping", () => {
    for (let itemW = 40; itemW <= 460; itemW += 35) for (let itemH = 30; itemH <= 460; itemH += 43) {
      const job = { ...auto, itemW, itemH };
      const { area, pieces } = sheetLayout(job);
      expect(sheetUps(job), `${itemW}x${itemH}`).toBe(oldUps(job));
      expect(pieces.every((p) => p.x >= area.x && p.y >= area.y && p.x + p.w <= area.x + area.w + 1e-6 && p.y + p.h <= area.y + area.h + 1e-6)).toBe(true);
      expect(pieces.some((a, i) => pieces.slice(i + 1).some((b) =>
        a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6))).toBe(false);
    }
  });
});

describe("paper bought larger than the press sheet", () => {
  it("is cut first, so each press sheet carries only its share", () => {
    expect(sheetsPerParent("70x100", { sheetW: 350, sheetH: 500 })).toBe(4);
    expect(sheetsPerParent("32x45", { sheetW: 320, sheetH: 450 })).toBe(1);
    expect(masterSheetPrice({ ...paper, sizeCm: "70x100", pricePerUnit: "20" }, { sheetW: 350, sheetH: 500 })?.toNumber()).toBe(5);
    // By the kilo: 0.7 x 1 m x 300 g = 0.21 kg, at 40 = 8.4 a sheet, 2.1 a quarter.
    expect(masterSheetPrice({ ...paper, unit: "kg", sizeCm: "70x100", pricePerUnit: "40" }, { sheetW: 350, sheetH: 500 })?.toNumber()).toBe(2.1);
  });
  it("too small for the linked press is said, not priced", () => {
    const result = calculateAutoPrice(auto, { quantity: 100, sides: 1, paper: { ...paper, sizeCm: "21x30" }, machine: digital });
    expect(result.missing.join()).toContain("أصغر من فرخ ماكينة");
  });
});

describe("a linked machine", () => {
  it("digital: its own click, set-up and sheet replace the product's", () => {
    const result = calculateAutoPrice({ ...auto, clickCost: "99", setupCost: "999" }, { quantity: 210, sides: 2, paper, machine: digital });
    expect(result.sheetsTotal).toBe(10);
    expect(result.printCost).toBe(70); // 10 sheets x 3 x 2 sides + 10
    expect(result.total).toBe(225); // (80 paper + 70) x 1.5
  });
  it("offset: four plates a side and every started thousand, never shared", () => {
    const result = calculateAutoPrice({ ...auto, sharedSheet: true }, {
      quantity: 30000, sides: 2, paper: { ...paper, sizeCm: "70x100", pricePerUnit: "20" }, machine: offset });
    const thousands = Math.ceil(result.sheetsTotal / 1000);
    expect(result.plates).toBe(8);
    expect(result.platesCost).toBe(800);
    expect(result.printCost).toBe(800 + thousands * 200 * 2 + 10);
  });
  it("an unpriced plate or run is reported instead of being free", () => {
    const result = calculateAutoPrice(auto, { quantity: 1000, sides: 1, paper: { ...paper, sizeCm: "70x100" }, machine: { ...offset, plateCost: "0", thousandCost: undefined } });
    expect(result.missing).toHaveLength(2);
  });
  it("respects the least charge for printing", () => {
    expect(calculateAutoPrice(auto, { quantity: 21, sides: 1, paper, machine: { ...digital, minCharge: "60" } }).printCost).toBe(60);
  });
  it("moves the customer price through the product, and a deleted machine is refused", () => {
    const config = structuredClone(demoConfig);
    config.machines.push(digital);
    const product = { ...config.products[0], saleMode: "detailed" as const, pricingMode: "auto" as const, autoPricing: { ...auto, machineId: "d" } };
    const before = autoPriceForSelection(config, product, []).total!;
    config.machines.at(-1)!.clickCostPerSheet = "30";
    expect(autoPriceForSelection(config, product, []).total!).toBeGreaterThan(before);
    config.products = [product];
    expect(configSchema.safeParse(config).success).toBe(true);
    expect(configSchema.safeParse({ ...config, machines: config.machines.filter((item) => item.id !== "d") }).success).toBe(false);
  });
});

describe("finishing by quantity", () => {
  const row = { id: "f", name: "دبوس", basis: "per-piece" as const, price: "1", setupCost: "0", minCharge: "0", tiers: [{ from: 1000, price: "0.6" }, { from: 5000, price: "0.4" }] };
  it("the whole quantity takes its band", () => {
    expect([999, 1000, 4999, 5000].map((count) => finishingUnitPrice(row, count).toNumber())).toEqual([1, 0.6, 0.6, 0.4]);
    expect(calculateAutoPrice(auto, { quantity: 1000, sides: 1, paper, machine: digital, finishing: [row] }).finishingCost).toBe(600);
  });
  it("bands must climb, and the older engine refuses them instead of ignoring them", () => {
    expect(finishingSchema.safeParse({ ...row, tiers: [...row.tiers].reverse() }).success).toBe(false);
    const config = structuredClone(demoConfig);
    const product = config.products.find((item) => !item.listed && item.finishingIds.length && item.paperIds.length)!;
    Object.assign(product, { saleMode: "detailed", pricingMode: "fixed", combinationPrices: [], customerChoices: [] });
    const id = product.finishingIds[0];
    config.finishing = config.finishing.map((item) => (item.id === id ? { ...item, tiers: row.tiers } : item));
    expect(() => priceLine(config, {
      productId: product.id, sizeId: product.sizeIds[0], paperId: product.paperIds[0], sides: product.sides[0],
      quantity: product.quantities[0], finishingIds: [id],
    } as never)).toThrow("بيتغير حسب الكمية");
  });
});

it("the price card's parts always add up to the price", () => {
  for (const [machine, taxEnabled] of [[digital, false], [offset, true]] as const) {
    const result = calculateAutoPrice({ ...auto, overheadPct: 10, taxEnabled }, {
      quantity: 700, sides: 2, paper: { ...paper, sizeCm: "70x100" }, machine });
    const parts = costParts(result, result.total);
    expect(parts.reduce((sum, part) => sum + part.amount, 0)).toBeCloseTo(result.total, 1);
  }
});

describe("prices already on the live site", () => {
  it("keeps charging the paper price per press sheet until a press is linked", () => {
    const auto = { ...demoConfig.products[0].autoPricing, sheetW: 350, sheetH: 500, sharedSheet: false, minPrice: "" };
    const bought = { id: "p", name: "p", unit: "sheet", pricePerUnit: "20", sizeCm: "70x100", sheetsPerReam: undefined, gsm: 80 } as never;
    const result = calculateAutoPrice(auto, { quantity: 100, sides: 1, paper: bought });
    expect(result.paperSheetPrice).toBe(20);
    expect(result.sheetsPerParent).toBe(1);
  });
});
