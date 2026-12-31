import { describe, expect, it } from "vitest";
import {
  additionalProductSeeds,
  cleanProductionState,
  normalizeStoredConfig,
  placeholderDescription,
} from "../src/lib/production-initialization";
import {
  defaultCategories, OFFERS_CATEGORY,
  defaultCategoryIdByProduct,
  sectors,
} from "../src/lib/categories";
import { productGallery, wrongThirdPictures } from "../src/lib/product-image";
import { publicCatalog } from "../src/lib/pricing";
import { sitemapEntries } from "../src/lib/discoverability";
import { startingPriceInfo } from "../src/lib/discovery";

const startingPrice = (item: Parameters<typeof startingPriceInfo>[0]) => startingPriceInfo(item)?.price ?? null;

describe("categories", () => {
  it("covers all 147 products exactly once with sensible counts", () => {
    const config = cleanProductionState().config;
    expect(config.products).toHaveLength(147);
    expect(config.categories.map((c) => c.id)).toEqual(
      [...defaultCategories.map((c) => c.id), OFFERS_CATEGORY],
    );
    const counts = new Map<string, number>();
    for (const product of config.products) {
      expect(product.categoryId).toBe(defaultCategoryIdByProduct[product.id]);
      expect(product.otherCategories).toEqual([]);
      counts.set(product.categoryId, (counts.get(product.categoryId) ?? 0) + 1);
    }
    expect([...counts.values()].reduce((a, b) => a + b, 0)).toBe(147);
    expect(Object.fromEntries(counts)).toEqual({
      cards: 20,
      "flyers-brochures": 8,
      "paper-notebooks": 22,
      "stickers-vinyl": 18,
      packaging: 21,
      "large-format": 22,
      promotional: 28,
      "design-services": 8,
    });
  });

  it("keeps every product reachable from a sector section", () => {
    const config = cleanProductionState().config;
    const inSectors = new Set(sectors.flatMap((sector) => sector.productIds));
    for (const product of config.products)
      expect(inSectors.has(product.id), product.id).toBe(true);
  });

  it("migrates a stored original-catalog config and respects owner edits after", () => {
    const legacy = structuredClone(cleanProductionState().config) as unknown as Record<string, unknown>;
    // Simulate the pre-category stored shape.
    legacy.categories = [{ id: "original-catalog", name: "القائمة الأصلية", description: "" }];
    legacy.categorySystemInitialized = false;
    legacy.productGalleryInitialized = false;
    legacy.additionalProductsInitialized = false;
    legacy.products = (legacy.products as Record<string, unknown>[])
      .filter((p) => !additionalProductSeeds.some((seed) => seed.id === p.id))
      .map((p) => ({ ...p, categoryId: "original-catalog", gallery: [], description: placeholderDescription }));
    const migrated = normalizeStoredConfig(legacy);
    expect(migrated.products).toHaveLength(147);
    expect(migrated.categories.some((c) => c.id === "original-catalog")).toBe(false);
    expect(migrated.products.every((p) => p.categoryId === defaultCategoryIdByProduct[p.id])).toBe(true);
    expect(migrated.products.every((p) => p.description.trim() && p.description !== placeholderDescription)).toBe(true);
    const rollUp = migrated.products.find((p) => p.id === "printing-roll-up")!;
    expect(rollUp.customerChoices.map((a) => a.groupId)).toEqual(["roll-up-size", "quantity-small"]);
    expect(migrated.choiceGroups.some((g) => g.id === "roll-up-size")).toBe(true);

    // Owner edits after seeding are respected: hidden category, moved
    // product, cleared gallery and a deleted additional product stay.
    const edited = structuredClone(migrated);
    edited.categories[0].visible = false;
    edited.products[0].categoryId = "packaging";
    edited.products[0].gallery = [];
    edited.products = edited.products.filter((p) => p.id !== "uniforms");
    const again = normalizeStoredConfig(edited);
    expect(again.categories[0].visible).toBe(false);
    expect(again.products[0].categoryId).toBe("packaging");
    expect(again.products[0].gallery).toEqual([]);
    expect(again.products.some((p) => p.id === "uniforms")).toBe(false);
    // Hidden categories leave the public catalog and sitemap paths.
    const catalog = publicCatalog(again);
    expect(catalog.categories.some((c) => c.id === again.categories[0].id)).toBe(false);
    expect(sitemapEntries(again, "https://example.com").map((e) => e.url))
      .not.toContain(`https://example.com/categories/${again.categories[0].id}`);
  });
});

