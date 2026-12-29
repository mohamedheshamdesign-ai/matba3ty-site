import { beforeEach, describe, expect, it, vi } from "vitest";
import type { State } from "../src/lib/storage";

const shop = vi.hoisted(() => ({ state: undefined as unknown }));
vi.mock("../src/lib/storage", async (original) => ({
  ...(await original<typeof import("../src/lib/storage")>()),
  mutate: async (operation: (state: State) => unknown) => operation(shop.state as State),
}));
const { configVersion, updateSection } = await import("../src/lib/admin");
const { productData } = await import("../src/lib/discoverability");
const { priceOneLine } = await import("../src/lib/line-prices");
const { publicCatalog } = await import("../src/lib/pricing");
const { demoConfig } = await import("../src/lib/seed");
const { normalizeStoredConfig } = await import("../src/lib/production-initialization");

// Fictional shop: a price someone approved, and what may then be published.
const owner = { id: "11111111-1111-4111-8111-111111111111", name: "Owner", username: "owner", role: "owner", active: true };
type Product = State["config"]["products"][number];
const id = "stickers-test";
const state = () => shop.state as State;
const product = () => state().config.products.find((item) => item.id === id)!;
const save = (change: (item: Product) => Product) => updateSection(owner as never, "products",
  (list: Product[]) => list.map((item) => item.id === id ? change(structuredClone(item)) : item), configVersion(state().config));
const published = () => {
  const shown = publicCatalog(state().config, true);
  return productData([...shown.products, ...shown.inquiries].find((item) => item.id === id) as never, "x").__html;
};
const cart = (quantity: number) => priceOneLine(state().config, {
  productId: id, sizeId: "card", paperId: "coated-350", sides: 1, quantity, finishingIds: [],
  selectedChoices: [{ groupId: "quantity", valueId: `qty-${quantity}` }],
} as never);

beforeEach(() => {
  const config = normalizeStoredConfig(structuredClone(demoConfig));
  const base = config.products.find((item) => item.customerChoices.some((choice) => choice.groupId === "quantity"))!;
  config.settings.pricesVerified = false;
  config.products = [{
    ...structuredClone(base), id, slug: "test-stickers", name: "منتج تجريبي", active: true, inquiries: true, saleMode: "detailed", pricingMode: "fixed",
    listed: false, packs: [], seededPrice: true, priceMatrixGroupIds: ["quantity"], startingPrice: "",
    customerChoices: base.customerChoices.filter((choice) => choice.groupId === "quantity"),
    combinationPrices: [100, 200].map((count) => ({ selections: [{ groupId: "quantity", valueId: `qty-${count}` }], price: String(count * 2), cost: "", seeded: true })),
  }];
  shop.state = { config, staff: [owner], orders: [], uploads: [], audit: [], priceHistory: [] };
});

describe("one approved price", () => {
  it("is published only after someone approves it, and only for its quantity", async () => {
    expect(published()).not.toContain('"offers"');
    expect(cart(100)).toMatchObject({ price: "200", preliminary: true });

    await save((item) => ({ ...item, seededPrice: false }));
    expect(product().approvedPrice).toBe("200");
    expect(published()).toContain('"price":200');
    expect(published()).toContain('"minValue":100');
    expect(cart(100).preliminary).toBe(false);
    expect(cart(200).preliminary).toBe(true);
  });

  it("leaves again with «تراجع», and the price itself stays", async () => {
    await save((item) => ({ ...item, seededPrice: false }));
    await save((item) => ({ ...item, seededPrice: true }));
    expect(product().approvedPrice).toBeUndefined();
    expect(published()).not.toContain('"offers"');
    expect(cart(100)).toMatchObject({ price: "200", preliminary: true });
  });

  it("follows a price edit, and never a figure sent by the browser", async () => {
    await save((item) => ({ ...item, combinationPrices: item.combinationPrices.map((entry, index) => index ? entry : { ...entry, price: "230" }) }));
    expect(product()).toMatchObject({ seededPrice: false, approvedPrice: "230" });
    await save((item) => ({ ...item, name: "اسم تاني", approvedPrice: "1" }));
    expect(product().approvedPrice).toBe("230");
  });

  it("does not trust a mark left before approvals were visible", async () => {
    product().seededPrice = false;
    expect(published()).not.toContain('"offers"');
    await save((item) => ({ ...item, name: "اسم تاني" }));
    expect(product().approvedPrice).toBeUndefined();
    // Approving it again on purpose writes the figure down.
    await save((item) => ({ ...item, approvedPrice: "" }));
    expect(product().approvedPrice).toBe("200");
  });
});

it("refuses a price too large to store instead of losing the product", async () => {
  await expect(save((item) => ({ ...item, combinationPrices: item.combinationPrices.map((entry) => ({ ...entry, price: "99999999.9999" })) }))).resolves.toBeTruthy();
  expect(normalizeStoredConfig(structuredClone(state().config)).products).toHaveLength(1);
  const { autoCombinationPrices } = await import("../src/lib/auto-pricing");
  const automatic = (item: Product, setupCost: string): Product => ({
    ...item, pricingMode: "auto",
    autoPricing: { ...structuredClone(demoConfig.products.find((entry) => entry.autoPricing)!.autoPricing!), setupCost } as never,
  });
  const small = automatic(product(), "10");
  expect(autoCombinationPrices(state().config, small).entries.length).toBeGreaterThan(0);
  await expect(save((item) => automatic(item, "80000000"))).rejects.toThrow("أكبر من المسموح");
});
