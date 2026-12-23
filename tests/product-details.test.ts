import { describe, expect, it } from "vitest";
import {
  applyProductDetailsSeeding,
  cleanProductionState,
  normalizeStoredConfig,
} from "../src/lib/production-initialization";
import { defaultProductDetails } from "../src/lib/product-details";
import { publicCatalog } from "../src/lib/pricing";
import { productData } from "../src/lib/discoverability";

describe("product details seeding", () => {
  it("seeds rich detail content for all 147 products", () => {
    const config = cleanProductionState().config;
    expect(config.productDetailsInitialized).toBe(true);
    expect(config.products).toHaveLength(147);
    for (const product of config.products) {
      expect(defaultProductDetails(product.id), product.id).toBeDefined();
      expect(product.details?.about.trim().length, product.id).toBeGreaterThan(40);
      expect(product.details?.included.trim(), product.id).toBeTruthy();
      expect(product.details?.designRequirements.trim(), product.id).toBeTruthy();
      expect(product.details?.faqs.length, product.id).toBeGreaterThanOrEqual(3);
      for (const faq of product.details?.faqs ?? []) {
        expect(faq.question.trim()).toBeTruthy();
        expect(faq.answer.trim()).toBeTruthy();
        // No invented prices, turnaround or delivery promises.
        expect(faq.answer).not.toMatch(/\d+\s*(جنيه|يوم|أيام|ساعة)/);
      }
      // Seeded alt no longer describes the old navy-backdrop photos.
      expect(product.imageAlt ?? "").not.toContain("على خلفية كحلي بسيطة");
    }
  });

  it("fills a legacy stored config once, then respects owner edits/deletions", () => {
    const legacy = structuredClone(cleanProductionState().config) as Record<
      string,
      unknown
    >;
    legacy.productDetailsInitialized = false;
    const products = legacy.products as Record<string, unknown>[];
    for (const product of products) delete product.details;
    products[0].imageAlt = `${products[0].name} على خلفية كحلي بسيطة`;

    const seeded = normalizeStoredConfig(legacy);
    expect(seeded.productDetailsInitialized).toBe(true);
    expect(seeded.products.every((p) => p.details?.about)).toBe(true);
    expect(seeded.products[0].imageAlt).toBe(`${seeded.products[0].name} من مطبعتي`);

    // Owner clears a product's sections: never re-seeded.
    const edited = structuredClone(seeded);
    edited.products[0].details = {
      about: "", specs: "", included: "", designRequirements: "", faqs: [],
    };
    edited.products[1].details = {
      about: "نص صاحب المتجر", specs: "", included: "",
      designRequirements: "", faqs: [{ question: "س؟", answer: "ج." }],
    };
    const respected = normalizeStoredConfig(edited);
    expect(respected.products[0].details?.about).toBe("");
    expect(respected.products[0].details?.faqs).toEqual([]);
    expect(respected.products[1].details?.about).toBe("نص صاحب المتجر");
    expect(applyProductDetailsSeeding(respected)).toBe(respected);
  });

  it("exposes details and choice-derived specs in the public catalog", () => {
    const config = cleanProductionState().config;
    const catalog = publicCatalog(config, false);
    const listed = [...catalog.products, ...catalog.inquiries];
    expect(listed.length).toBeGreaterThan(0);
    for (const product of listed)
      expect(product.details?.about, product.id).toBeTruthy();
    const cards = listed.find((p) => p.id === "business-cards");
    const groupNames = (cards?.customerChoices ?? []).map((g) => g.name);
    expect(groupNames).toContain("ورق الكروت");
    expect(groupNames).toContain("الكمية");
  });

  it("emits FAQPage structured data only when real FAQs exist", () => {
    const catalog = publicCatalog(cleanProductionState().config, false);
    const product = [...catalog.products, ...catalog.inquiries].find(
      (p) => p.id === "printing-roll-up",
    )!;
    const html = productData(product, product.description, false).__html;
    const parsed = JSON.parse(html);
    const faqPage = parsed["@graph"].find(
      (node: { "@type": string }) => node["@type"] === "FAQPage",
    );
    expect(faqPage.mainEntity.length).toBe(product.details?.faqs.length);
    expect(faqPage.mainEntity[0].acceptedAnswer.text).toBeTruthy();

    const bare = { ...product, details: undefined };
    const bareHtml = productData(bare, product.description, false).__html;
    expect(bareHtml).not.toContain("FAQPage");
  });
});
