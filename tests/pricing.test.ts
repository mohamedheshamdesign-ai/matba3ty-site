import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import Decimal from "decimal.js";
import { demoConfig } from "../src/lib/seed";
import { engine, priceLine, publicCatalog, publicQuote } from "../src/lib/pricing";

const reference = createRequire(import.meta.url)("../reference/shared/pricing.js") as typeof engine;
const line = { productId: "business-cards", sizeId: "card", paperId: "coated-350", quantity: 100, sides: 2 as const, finishingIds: [] };
describe("reference engine parity", () => {
  it.each([100, 250, 500, 1000])("preserves source results at %i pieces", quantity => {
    const config = structuredClone(demoConfig);
    const priced = priceLine(config, { ...line, quantity, finishingIds: ["matte"] });
    const spec = priced.snapshot.spec as Record<string, unknown>;
    const original = reference.calculateQuote(spec);
    expect(engine.calculateQuote(spec).totals).toEqual(original.totals);
    expect(priced.cost).toEqual(original.totals.cost);
  });
  it.each([false, true])("preserves rotated imposition: %s", allowRotate => {
    const spec = { sheetW: 320, sheetH: 450, itemW: 90, itemH: 50, bleed: 3, gap: 2, allowRotate };
    expect(engine.layoutOnSheet(spec)).toEqual(reference.layoutOnSheet(spec));
  });
  it("rounds the reference golden decimal once", () => {
    const result = engine.priceFromCosts({ material: "0.15", machine: "0.15", finishing: "0.15", overheadPct: 10, pricing: { method: "markup", markupPct: 10 }, qty: 1 });
    expect(new Decimal(result.totals.priceRaw).toFixed(2)).toBe("0.54");
  });
  it("propagates paper changes without mutating snapshots", () => {
    const config = structuredClone(demoConfig);
    const old = priceLine(config, line);
    config.papers[0].pricePerUnit = "40";
    expect(Number(priceLine(config, line).price)).toBeGreaterThan(Number(old.price));
    expect((old.snapshot.spec as { paper: { pricePerUnit: string } }).paper.pricePerUnit).toBe("6.50");
  });
  it("rejects invalid combinations and duplicate finishing", () => {
    const stock=structuredClone(demoConfig);
    stock.papers[0].sizeCm='10x10';
    expect(()=>priceLine(stock,line)).toThrow();
    stock.papers[0].sizeCm='45x32';
    expect(priceLine(stock,line).price).toBe(priceLine(demoConfig,line).price);
    expect(() => priceLine(demoConfig, { ...line, paperId: "coated-170" })).toThrow();
    expect(() => priceLine(demoConfig, { ...line, finishingIds: ["matte", "matte"] })).toThrow();
  });
  it("strips all costs from customer responses", () => {
    const serialized = JSON.stringify({ catalog: publicCatalog(demoConfig), quote: publicQuote(demoConfig, line) });
    for (const key of ["pricePerUnit", "markupPct", "marginPct", "snapshot", "clickCost", "profit"]) expect(serialized).not.toContain(key);
  });
});
