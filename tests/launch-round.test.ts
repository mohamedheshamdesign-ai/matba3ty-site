import { randomUUID } from "node:crypto";
import { describe, expect, test, vi } from "vitest";
import type { State } from "../src/lib/storage";
import type { Staff } from "../src/lib/schema";
const fixture = vi.hoisted(() => ({ state: {} as State, actor: {} as Staff }));
vi.mock("../src/lib/storage", async (load) => ({
  ...await load<typeof import("../src/lib/storage")>(),
  isDemo: () => false,
  readState: async () => structuredClone(fixture.state),
  mutate: async (operation: (state: State) => unknown) => {
    const next = structuredClone(fixture.state);
    const result = operation(next);
    fixture.state = next;
    return result;
  },
}));
import sharp from "sharp";
import { cleanProductionState, normalizeStoredConfig } from "../src/lib/production-initialization";
import { calculateAutoPrice, sheetUps } from "../src/lib/auto-pricing";
import { defaultAutoPricing } from "../src/lib/schema";
import { publicCatalog, publicQuote } from "../src/lib/pricing";
import { sitemapEntries, productData } from "../src/lib/discoverability";
import { imagePath } from "../src/lib/product-image";
import { saveStoreMedia } from "../src/lib/store-media";
import { seoImageBase, arabicImageAlt } from "../src/lib/image-seo";

