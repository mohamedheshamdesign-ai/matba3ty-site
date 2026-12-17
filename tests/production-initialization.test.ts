import { expect, it } from "vitest";
import {
  cleanProductionState, isEmptyProductionBaseline, productionSetupEndpoint,
  productionOrigin, productionProject,
} from "../src/lib/production-initialization";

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
  expect(state.config.products).toHaveLength(25);
  expect(state.config.categories).toEqual([expect.objectContaining({ id: "original-catalog" })]);
  expect(state.config.products.every(product => product.categoryId === "original-catalog" && product.otherCategories.length === 0)).toBe(true);
  expect(state.config.products.every(product => product.description.includes("التوافر والمواصفات غير مؤكدة"))).toBe(true);
  expect(state.config.discounts).toEqual([]);
  expect(state.config.products.filter(product => product.active)).toHaveLength(0);
  expect(state.config.products.filter(product => !product.active && product.inquiries)).toHaveLength(25);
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

it("recognizes only the exact empty production placeholder for initialization", () => {
  const baseline = {
    stagingProject: productionProject,
    config: { categories: [], finishing: [], machines: [], papers: [], products: [], sizes: [] },
    staff: [], orders: [], uploads: [], audit: [], priceHistory: [],
  };
  expect(isEmptyProductionBaseline(baseline)).toBe(true);
  expect(isEmptyProductionBaseline({ ...baseline, retained: "fictional" })).toBe(false);
  expect(isEmptyProductionBaseline({ ...baseline, stagingProject: "hqaifsdftuchvtqsjyzf" })).toBe(false);
  expect(isEmptyProductionBaseline({ ...baseline, orders: [{ id: "fictional-order" }] })).toBe(false);
  expect(isEmptyProductionBaseline({ ...baseline, config: { ...baseline.config, settings: {} } })).toBe(false);
});
