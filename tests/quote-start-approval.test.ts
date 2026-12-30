import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { approvedStart, priceApprovalSummary } from "../src/lib/price-approval";
import { publicCatalog } from "../src/lib/pricing";
import { productFeed } from "../src/lib/product-feeds";
import { cleanProductionState } from "../src/lib/production-initialization";

function shop() {
  const { config } = cleanProductionState();
  config.settings.pricesVerified = false;
  const rollUp = config.products.find((item) => item.saleMode === "quote" && item.id.includes("roll-up"))!;
  Object.assign(rollUp, { startingPrice: "1200", startingPriceUnit: "للوحدة 80×200 سم", seededPrice: true, inquiries: true, approvedPrice: undefined });
  return { config, rollUp };
}
const seen = (config: ReturnType<typeof shop>["config"], id: string) => {
  const catalog = publicCatalog(config, true);
  return [...catalog.products, ...catalog.inquiries].find((item) => item.id === id)!;
};

describe("«يبدأ من» of a quote product in the price review", () => {
  it("lists every one a customer sees, with the same figure and its unit", () => {
    const { config, rollUp } = shop();
    const { starts } = priceApprovalSummary(config);
    expect(starts.find((item) => item.product.id === rollUp.id)).toMatchObject({ price: 1200, unit: "للوحدة 80×200 سم", approved: false });
    const catalog = publicCatalog(config, true);
    const shown = [...catalog.products, ...catalog.inquiries].filter((item) => item.saleMode === "quote" && Number(item.startingPrice) > 0);
    expect(starts.map((item) => item.product.id).sort()).toEqual(shown.map((item) => item.id).sort());
  });
  it("counts them with the rest, and only the approved figure as approved", () => {
    const { config, rollUp } = shop();
    const before = priceApprovalSummary(config).states;
    expect(before.base.shown).toBe(priceApprovalSummary(config).priced.length + priceApprovalSummary(config).starts.length);
    Object.assign(rollUp, { seededPrice: false, approvedPrice: "1200" });
    const after = priceApprovalSummary(config).states;
    expect(after.base).toEqual({ shown: before.base.shown, approved: before.base.approved + 1, preliminary: before.base.preliminary - 1 });
    expect(after.needsAttention).toBe(before.needsAttention - 1);
    rollUp.startingPrice = "1300";
    expect(approvedStart(config, rollUp)).toBeNull();
    expect(priceApprovalSummary(config).states.base).toEqual(before.base);
  });
  it("leaves out one with no figure, and never blocks the rest", () => {
    const { config, rollUp } = shop();
    rollUp.startingPrice = "";
    const { starts, quote, missing } = priceApprovalSummary(config);
    expect(starts.some((item) => item.product.id === rollUp.id)).toBe(false);
    expect(quote).toContain(rollUp);
    expect(missing.some((item) => item.product.id === rollUp.id)).toBe(false);
  });
  it("stays a price to agree on: no feed and no approved mark for customers", () => {
    const { config, rollUp } = shop();
    Object.assign(rollUp, { seededPrice: false, approvedPrice: "1200" });
    expect(seen(config, rollUp.id)).toMatchObject({ saleMode: "quote", priceApproved: false });
    for (const verified of [false, true]) {
      config.settings.pricesVerified = verified;
      expect(productFeed(config).items.some((item) => JSON.stringify(item).includes(rollUp.slug))).toBe(false);
    }
  });
});
