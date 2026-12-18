import { expect, it } from "vitest";
import {
  cleanProductionState, isEmptyProductionBaseline, normalizeStoredConfig,
  productionSetupEndpoint, productionOrigin, productionProject,
} from "../src/lib/production-initialization";
import { configSchema } from "../src/lib/schema";

const base = {
  NEXT_PUBLIC_MATBA3TY_PRELAUNCH: "true",
  NEXT_PUBLIC_MATBA3TY_STAGING: "false",
  MATBA3TY_STAGING_GATE: "false",
  SITE_URL: productionOrigin,
  PRELAUNCH_PROJECT_REF: productionProject,
  OWNER_SETUP_TOKEN: "fictional-existing-token-value-only-for-tests",
};

it("accepts only the pinned isolated production bootstrap target", () => {
  expect(productionSetupEndpoint(base)).toBe(`${productionOrigin}/api/v1/setup`);
  for (const environment of [
    { ...base, PRELAUNCH_PROJECT_REF: "hqaifsdftuchvtqsjyzf" },
    { ...base, SITE_URL: "https://fictional.example.invalid" },
    { ...base, NEXT_PUBLIC_MATBA3TY_STAGING: "true" },
    { ...base, NEXT_PUBLIC_MATBA3TY_PRELAUNCH: "false" },
    { ...base, STAGING_SERVICE_ROLE_KEY: "fictional-preview-key" },
    { ...base, SUPABASE_URL: "https://fictional-preview.supabase.co" },
    { ...base, VERCEL: "1", VERCEL_ENV: "preview" },
    { ...base, OWNER_SETUP_TOKEN: undefined },
    { ...base, NETLIFY: "true", CONTEXT: "deploy-preview" },
    { ...base, PAYMOB_VERIFIED: "true" },
  ]) expect(() => productionSetupEndpoint(environment)).toThrow();
});

it("builds only the source catalog with disabled prices, payments and operational records", () => {
  const state = cleanProductionState();
  expect(state.stagingProject).toBe(productionProject);
  expect(state.config.products).toHaveLength(34);
  expect(state.config.categories).toEqual([expect.objectContaining({ id: "original-catalog" })]);
  expect(state.config.products.every(product => product.categoryId === "original-catalog" && product.otherCategories.length === 0)).toBe(true);
  // The 25 original products keep the unconfirmed-availability note; the 9
  // competitor quote products carry their own honest quote descriptions.
  expect(state.config.products.slice(0, 25).every(product => product.description.includes("التوافر والمواصفات غير مؤكدة"))).toBe(true);
  expect(state.config.products.slice(25).filter(product => product.saleMode === "quote").every(product => product.description.includes("يُأكد على واتساب"))).toBe(true);
  expect(state.config.products.find(product => product.id === "business-cards")?.saleMode).toBe("detailed");
  expect(state.config.products.find(product => product.id === "printing-banners")?.saleMode).toBe("quote");
  expect(state.config.discounts).toEqual([]);
  expect(state.config.products.filter(product => product.active)).toHaveLength(0);
  expect(state.config.products.filter(product => !product.active && product.inquiries)).toHaveLength(34);
  expect(state.config.products.every(product => product.packs.length === 0 && product.quantities.length === 1 &&
    product.quantities[0] === 1 && product.sides.length === 1 && product.sides[0] === 1 &&
    product.pricing.method === "markup" && product.pricing.markupPct === 0 &&
    product.overheadPct === 0 && product.priceBreaks.length === 0)).toBe(true);
  expect(state.config).toMatchObject({ sizes: [], machines: [], shipping: [{ enabled: false }] });
  expect(state.config.papers).toHaveLength(130);
  expect(state.config.finishing).toHaveLength(18);
  expect(state.config.settings).toMatchObject({ pricesVerified: false, transferEnabled: false, transferInstructions: "", quoteRequestsEnabled: false, minimumOrder: "0", minJobPrice: "0" });
  expect(state.staff).toEqual([]);
  expect(state.orders).toEqual([]);
  expect(state.quotations).toEqual([]);
  expect(state.uploads).toEqual([]);
});

