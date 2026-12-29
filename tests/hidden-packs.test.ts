import { afterEach, describe, expect, it, vi } from "vitest";
import { startingPriceInfo } from "../src/lib/discovery";
import { priceApprovalSummary, shownStart } from "../src/lib/price-approval";
import { publicCatalog } from "../src/lib/pricing";
import { productFeed } from "../src/lib/product-feeds";
import { cleanProductionState } from "../src/lib/production-initialization";

afterEach(() => vi.unstubAllEnvs());

// Stickers kept an old pack with a stand-in price of 1 next to a real table
// that starts at 190. Approving the product stored 1, and 1 went to the feed.
describe("old packs behind a price table", () => {
  const shop = () => {
    vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "true");
    const { config } = cleanProductionState();
    const product = config.products.find((item) => item.id === "printing-stickers")!;
    product.packs = [{ id: "old", name: "كام x كام user will enter", price: "1", cost: "" }];
    return { config, product };
  };
  it("never set the price that is approved", () => {
    const { config, product } = shop();
    const seen = startingPriceInfo(publicCatalog(config, true).inquiries.find((item) => item.id === product.id)!)!.price;
    expect(seen).toBeGreaterThan(1);
    expect(shownStart(config, product)?.price).toBe(seen);
    expect(priceApprovalSummary(config).priced.find((item) => item.product.id === product.id)?.price).toBe(seen);
  });
  it("do not come back when the owner makes prices final", () => {
    const { config, product } = shop();
    const before = shownStart(config, product)!.price;
    config.settings.pricesVerified = true; product.active = true;
    const seen = publicCatalog(config, true).products.find((item) => item.id === product.id)!;
    expect(startingPriceInfo(seen)?.price).toBe(before);
    expect(seen.packs?.[0]).not.toHaveProperty("price");
    expect(shownStart(config, product)?.price).toBe(before);
    expect(productFeed(config).items.find((item) => item.id === product.id)?.price ?? `${before.toFixed(2)} EGP`).toBe(`${before.toFixed(2)} EGP`);
  });
  it("say nothing at all when the customer sees no price", () => {
    const { config, product } = shop();
    product.combinationPrices = []; product.startingPrice = "";
    expect(shownStart(config, product)).toBeNull();
  });
  it("agree with the shop for every product", () => {
    const { config } = shop(), shown = publicCatalog(config, true);
    for (const item of [...shown.products, ...shown.inquiries]) {
      const product = config.products.find(({ id }) => id === item.id)!;
      if (product.saleMode !== "quote") expect(shownStart(config, product)?.price, item.id).toBe(startingPriceInfo(item)?.price);
    }
  });
});
