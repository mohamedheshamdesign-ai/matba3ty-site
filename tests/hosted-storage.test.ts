import { afterEach, expect, it, vi } from "vitest";
import { demoConfig } from "../src/lib/seed";

afterEach(() => {
  vi.doUnmock("@supabase/supabase-js");
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function hosted(value: unknown) {
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "true");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "false");
  vi.stubEnv("SITE_URL", "https://www.matba3ty.store");
  vi.stubEnv("PRELAUNCH_PROJECT_REF", "lzsholmnnqjuloakzzjb");
  vi.stubEnv("PRELAUNCH_SERVICE_ROLE_KEY", "fictional-service-key-for-local-tests-only");
  const single = vi.fn(async () => ({ data: { value, revision: 7 }, error: null }));
  const query = { select: () => query, eq: () => query, single };
  const rpc = vi.fn(async () => ({ data: true, error: null }));
  vi.doMock("@supabase/supabase-js", () => ({ createClient: () => ({ from: () => query, rpc }) }));
  vi.resetModules();
  return { storage: await import("../src/lib/storage"), rpc };
}

function state() {
  return { config: structuredClone(demoConfig), stagingProject: "lzsholmnnqjuloakzzjb",
    staff: [], orders: [], uploads: [], audit: [], priceHistory: [] };
}

it("preserves the hosted owner's chosen catalog without adding sample listings", async () => {
  const value = state();
  value.config.products = value.config.products.slice(0, 1);
  const { storage } = await hosted(value);
  expect((await storage.readState()).config.products).toEqual(value.config.products);
  expect(value.config.products).toHaveLength(1);
});

it("an empty hosted catalog requires initialization and never silently restores sample products", async () => {
  const value = state();
  value.config.products = [];
  const { storage, rpc } = await hosted(value);
  await expect(storage.readState()).rejects.toThrow();
  await expect(storage.mutate(() => undefined)).rejects.toThrow();
  expect(value.config.products).toEqual([]);
  expect(rpc).not.toHaveBeenCalled();
});

it("serves the exact empty production placeholder from the source catalog without writing it", async () => {
  const value = {
    stagingProject: "lzsholmnnqjuloakzzjb",
    config: { categories: [], finishing: [], machines: [], papers: [], products: [], sizes: [] },
    staff: [], orders: [], uploads: [], audit: [], priceHistory: [],
  };
  const { storage, rpc } = await hosted(value);
  const state = await storage.readState();
  expect(state.config.products).toHaveLength(25);
  expect(state.config.products.filter(product => product.active)).toHaveLength(0);
  expect(state.config.products.filter(product => !product.active && product.inquiries)).toHaveLength(25);
  expect(state.config.papers).toHaveLength(130);
  expect(state.config.finishing).toHaveLength(18);
  expect(state.config.shipping.filter(option => option.enabled)).toEqual([]);
  expect(state.config.settings.pricesVerified).toBe(false);
  expect(state.staff).toEqual([]);
  expect(state.orders).toEqual([]);
  expect(rpc).not.toHaveBeenCalled();
  const { publicCatalogForState } = await import("../src/lib/pricing");
  expect(publicCatalogForState(state)).toMatchObject({ requestsOpen: false, checkoutOpen: false });
  expect(() => storage.requireCustomerRequests(state)).toThrow("Customer requests are unavailable");
  expect(rpc).not.toHaveBeenCalled();
});

it("corrupt configuration fails consistently instead of showing a replacement shop", async () => {
  const value = state();
  const corrupt = { ...value, config: { ...value.config, settings: undefined } };
  const { storage, rpc } = await hosted(corrupt);
  await expect(storage.readState()).rejects.toThrow();
  await expect(storage.mutate(() => { throw new Error("Must not execute"); })).rejects.not.toThrow("Must not execute");
  expect(rpc).not.toHaveBeenCalled();
});