const emptyBaseline = () => ({
  stagingProject: productionProject,
  config: { categories: [], finishing: [], machines: [], papers: [], products: [], sizes: [] },
  staff: [], orders: [], uploads: [], audit: [], priceHistory: [],
});

it("recognizes the exact empty production placeholder for initialization", () => {
  const baseline = emptyBaseline();
  expect(isEmptyProductionBaseline(baseline)).toBe(true);
  expect(isEmptyProductionBaseline({ ...baseline, retained: "fictional" })).toBe(false);
  expect(isEmptyProductionBaseline({ ...baseline, stagingProject: "hqaifsdftuchvtqsjyzf" })).toBe(false);
  expect(isEmptyProductionBaseline({ ...baseline, orders: [{ id: "fictional-order" }] })).toBe(false);
});

it("accepts extra empty collections and keys on the empty baseline", () => {
  const baseline = emptyBaseline();
  // Shapes earlier writers plausibly stored: extra empty state collections,
  // extra empty config sections, an empty or all-default settings object.
  expect(isEmptyProductionBaseline({ ...baseline, quotations: [] })).toBe(true);
  expect(isEmptyProductionBaseline({
    ...baseline, quotations: [], media: [], authChanges: [], reorderOperations: [],
    ownerReady: false,
  })).toBe(true);
  expect(isEmptyProductionBaseline({
    ...baseline,
    config: { ...baseline.config, shipping: [], discounts: [], settings: {} },
  })).toBe(true);
  expect(isEmptyProductionBaseline({
    ...baseline,
    config: {
      ...baseline.config,
      settings: {
        shopName: "", whatsapp: "", email: "", pricesVerified: false,
        quoteRequestsEnabled: false, minimumOrder: "0", banner: "",
      },
    },
  })).toBe(true);
  expect(isEmptyProductionBaseline({ ...baseline, legacyNote: "", legacyFlags: [] })).toBe(true);
  expect(isEmptyProductionBaseline({
    stagingProject: productionProject, staff: [], orders: [], uploads: [], audit: [], priceHistory: [],
  })).toBe(true);
});

it("denies the baseline whenever real data exists", () => {
  const baseline = emptyBaseline();
  expect(isEmptyProductionBaseline({ ...baseline, staff: [{ id: "fictional-staff" }] })).toBe(false);
  expect(isEmptyProductionBaseline({ ...baseline, quotations: [{ number: "Q-FICTIONAL" }] })).toBe(false);
  expect(isEmptyProductionBaseline({ ...baseline, uploads: [{ id: "fictional-upload" }] })).toBe(false);
  expect(isEmptyProductionBaseline({ ...baseline, ownerReady: true })).toBe(false);
  expect(isEmptyProductionBaseline({ ...baseline, ownerBootstrap: { phase: "reserved" } })).toBe(false);
  expect(isEmptyProductionBaseline({ ...baseline, homeDraft: { sections: [] } })).toBe(false);
  expect(isEmptyProductionBaseline({
    ...baseline, config: { ...baseline.config, products: [{ id: "fictional-product" }] },
  })).toBe(false);
  expect(isEmptyProductionBaseline({
    ...baseline,
    config: { ...baseline.config, shipping: [{ id: "cairo", name: "القاهرة", fee: "60", enabled: true }] },
  })).toBe(false);
  expect(isEmptyProductionBaseline({
    ...baseline, config: { ...baseline.config, settings: { shopName: "مطبعتي" } },
  })).toBe(false);
  expect(isEmptyProductionBaseline({
    ...baseline, config: { ...baseline.config, settings: { whatsapp: "201515775759" } },
  })).toBe(false);
  expect(isEmptyProductionBaseline(null)).toBe(false);
  expect(isEmptyProductionBaseline("fictional")).toBe(false);
  expect(isEmptyProductionBaseline({ ...baseline, config: "fictional" })).toBe(false);
});

