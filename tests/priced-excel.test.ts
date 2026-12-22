import { describe, expect, test } from "vitest";
import {
  applyPricedExcel20261222,
  cleanProductionState,
} from "../src/lib/production-initialization";

describe("owner priced workbook 2026-12-22", () => {
  test("applies workbook prices and choices, keeps approved cards/flyers", () => {
    const config = cleanProductionState().config;
    expect(config.pricedExcel20261222Applied).toBe(true);
    expect(config.choiceGroups.map((g) => g.id)).toContain("size-banner");
    const bySlug = (slug: string) => config.products.find((p) => p.slug === slug)!;
    const prices = (slug: string) =>
      bySlug(slug).combinationPrices.map((e) => e.price).sort((a, b) => Number(a) - Number(b));
    // Workbook values landed.
    expect(prices("thank-you")).toContain("170");
    expect(bySlug("shop-rubber-stamps").startingPrice).toBe("250");
    // Owner-approved market prices from earlier that day are NOT reverted
    // by the workbook's older cards/flyers tables.
    expect(prices("business-cards")).toContain("200");
    expect(prices("business-cards")).not.toContain("125");
    expect(prices("flyers")).toContain("250");
    expect(prices("flyers")).not.toContain("380".replace("380", "965"));
  });

  test("never overwrites an owner-entered price", () => {
    const config = cleanProductionState().config;
    config.pricedExcel20261222Applied = false;
    const product = config.products.find((p) => p.slug === "thank-you")!;
    // Simulate the pre-workbook seeded table with one owner edit on top.
    product.combinationPrices = product.combinationPrices.map((entry, i) =>
      i === 0 ? { ...entry, price: "999", seeded: false } : entry);
    const next = applyPricedExcel20261222(config);
    const after = next.products.find((p) => p.slug === "thank-you")!;
    expect(after.combinationPrices[0].price).toBe("999");
  });
});