describe("gallery", () => {
  it("calls a picture a size guide only when the owner marks it", () => {
    const product = { id: "x", name: "منتج", image: "media-1", gallery: ["media-2", "media-3"] };
    expect(productGallery(product).map((image) => image.kind)).toEqual(["main", "extra", "extra"]);
    const marked = productGallery({ ...product, sizeGuide: "media-3" });
    expect(marked.map((image) => image.label)).toEqual(["الصورة الرئيسية", "صورة إضافية 2", "دليل المقاس"]);
    expect(productGallery({ ...product, sizeGuide: "media-1" })[0].kind).toBe("main");
  });

  it("leaves pictures of another product out of the page, the data and the sitemap", () => {
    const config = cleanProductionState().config;
    expect(wrongThirdPictures).toHaveLength(35);
    const entries = sitemapEntries(config, "https://example.com");
    for (const id of wrongThirdPictures) {
      const product = config.products.find((item) => item.id === id)!;
      expect(productGallery(product), id).toHaveLength(2);
      const images = entries.find((entry) => entry.url.endsWith(`/products/${product.slug}`))?.images ?? [];
      expect(images.some((url) => /-size\.webp$/.test(url)), id).toBe(false);
    }
  });

  it("seeds main, detail and another view for every product, without the wrong pictures", () => {
    const config = cleanProductionState().config;
    for (const product of config.products) {
      const gallery = productGallery(product);
      expect(product.gallery, product.id).toHaveLength(2);
      const wrong = wrongThirdPictures.includes(product.id);
      expect(gallery.map((image) => image.kind), product.id)
        .toEqual(wrong ? ["main", "detail"] : ["main", "detail", "extra"]);
      expect(gallery[0].id).toMatch(/-egypt-main$/);
      expect(gallery[1].id).toBe(gallery[0].id.replace(/-main$/, "-detail"));
      expect(gallery.every((image) => image.alt.trim())).toBe(true);
      expect(product.imageAlt).toContain("من مطبعتي");
      if (wrong) continue;
      expect(gallery[2].id).toBe(gallery[0].id.replace(/-main$/, "-size"));
      expect(gallery[2].label).toMatch(/^(صورة إضافية|من زاوية تانية)$/);
      expect(gallery[2].alt).not.toContain("مقاس");
    }
    const entries = sitemapEntries(config, "https://example.com");
    const cards = entries.find((e) => e.url.endsWith("/products/business-cards"))!;
    expect(cards.images).toHaveLength(3);
    expect(entries.some((e) => e.url.endsWith("/categories/cards"))).toBe(true);
  });

  it("degrades to the main image only", () => {
    expect(productGallery({ id: "x", name: "منتج", image: "media-1", gallery: [] }))
      .toHaveLength(1);
    expect(productGallery({ id: "x", name: "منتج", image: "", gallery: [] }))
      .toEqual([]);
  });
});

describe("additional products and starting price", () => {
  it("adds the 12 products with seeded launch prices and sensible modes", () => {
    const config = cleanProductionState().config;
    expect(additionalProductSeeds).toHaveLength(12);
    for (const seed of additionalProductSeeds) {
      const product = config.products.find((p) => p.id === seed.id)!;
      expect(product.packs).toEqual([]);
      if (product.saleMode === "detailed") {
        expect(product.combinationPrices.length).toBeGreaterThan(0);
        expect(product.combinationPrices.every((e) => e.price && e.seeded)).toBe(true);
      } else {
        expect(Number(product.startingPrice)).toBeGreaterThan(0);
        expect(product.seededPrice).toBe(true);
      }
      expect(product.customerChoices.length).toBeGreaterThan(0);
      expect(product.description.trim()).not.toBe("");
    }
    const mode = (id: string) => config.products.find((p) => p.id === id)!.saleMode;
    expect(mode("printing-lanyards")).toBe("detailed");
    expect(mode("printing-envelopes")).toBe("detailed");
    expect(mode("tote-bags")).toBe("quote");
    expect(mode("uniforms")).toBe("quote");
  });

  it("shows the lowest priced combination only once prices exist", () => {
    const base = { saleMode: "detailed", combinationPrices: [], packs: [] } as never;
    expect(startingPrice(base)).toBeNull();
    const priced = {
      saleMode: "detailed",
      combinationPrices: [{ price: "900" }, { price: "" }, { price: "450" }],
      packs: [],
    } as never;
    expect(startingPrice(priced)).toBe(450);
    const quote = { saleMode: "quote", combinationPrices: [{ price: "10" }], packs: [], startingPrice: "1250" } as never;
    expect(startingPrice(quote)).toBe(1250);
  });
});
