import { beforeEach, describe, expect, it, vi } from "vitest";
import type { State } from "../src/lib/storage";

// The live flyers: their price is worked out (pricingMode "auto"), so the
// customer reads one number while another, approved one is stored. Everything
// that says «معتمد» must answer for the number the customer reads.
const shop = vi.hoisted(() => ({ state: undefined as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("../src/lib/storage", async (original) => ({
  ...(await original<typeof import("../src/lib/storage")>()),
  mutate: async (operation: (state: State) => unknown) => operation(shop.state as State),
  readState: async () => shop.state as State,
}));
const { GET } = await import("../src/app/llms.txt/route");
const { configVersion, updateSection } = await import("../src/lib/admin");
const { anchorBases } = await import("../src/lib/approved-prices");
const { homeFaqSchema, visibleHomeFaq } = await import("../src/lib/home-faq");
const { homeSlice } = await import("../src/lib/listing");
const { priceApprovalSummary, shownPriceApproved, shownStart } = await import("../src/lib/price-approval");
const { publicCatalog } = await import("../src/lib/pricing");
const { cleanProductionState } = await import("../src/lib/production-initialization");

const owner = { id: "11111111-1111-4111-8111-111111111111", name: "Owner", username: "owner", role: "owner", active: true };
const state = () => shop.state as State;
const product = (id: string) => state().config.products.find((item) => item.id === id)!;
const catalog = () => publicCatalog(state().config, true);
const anchors = () => homeSlice(catalog(), undefined).anchors;
const answer = () => visibleHomeFaq(undefined, anchors()).find((item) => item.question === "السعر اللي شايفه نهائي؟")!.answer;
const llms = async () => (await GET()).text();
const row = (id: string) => priceApprovalSummary(state().config).priced.find((item) => item.product.id === id)!;
const figure = (id: string) => shownStart(state().config, product(id))!.price;
/** What «اعتمد» sends for one product. */
const approve = (id: string) => updateSection(owner as never, "products", (list: State["config"]["products"]) =>
  list.map((item) => item.id === id ? { ...item, seededPrice: false, approvedPrice: "" } : item), configVersion(state().config));
/** Sentences that call a price approved. */
const claims = (text: string) => text.split(/[.\n]/).filter((part) => part.includes("معتمد"));

beforeEach(() => {
  const { config } = cleanProductionState();
  config.settings.pricesVerified = false;
  shop.state = { config, staff: [owner], orders: [], uploads: [], audit: [], priceHistory: [] };
  for (const id of ["business-cards", "flyers"]) Object.assign(product(id), { inquiries: true, seededPrice: true, approvedPrice: undefined });
  const flyers = product("flyers");
  flyers.pricingMode = "auto";
  Object.assign(flyers.autoPricing, { itemW: 148, itemH: 210, paperSheetPrice: "12", clickCost: "1.1", finishingPerSheet: "0" });
});

describe("a worked-out flyer price nobody approved", () => {
  it("is not called approved in the home questions or their schema", () => {
    const text = answer(), price = figure("flyers");
    expect(text).toContain(`${price} جنيه للمية`);
    expect(claims(text)).toHaveLength(1);
    expect(claims(text)[0]).toContain("الكروت");
    expect(claims(text)[0]).not.toContain("الفلاير");
    expect(JSON.stringify(homeFaqSchema(undefined, anchors()))).toContain(text);
  });

  it("is not called approved in llms.txt", async () => {
    const text = await llms();
    expect(text).toContain(`${figure("flyers")} جنيه لعدد 100 فلاير`);
    expect(claims(text).length).toBeGreaterThan(0);
    for (const claim of claims(text)) {
      expect(claim).toContain("الكروت");
      expect(claim).not.toContain("الفلاير");
    }
  });

  it("waits in the price centre, with the figure the customer sees", () => {
    expect(row("flyers")).toMatchObject({ approved: false, price: figure("flyers") });
    expect(row("business-cards").approved).toBe(true);
  });

  it("becomes approved everywhere with «اعتمد», and no price moves", async () => {
    const before = figure("flyers"), prices = JSON.stringify([product("flyers").combinationPrices.map((entry) => entry.price), product("flyers").autoPricing, product("flyers").startingPrice]);
    const waiting = priceApprovalSummary(state().config).states.base.preliminary;
    await approve("flyers");
    expect(figure("flyers")).toBe(before);
    expect(JSON.stringify([product("flyers").combinationPrices.map((entry) => entry.price), product("flyers").autoPricing, product("flyers").startingPrice])).toBe(prices);
    expect(row("flyers").approved).toBe(true);
    expect(priceApprovalSummary(state().config).states.base.preliminary).toBe(waiting - 1);
    expect(claims(answer())[0]).toMatch(/الكروت.*الفلاير/);
    expect((await llms())).toMatch(/الفلاير \d+ جنيه للمية معتمد/);
  });

  it("waits again when the worked-out figure moves after the approval", async () => {
    await approve("flyers");
    product("flyers").autoPricing!.setupCost = "150";
    expect(row("flyers").approved).toBe(false);
    expect(claims(answer())[0]).not.toContain("الفلاير");
  });
});

describe("one answer for the dashboard and the customer", () => {
  it("every product in the price centre says what its page says", () => {
    // A mark left from before the figure was kept is not an approval.
    for (const item of state().config.products.slice(0, 40)) item.seededPrice = false;
    const shown = new Map([...catalog().products, ...catalog().inquiries].map((item) => [item.id, item]));
    const { priced } = priceApprovalSummary(state().config);
    expect(priced.length).toBeGreaterThan(50);
    for (const { product: item, approved } of priced) {
      const page = shown.get(item.id)!;
      expect(approved, item.id).toBe(page.priceApproved || page.anchorApproved);
    }
  });

  it("final shop prices approve everything", () => {
    state().config.settings.pricesVerified = true;
    expect(shownPriceApproved(state().config, product("flyers"))).toBe(true);
    expect(claims(answer())[0]).toMatch(/الكروت.*الفلاير/);
  });
});

describe("words when less is known", () => {
  it("claims nothing without an approved price", () => {
    expect(claims(JSON.stringify(visibleHomeFaq()))).toHaveLength(0);
    const plain = { price: 200, quantity: 100, unitLabel: "" };
    expect(claims(JSON.stringify(visibleHomeFaq(undefined, { cards: plain, flyers: { ...plain, price: 310 } })))).toHaveLength(0);
    expect(anchorBases([{ slug: "flyers", startingPrice: "310", startingPriceUnit: "100 قطعة" }]).flyers?.approved).toBe(false);
  });
  it("speaks for one product when only one has a price", () => {
    const cards = { price: 200, quantity: 100, unitLabel: "", approved: true };
    const text = visibleHomeFaq(undefined, { cards, flyers: null }).find((item) => item.question === "السعر اللي شايفه نهائي؟")!.answer;
    expect(text).toContain("200 جنيه للمية");
    expect(text).not.toContain("الفلاير");
  });
});