describe("launch price seeding", () => {
  test("all 147 products priced: detailed combinations or starting price", () => {
    const config = cleanProductionState().config;
    expect(config.products).toHaveLength(147);
    expect(config.launchPricesSeeded).toBe(true);
    expect(config.productImagesV4Seeded).toBe(true);
    for (const product of config.products) {
      expect(product.image, product.id).toMatch(/-egypt-main$/);
      expect(product.gallery, product.id).toHaveLength(2);
      expect(product.seededPrice, product.id).toBe(true);
      if (product.saleMode === "detailed") {
        const priced = product.combinationPrices.filter((e) => e.price);
        expect(priced.length, product.id).toBeGreaterThanOrEqual(4);
        expect(priced.every((e) => e.seeded), product.id).toBe(true);
      } else {
        expect(Number(product.startingPrice), product.id).toBeGreaterThan(0);
        expect(product.startingPriceUnit, product.id).toBeTruthy();
      }
    }
    const cards = config.products.find((p) => p.id === "business-cards")!;
    const priceAt = (sides: string, qty: string) =>
      cards.combinationPrices.find((e) =>
        e.selections.some((s) => s.groupId === "sides" && s.valueId === sides) &&
        e.selections.some((s) => s.groupId === "quantity" && s.valueId === qty))?.price;
    expect(priceAt("one-side", "qty-100")).toBe("200");
    expect(priceAt("two-sides", "qty-1000")).toBe("756");
  });

  test("prices display while intake stays closed", () => {
    const config = cleanProductionState().config;
    const catalog = publicCatalog(config, false);
    expect(catalog.requestsOpen).toBe(false);
    expect(catalog.checkoutOpen).toBe(false);
    const cards = catalog.inquiries.find((i) => i.id === "business-cards")!;
    expect(cards.combinationPrices.some((e) => e.price === "200")).toBe(true);
    const rollUp = catalog.inquiries.find((i) => i.id === "printing-roll-up")!;
    expect(rollUp.startingPrice).toBe("1200");
    const quote = publicQuote(config, {
      productId: "business-cards", sizeId: "size-9x5", paperId: "paper-350",
      sides: 1, finishingIds: [], quantity: 100,
      selectedChoices: [
        { groupId: "card-paper", valueId: "card-paper-300" },
        { groupId: "protection", valueId: "no-lamination" },
        { groupId: "sides", valueId: "one-side" },
        { groupId: "quantity", valueId: "qty-100" },
      ],
    }, false);
    expect(quote.price).toBe("200");
  });

  test("re-seeding never overwrites owner edits", () => {
    const config = cleanProductionState().config;
    const edited = structuredClone(config);
    const cards = edited.products.find((p) => p.id === "business-cards")!;
    cards.combinationPrices = cards.combinationPrices.map((e) =>
      ({ ...e, price: "999", seeded: false }));
    cards.seededPrice = false;
    cards.image = "media-owner-upload";
    const rollUp = edited.products.find((p) => p.id === "printing-roll-up")!;
    rollUp.startingPrice = "2000";
    rollUp.seededPrice = false;
    const again = normalizeStoredConfig(edited);
    const cardsAgain = again.products.find((p) => p.id === "business-cards")!;
    expect(cardsAgain.combinationPrices.every((e) => e.price === "999")).toBe(true);
    expect(cardsAgain.image).toBe("media-owner-upload");
    expect(again.products.find((p) => p.id === "printing-roll-up")!.startingPrice).toBe("2000");
    // Even with the one-time flags cleared, owner-entered prices survive.
    const flagsCleared = structuredClone(edited);
    flagsCleared.launchPricesSeeded = false;
    flagsCleared.productImagesV4Seeded = false;
    const reseeded = normalizeStoredConfig(flagsCleared);
    expect(reseeded.products.find((p) => p.id === "business-cards")!
      .combinationPrices.every((e) => e.price === "999")).toBe(true);
    expect(reseeded.products.find((p) => p.id === "printing-roll-up")!.startingPrice).toBe("2000");
  });

  test("2026-12-22 market prices update stored seeded cards/flyers once, owner edits survive", () => {
    const stored = cleanProductionState().config;
    // Simulate the pre-approval stored config: old seeded tables, flag unset.
    const oldTables: Record<string, [string[], string[]]> = {
      "business-cards": [["150", "200", "300", "400"], ["180", "240", "360", "480"]],
      flyers: [["400", "600",  "1100", "1700"], ["500", "750", "1400", "2100"]],
    };
    stored.marketPrices20261222Applied = false;
    for (const [id, [one, two]] of Object.entries(oldTables)) {
      const product = stored.products.find((p) => p.id === id)!;
      for (const entry of product.combinationPrices) {
        const sides = entry.selections.find((sel) => sel.groupId === "sides")!.valueId;
        const qty = entry.selections.find((sel) => sel.groupId === "quantity")!.valueId;
        const index = ["qty-100", "qty-200", "qty-500", "qty-1000"].indexOf(qty);
        entry.price = (sides === "one-side" ? one : two)[index];
        entry.seeded = true;
      }
    }
    // Owner already re-priced flyers by hand: migration must not touch them.
    const flyers = stored.products.find((p) => p.id === "flyers")!;
    flyers.combinationPrices[0] = { ...flyers.combinationPrices[0], price: "999", seeded: false };
    const migrated = normalizeStoredConfig(stored);
    expect(migrated.marketPrices20261222Applied).toBe(true);
    const cards = migrated.products.find((p) => p.id === "business-cards")!;
    const cardPrice = (sides: string, qty: string) => cards.combinationPrices.find((e) =>
      e.selections.some((sel) => sel.groupId === "sides" && sel.valueId === sides) &&
      e.selections.some((sel) => sel.groupId === "quantity" && sel.valueId === qty))?.price;
    expect(cardPrice("one-side", "qty-100")).toBe("200");
    expect(cardPrice("one-side", "qty-500")).toBe("450");
    expect(cardPrice("two-sides", "qty-1000")).toBe("756");
    const flyersAfter = migrated.products.find((p) => p.id === "flyers")!;
    expect(flyersAfter.combinationPrices[0].price).toBe("999");
    expect(flyersAfter.combinationPrices.some((e) => e.price === "700")).toBe(false);
    // Untouched stored flyers (no owner edit) do move to the market table.
    const stored2 = structuredClone(stored);
    const flyers2 = stored2.products.find((p) => p.id === "flyers")!;
    flyers2.combinationPrices[0] = { ...flyers2.combinationPrices[0], price: "400", seeded: true };
    const migrated2 = normalizeStoredConfig(stored2);
    const flyerPrice = (sides: string, qty: string) =>
      migrated2.products.find((p) => p.id === "flyers")!.combinationPrices.find((e) =>
        e.selections.some((sel) => sel.groupId === "sides" && sel.valueId === sides) &&
        e.selections.some((sel) => sel.groupId === "quantity" && sel.valueId === qty))?.price;
    expect(flyerPrice("one-side", "qty-100")).toBe("250");
    expect(flyerPrice("one-side", "qty-500")).toBe("700");
    expect(flyerPrice("two-sides", "qty-1000")).toBe("1296");
  });
});

