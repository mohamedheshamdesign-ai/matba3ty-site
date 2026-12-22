import { describe, expect, it } from "vitest";
import {
  applyVistaprintCatalogSeeding,
  cleanProductionState,
  normalizeStoredConfig,
} from "../src/lib/production-initialization";
import { vistaprintProductSeeds } from "../src/lib/vistaprint-catalog";
import { configSchema } from "../src/lib/schema";
import { publicCatalog, publicQuote } from "../src/lib/pricing";

const seedIds = new Set(vistaprintProductSeeds.map((seed) => seed.id));

/** A live-shaped config from before this round: every old flag true, the
 * 46 original products with owner edits, no Vistaprint products yet. */
function liveShapedConfig() {
  const config = cleanProductionState().config;
  config.products = config.products.filter((product) => !seedIds.has(product.id));
  config.choiceGroups = config.choiceGroups.filter(
    (group) => !["quantity-mid", "apparel-size"].includes(group.id),
  );
  config.vistaprintCatalogInitialized = false;
  // The priced-workbook round already ran in the clean state; simulate
  // the pre-Vistaprint assignments for the two products it moved onto
  // the quantity-mid/apparel groups this fixture removes.
  for (const id of ["tote-bags", "uniforms"]) {
    const product = config.products.find((item) => item.id === id);
    if (product) product.customerChoices = [{ groupId: "quantity-small", valueOverrides: [] }];
  }
  const cards = config.products.find((product) => product.id === "business-cards")!;
  cards.name = "كروت محمد الخاصة";
  cards.startingPrice = "999";
  return config;
}

describe("vistaprint catalog seeding", () => {
  it("seeds every new product once into a live-shaped config, existing records untouched", () => {
    const live = liveShapedConfig();
    const before = structuredClone(live.products);
    const beforeCategories = structuredClone(live.categories);
    const beforeGroups = structuredClone(live.choiceGroups);

    const seeded = normalizeStoredConfig(structuredClone(live));
    expect(configSchema.safeParse(seeded).success).toBe(true);
    expect(seeded.vistaprintCatalogInitialized).toBe(true);
    expect(seeded.products).toHaveLength(46 + vistaprintProductSeeds.length);
    // Existing products/categories/groups are byte-identical.
    expect(seeded.products.slice(0, before.length)).toEqual(before);
    expect(seeded.categories).toEqual(beforeCategories);
    expect(seeded.choiceGroups.slice(0, beforeGroups.length)).toEqual(beforeGroups);
    expect(seeded.choiceGroups.map((group) => group.id)).toContain("quantity-mid");
    expect(seeded.choiceGroups.map((group) => group.id)).toContain("apparel-size");

    for (const seed of vistaprintProductSeeds) {
      const product = seeded.products.find((item) => item.id === seed.id)!;
      expect(product, seed.id).toBeTruthy();
      expect(product.slug).toBe(seed.id);
      expect(product.categoryId).toBe(seed.categoryId);
      expect(product.saleMode).toBe(seed.saleMode);
      expect(product.active).toBe(false);
      expect(product.inquiries).toBe(true);
      expect(product.customerChoicesInitialized).toBe(true);
      expect(product.customerChoices.length, seed.id).toBeGreaterThan(0);
      expect(product.image).toBe(`${seed.id}-printing-egypt-main`);
      expect(product.gallery).toEqual([
        `${seed.id}-printing-egypt-detail`,
        `${seed.id}-printing-egypt-size`,
      ]);
      expect(product.details?.about).toBeTruthy();
      expect(product.details?.faqs.length).toBeGreaterThanOrEqual(3);
      expect(product.seededPrice).toBe(true);
      if (seed.saleMode === "detailed") {
        expect(product.combinationPrices.length, seed.id).toBeGreaterThanOrEqual(4);
        expect(product.combinationPrices.every((entry) => entry.seeded && entry.price)).toBe(true);
      } else {
        expect(Number(product.startingPrice), seed.id).toBeGreaterThan(0);
        expect(product.startingPriceUnit).toBeTruthy();
      }
    }

    // A second normalize is a no-op.
    expect(normalizeStoredConfig(structuredClone(seeded))).toEqual(seeded);
    expect(applyVistaprintCatalogSeeding(seeded)).toBe(seeded);
  });

  it("respects an owner deletion and a pre-existing same-slug product", () => {
    const seeded = normalizeStoredConfig(liveShapedConfig());
    seeded.products = seeded.products.filter((product) => product.id !== "printed-mugs");
    const normalized = normalizeStoredConfig(structuredClone(seeded));
    expect(normalized.products.some((product) => product.id === "printed-mugs")).toBe(false);
    expect(normalized.products).toHaveLength(46 + vistaprintProductSeeds.length - 1);

    const live = liveShapedConfig();
    const ownerMug = structuredClone(
      live.products.find((product) => product.id === "business-cards")!,
    );
    ownerMug.id = "owner-mugs";
    ownerMug.slug = "printed-mugs";
    ownerMug.name = "مج محمد الخاص";
    live.products.push(ownerMug);
    const withOwner = normalizeStoredConfig(structuredClone(live));
    const mugs = withOwner.products.filter((product) => product.slug === "printed-mugs");
    expect(mugs).toHaveLength(1);
    expect(mugs[0].name).toBe("مج محمد الخاص");
    expect(withOwner.products).toHaveLength(47 + vistaprintProductSeeds.length - 1);
  });

  it("new detailed and quote products price and reach the public catalog", () => {
    const config = cleanProductionState().config;
    const catalog = publicCatalog(config, false);
    expect(catalog.inquiries).toHaveLength(147);
    const mugs = catalog.inquiries.find((item) => item.id === "printed-mugs")!;
    expect(mugs.combinationPrices.length).toBeGreaterThanOrEqual(4);
    const wedding = catalog.inquiries.find((item) => item.id === "wedding-invitations")!;
    expect(Number(wedding.startingPrice)).toBeGreaterThan(0);

    const quote = publicQuote(config, {
      productId: "printed-mugs", sizeId: "size-1", paperId: "paper-1",
      sides: 1, finishingIds: [], quantity: 10,
      selectedChoices: [{ groupId: "quantity-mid", valueId: "qty-mid-10" }],
    }, false);
    expect(quote.price).toBe("1050");

    const shirts = publicQuote(config, {
      productId: "printed-tshirts", sizeId: "size-1", paperId: "paper-1",
      sides: 1, finishingIds: [], quantity: 25,
      selectedChoices: [
        { groupId: "apparel-size", valueId: "size-l" },
        { groupId: "quantity-mid", valueId: "qty-mid-25" },
      ],
    }, false);
    expect(shirts.price).toBe("4805");
  });
});
