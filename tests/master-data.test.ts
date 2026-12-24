import { expect, test } from "vitest";
import { mergeMasterData, masterPapers, masterFinishing } from "../src/lib/master-data-seed";
import { cleanProductionState } from "../src/lib/production-initialization";
import { configSchema } from "../src/lib/schema";
import { priceLine } from "../src/lib/pricing";
import { demoConfig } from "../src/lib/seed";

test("seed has 130 papers and 18 finishing operations, all unpriced", () => {
  expect(masterPapers).toHaveLength(130);
  expect(masterFinishing).toHaveLength(18);
  expect(new Set(masterPapers.map(p => p.id)).size).toBe(130);
  expect(masterPapers.every(p => p.pricePerUnit === "0" && p.group)).toBe(true);
  expect(masterFinishing.every(f => f.price === "0")).toBe(true);
  expect(masterPapers.filter(p => p.unit === "ream")).toHaveLength(13);
  expect(masterPapers.filter(p => p.gsm === null)).toHaveLength(53);
});

test("merge is add-missing-only and idempotent, preserving filled prices", () => {
  const base = structuredClone(demoConfig);
  const first = mergeMasterData(base);
  expect(first.addedPapers).toBe(130);
  expect(first.addedFinishing).toBe(18);
  const filled = structuredClone(first.config);
  filled.papers.find(p => p.id === masterPapers[0].id)!.pricePerUnit = "12.5";
  filled.finishing.find(f => f.id === "f1")!.price = "3";
  const second = mergeMasterData(filled);
  expect(second.addedPapers).toBe(0);
  expect(second.addedFinishing).toBe(0);
  expect(second.config.papers.find(p => p.id === masterPapers[0].id)!.pricePerUnit).toBe("12.5");
  expect(second.config.finishing.find(f => f.id === "f1")!.price).toBe("3");
  // Nothing was attached to products or activated.
  expect(second.config.products).toEqual(filled.products);
});

test("clean production state starts with master data and the WhatsApp number", () => {
  const state = cleanProductionState();
  expect(state.config.papers).toHaveLength(137);
  expect(state.config.finishing).toHaveLength(53);
  expect(state.config.settings.whatsapp).toBe("201515775759");
  expect(state.config.products.every(p => !p.active && !p.paperIds.length)).toBe(true);
});

test("zero-priced paper or finishing cannot price an active product", () => {
  const config = structuredClone(demoConfig);
  const product = config.products.find(p => p.active && !p.listed)!;
  const line = {
    productId: product.id, sizeId: product.sizeIds[0], paperId: product.paperIds[0],
    sides: product.sides[0], finishingIds: [] as string[], quantity: product.quantities[0],
  };
  expect(priceLine(config, line).price).toBeTruthy();
  const zeroPaper = structuredClone(config);
  zeroPaper.papers.find(p => p.id === line.paperId)!.pricePerUnit = "0";
  expect(() => priceLine(zeroPaper, line)).toThrow(/سعر الورق/);
  expect(configSchema.safeParse(zeroPaper).success).toBe(false);
  const zeroFinishing = structuredClone(config);
  const finishingId = product.finishingIds[0];
  zeroFinishing.finishing.find(f => f.id === finishingId)!.price = "0";
  expect(() => priceLine(zeroFinishing, { ...line, finishingIds: [finishingId] })).toThrow(/سعر التشطيب/);
  expect(configSchema.safeParse(zeroFinishing).success).toBe(false);
});