describe("automatic pricing (Print Calc logic)", () => {
  const paper = { id: "paper-x", name: "ورق", unit: "sheet", pricePerUnit: "20",
    gsm: 300, sizeCm: "32x45", sheetsPerReam: null } as never;
  const finishing = [{ id: "fin-x", name: "سيلوفان", basis: "per-sheet",
    price: "3", setupCost: "0", minCharge: "0" }] as never[];

  test("sheet division picks the best layout including rotation", () => {
    const auto = { ...defaultAutoPricing(), itemW: 90, itemH: 50, sheetW: 320, sheetH: 450 };
    expect(sheetUps(auto)).toBeGreaterThanOrEqual(20);
    expect(sheetUps({ ...auto, itemW: 500, itemH: 500 })).toBe(0);
  });

  test("worked price: waste, overhead, markup, rounding, tax off by default", () => {
    const auto = { ...defaultAutoPricing(), paperId: "paper-x", finishingIds: ["fin-x"] };
    const result = calculateAutoPrice(auto, { quantity: 100, sides: 1, paper, finishing });
    expect(result.missing).toEqual([]);
    expect(result.ups).toBeGreaterThan(0);
    expect(result.paperFromMaster).toBe(true);
    expect(result.finishingFromMaster).toBe(true);
    expect(result.tax).toBe(0);
    expect(result.total % 10).toBe(0);
    expect(result.total).toBeGreaterThanOrEqual(100);
    const taxed = calculateAutoPrice({ ...auto, taxEnabled: true },
      { quantity: 100, sides: 1, paper, finishing });
    expect(taxed.total).toBeGreaterThan(result.total);
    const twoSides = calculateAutoPrice(auto, { quantity: 100, sides: 2, paper, finishing });
    expect(twoSides.total).toBeGreaterThan(result.total);
  });

  test("falls back to editable sheet price while master data is unpriced", () => {
    const unpriced = { id: "paper-x", name: "ورق", unit: "sheet", pricePerUnit: "",
      gsm: 300, sizeCm: "32x45", sheetsPerReam: null } as never;
    const auto = { ...defaultAutoPricing(), paperId: "paper-x", paperSheetPrice: "15" };
    const result = calculateAutoPrice(auto, { quantity: 500, sides: 1, paper: unpriced });
    expect(result.missing).toEqual([]);
    expect(result.paperFromMaster).toBe(false);
    const missing = calculateAutoPrice({ ...auto, paperSheetPrice: "" },
      { quantity: 500, sides: 1, paper: unpriced });
    expect(missing.missing.length).toBeGreaterThan(0);
  });
});