it("normalizes the six-key baseline config into the safe clean catalog", () => {
  const config = normalizeStoredConfig(emptyBaseline().config);
  expect(configSchema.safeParse(config).success).toBe(true);
  expect(config.products).toHaveLength(34);
  expect(config.products.every(product => !product.active && product.inquiries)).toBe(true);
  expect(config.papers).toHaveLength(130);
  expect(config.finishing).toHaveLength(18);
  expect(config.shipping).toEqual([expect.objectContaining({ enabled: false })]);
  expect(config.discounts).toEqual([]);
  expect(config.settings.whatsapp).toBe("201515775759");
  expect(config.settings.quoteRequestsEnabled).toBe(false);
  expect(config.settings.pricesVerified).toBe(false);
});

it("fills missing sections without discarding real stored data", () => {
  const clean = cleanProductionState().config;
  const realProduct = { ...structuredClone(clean.products[0]), id: "fictional-real", slug: "fictional-real", name: "منتج حقيقي تجريبي" };
  const config = normalizeStoredConfig({
    categories: clean.categories,
    products: [realProduct],
    // papers, sizes, machines, finishing, shipping, discounts, settings missing
  });
  expect(configSchema.safeParse(config).success).toBe(true);
  // The owner's product is preserved first; the one-time default catalog
  // seeding then adds the nine competitor quote products after it.
  expect(config.products[0].id).toBe("fictional-real");
  expect(config.products).toHaveLength(10);
  expect(config.products.slice(1).every(product => !product.active && product.packs.length === 0 && product.combinationPrices.every(entry => entry.price === ""))).toBe(true);
  expect(config.shipping.length).toBeGreaterThan(0);
  expect(config.settings.whatsapp).toBe("201515775759");
});

it("merges partial settings over defaults and keeps real values", () => {
  const config = normalizeStoredConfig({
    ...emptyBaseline().config,
    settings: { shopName: "مطبعة تجريبية", pricesVerified: true, whatsapp: "" },
  });
  expect(config.settings.shopName).toBe("مطبعة تجريبية");
  expect(config.settings.pricesVerified).toBe(true);
  // Empty stored WhatsApp means unset: the shop number comes back.
  expect(config.settings.whatsapp).toBe("201515775759");
  expect(config.settings.quoteRequestsEnabled).toBe(false);
});

it("never throws on malformed stored config shapes", () => {
  for (const shape of [
    undefined, null, "fictional", 42, [], {},
    { products: "fictional" },
    { products: [{ id: "broken" }], settings: "fictional" },
    { categories: [{ id: "x" }], products: [null, 7], shipping: [{}], discounts: [{}] },
    { settings: { shopName: 5, whatsapp: "not-a-number", roundingStep: 3 } },
  ]) {
    const config = normalizeStoredConfig(shape);
    expect(configSchema.safeParse(config).success).toBe(true);
    expect(config.products.length).toBeGreaterThan(0);
    expect(config.settings.whatsapp).toBe("201515775759");
  }
});

it("repairs broken product references by deactivating, never deleting", () => {
  const clean = cleanProductionState().config;
  const broken = {
    ...structuredClone(clean.products[0]),
    id: "fictional-broken", slug: "fictional-broken",
    categoryId: "missing-category", active: true, inquiries: false, listed: false,
    sizeIds: ["missing-size"], paperIds: ["missing-paper"],
    finishingIds: ["missing-finishing"], machineId: "missing-machine",
  };
  const config = normalizeStoredConfig({
    categories: clean.categories, products: [broken],
    papers: [], sizes: [], machines: [], finishing: [],
  });
  expect(configSchema.safeParse(config).success).toBe(true);
  const product = config.products.find(item => item.id === "fictional-broken");
  expect(product).toBeDefined();
  expect(product!.active).toBe(false);
  expect(product!.inquiries).toBe(true);
  expect(config.categories.some(item => item.id === "missing-category")).toBe(true);
});
