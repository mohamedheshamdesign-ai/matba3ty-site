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
  const read = await storage.readState();
  // The owner's chosen product is preserved exactly (plus its seeded choice
  // assignments); the one-time default catalog adds only the nine
  // competitor quote products, never priced sample listings.
  expect(read.config.products[0]).toMatchObject({
    id: "business-cards",
    name: "كروت شخصية",
    active: true,
  });
  expect(read.config.products).toHaveLength(111);
  expect(read.config.products.slice(1).every(product =>
    !product.active && product.packs.length === 0 &&
    product.combinationPrices.every(entry => entry.seeded))).toBe(true);
});

it("an empty hosted catalog is filled with the safe inquiry catalog, never priced samples", async () => {
  const value = state();
  value.config.products = [];
  const { storage, rpc } = await hosted(value);
  const read = await storage.readState();
  // Missing products come from the clean production defaults: inactive,
  // inquiry-only, unpriced. Stored settings and sections are preserved,
  // intake stays closed without an owner, and reading writes nothing.
  expect(read.config.products.length).toBeGreaterThan(0);
  expect(read.config.products.every(product => !product.active && product.inquiries)).toBe(true);
  expect(read.config.settings.shopName).toBe(value.config.settings.shopName);
  expect(() => storage.requireCustomerRequests(read)).toThrow("Customer requests are unavailable");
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
  expect(state.config.products).toHaveLength(147);
  expect(state.config.products.filter(product => product.active)).toHaveLength(0);
  expect(state.config.products.filter(product => !product.active && product.inquiries)).toHaveLength(147);
  expect(state.config.papers).toHaveLength(137);
  expect(state.config.finishing).toHaveLength(53);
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

it("a missing settings section is filled from safe defaults, preserving the stored catalog", async () => {
  const value = state();
  const corrupt = { ...value, config: { ...value.config, settings: undefined } };
  const { storage, rpc } = await hosted(corrupt);
  const read = await storage.readState();
  // Stored products are preserved in place; default seeding appends the
  // competitor quote products after them.
  expect(read.config.products.slice(0, value.config.products.length)
    .map(product => product.id)).toEqual(value.config.products.map(product => product.id));
  expect(read.config.products).toHaveLength(value.config.products.length + 110);
  expect(read.config.settings.whatsapp).toBe("201515775759");
  expect(read.config.settings.quoteRequestsEnabled).toBe(false);
  expect(read.config.settings.pricesVerified).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});

it("serves a baseline carrying extra empty keys from the source catalog without writing", async () => {
  const value = {
    stagingProject: "lzsholmnnqjuloakzzjb",
    config: {
      categories: [], finishing: [], machines: [], papers: [], products: [], sizes: [],
      shipping: [], discounts: [], settings: {},
    },
    staff: [], orders: [], uploads: [], audit: [], priceHistory: [],
    quotations: [], media: [], ownerReady: false,
  };
  const { storage, rpc } = await hosted(value);
  const read = await storage.readState();
  expect(read.config.products).toHaveLength(147);
  expect(read.config.products.every(product => !product.active && product.inquiries)).toBe(true);
  expect(read.config.settings.whatsapp).toBe("201515775759");
  expect(read.orders).toEqual([]);
  expect(() => storage.requireCustomerRequests(read)).toThrow("Customer requests are unavailable");
  expect(rpc).not.toHaveBeenCalled();
});

it("builds a stored page from the last save, even when another instance made it", async () => {
  const value = state();
  await hosted(value);
  let row = { value: structuredClone(value), revision: 7 };
  const reads: string[] = [];
  let columns = "";
  const query = {
    select: (asked: string) => { columns = asked; return query; }, eq: () => query,
    single: async () => {
      reads.push(columns);
      return { data: columns === "revision" ? { revision: row.revision } : structuredClone(row), error: null };
    },
  };
  vi.doMock("@supabase/supabase-js", () => ({ createClient: () => ({ from: () => query }) }));
  vi.resetModules();
  const { readState, readFreshState } = await import("../src/lib/storage");
  const name = value.config.settings.shopName;
  expect((await readState()).config.settings.shopName).toBe(name);

  // Nothing saved since: the copy is confirmed without reading the shop again.
  await readFreshState();
  expect(reads).toEqual(["value,revision", "revision"]);

  // Another server instance saves. This one still holds its own copy.
  row = { value: structuredClone(row.value), revision: 8 };
  row.value.config.settings.shopName = "اسم جديد تجريبي";
  expect((await readState()).config.settings.shopName).toBe(name);
  expect((await readFreshState()).config.settings.shopName).toBe("اسم جديد تجريبي");
  expect((await readState()).config.settings.shopName).toBe("اسم جديد تجريبي");
});

it("reads everything when the revision cannot be confirmed", async () => {
  const value = state();
  await hosted(value);
  const reads: string[] = [];
  let columns = "";
  const query = {
    select: (asked: string) => { columns = asked; return query; }, eq: () => query,
    single: async () => {
      reads.push(columns);
      if (columns === "revision") throw new Error("network");
      return { data: { value: structuredClone(value), revision: 7 }, error: null };
    },
  };
  vi.doMock("@supabase/supabase-js", () => ({ createClient: () => ({ from: () => query }) }));
  vi.resetModules();
  const { readState, readFreshState } = await import("../src/lib/storage");
  await readState();
  await readFreshState();
  expect(reads).toEqual(["value,revision", "revision", "value,revision"]);
});

it("shares one load between many pages, without handing out an older one", async () => {
  const value = state();
  await hosted(value);
  let row = { value: structuredClone(value), revision: 7 };
  let reads = 0;
  const query = {
    select: () => query, eq: () => query,
    single: async () => {
      reads += 1;
      const seen = structuredClone(row);
      await new Promise((done) => setTimeout(done, 5));
      return { data: seen, error: null };
    },
  };
  vi.doMock("@supabase/supabase-js", () => ({ createClient: () => ({ from: () => query }) }));
  vi.resetModules();
  const { readFreshState } = await import("../src/lib/storage");
  const first = readFreshState();
  await new Promise((done) => setTimeout(done, 1));
  row = { value: structuredClone(value), revision: 8 };
  row.value.config.settings.shopName = "اسم جديد تجريبي";
  const others = await Promise.all(Array.from({ length: 20 }, () => readFreshState()));
  await first;
  expect(new Set(others.map((item) => item.config.settings.shopName))).toEqual(new Set(["اسم جديد تجريبي"]));
  expect(reads).toBeLessThanOrEqual(4);
  others[0].config.settings.shopName = "x";
  expect(others[1].config.settings.shopName).toBe("اسم جديد تجريبي");
});