describe("SEO on in prelaunch production", () => {
  test("previewOnly is false for production prelaunch, true for staging/demo", async () => {
    const load = async (env: Record<string, string>) => {
      vi.resetModules();
      for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
      const mod = await import("../src/lib/discoverability");
      vi.unstubAllEnvs();
      return mod.previewOnly;
    };
    // Production prelaunch: SEO on even though intake is still gated.
    expect(await load({ SITE_URL: "https://www.matba3ty.store",
      NEXT_PUBLIC_MATBA3TY_PRELAUNCH: "true" })).toBe(false);
    expect(await load({ SITE_URL: "https://www.matba3ty.store",
      MATBA3TY_DEMO: "true" })).toBe(true);
    expect(await load({ SITE_URL: "http://localhost:3000" })).toBe(true);
  });

  test("sitemap carries descriptive image URLs and JSON-LD carries offers", () => {
    const config = cleanProductionState().config;
    const entries = sitemapEntries(config, "https://www.matba3ty.store");
    expect(entries.length).toBeGreaterThan(80);
    const cards = entries.find((e) => e.url.endsWith("/products/business-cards"))!;
    expect(cards.images?.[0]).toBe(
      "https://www.matba3ty.store/shop/business-cards-printing-egypt-main.webp");
    const listing = publicCatalog(config, false).inquiries.find((i) => i.id === "business-cards")!;
    const ld = JSON.parse(productData(listing as never, listing.description).__html);
    const product = ld["@graph"][0];
    expect(product.brand).toMatchObject({ name: "مطبعتي", alternateName: "Matba3ty" });
    // Approved base (cards 200/100, 2026-12-22) may publish; no
    // availability claim and no preliminary tiers as exact offers.
    if (product.offers) {
      expect(product.offers).not.toHaveProperty("availability");
      expect(product.offers.price).toBe(200);
    }
    const verified = JSON.parse(
      productData(listing as never, listing.description, false, undefined, true).__html,
    )["@graph"][0];
    expect(verified.offers).toMatchObject({ priceCurrency: "EGP", price: 200 });
  });
});

describe("automatic image SEO pipeline", () => {
  test("naming and Arabic alt are generated from the product", () => {
    expect(seoImageBase("business-cards")).toBe("business-cards-printing-egypt");
    expect(seoImageBase("printing-roll-up")).toBe("roll-up-printing-egypt");
    expect(arabicImageAlt("كروت شخصية", "main")).toContain("كروت شخصية");
    expect(arabicImageAlt("كروت شخصية", "main")).toContain("مطبعتي");
    expect(imagePath("business-cards-printing-egypt-main"))
      .toBe("/shop/business-cards-printing-egypt-main.webp");
    expect(imagePath("business-cards-printing-egypt-main-a1b2c3d4"))
      .toBe("/api/v1/media/business-cards-printing-egypt-main-a1b2c3d4.webp");
  });

  test("upload gets descriptive filename, Arabic alt, WebP compression, sitemap entry", async () => {
    const png = await sharp({
      create: { width: 2000, height: 1500, channels: 3,
        background: { r: 16, g: 24, b: 48 } },
    }).png().toBuffer();
    fixture.actor = { id: randomUUID(), role: "owner", active: true,
      name: "Fictional owner", permissions: [] } as Staff;
    fixture.state = cleanProductionState() as State;
    fixture.state.staff = [fixture.actor];
    const saved = await saveStoreMedia(fixture.actor, "catalog", png, "image/png",
      { slug: "business-cards", name: "كروت شخصية", kind: "main" });
    expect(saved.filename).toMatch(/^business-cards-printing-egypt-main-[0-9a-f]{8}\.webp$/);
    expect(saved.alt).toContain("كروت شخصية");
    const record = fixture.state.media!.find((m) => m.id === saved.id)!;
    expect(record.alt).toBe(saved.alt);
    expect(record.width).toBeGreaterThan(0);
    expect(record.data!.length).toBeLessThanOrEqual(200_000);
    // Attach as the product cover: sitemap image entry uses descriptive URL.
    const config = structuredClone(fixture.state.config);
    config.products.find((p) => p.id === "business-cards")!.image = saved.id;
    const entries = sitemapEntries(config, "https://www.matba3ty.store");
    const cards = entries.find((e) => e.url.endsWith("/products/business-cards"))!;
    expect(cards.images?.[0]).toBe(`https://www.matba3ty.store/api/v1/media/${saved.filename}`);
  });
});
