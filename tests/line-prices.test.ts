import { beforeEach, describe, expect, it } from "vitest";
import { cleanProductionState } from "../src/lib/production-initialization";
import { publicCatalog, publicQuote } from "../src/lib/pricing";
import { combinationPriceFor } from "../src/lib/combination-price";
import { calculateAutoPrice } from "../src/lib/auto-pricing";
import { defaultSelections, firstLine, normalizeSelections, resolvedChoices } from "../src/components/options";
import { priceLines } from "../src/lib/line-prices";
import { trimLeads, verifiedLeadLines, type WhatsAppLead } from "../src/lib/whatsapp-leads";
import { addMoney, multiplyMoney, priceOf } from "../src/lib/money";
import { readCartState, updateCart } from "../src/components/v2/cart";
import { buildWhatsAppCartMessage } from "../src/lib/whatsapp-order";
import type { ShopConfig } from "../src/lib/schema";

const shop = () => structuredClone(cleanProductionState().config) as ShopConfig;
const cardsOf = (config: ShopConfig) => config.products.find((item) => item.slug === "business-cards")!;
const publicCards = (config: ShopConfig) => {
  const catalog = publicCatalog(config, true);
  return [...catalog.products, ...catalog.inquiries].find((item) => item.slug === "business-cards")!;
};

/** Page price and server price for every combination the customer can pick. */
function compareAll(config: ShopConfig) {
  const product = publicCards(config);
  const groups = resolvedChoices(product);
  let rows = [defaultSelections(groups).slice(0, 0)];
  for (const group of groups)
    rows = rows.flatMap((row) => group.values.map((value) => [...row, { groupId: group.groupId, valueId: value.id }]));
  const base = firstLine(product);
  return rows.map((selectedChoices) => {
    const page = combinationPriceFor(product, normalizeSelections(groups, selectedChoices));
    const server = publicQuote(config, { ...base, selectedChoices }).price;
    return { selectedChoices, page, server: server === null ? null : Number(server) };
  });
}

function automatic(change?: (config: ShopConfig) => void) {
  const config = shop();
  const cards = cardsOf(config);
  cards.pricingMode = "auto";
  Object.assign(cards.autoPricing, { paperSheetPrice: "12", clickCost: "1.1", finishingPerSheet: "0" });
  change?.(config);
  return config;
}

describe("the page price and the server price are one price", () => {
  it("fixed table: every business-card combination matches", () => {
    const rows = compareAll(shop());
    expect(rows.length).toBeGreaterThan(20);
    expect(rows.filter((row) => row.page !== row.server)).toEqual([]);
    expect(rows.some((row) => row.server !== null)).toBe(true);
  });

  it("automatic pricing: every combination matches", () => {
    const rows = compareAll(automatic());
    expect(rows.filter((row) => row.page !== row.server)).toEqual([]);
    expect(rows.some((row) => row.server !== null)).toBe(true);
  });

  it("a choice mapped to unpriced finishing or paper is a quote, never free", () => {
    const config = automatic((draft) => {
      draft.finishing[0].price = "0";
      draft.papers[0].pricePerUnit = "0";
      const protection = draft.choiceGroups.find((group) => group.id === "protection")!;
      protection.values.find((value) => value.id === "matte-lamination")!.finishingIds = [draft.finishing[0].id];
      const paper = draft.choiceGroups.find((group) => group.id === "card-paper")!;
      Object.assign(paper.values.find((value) => value.id === "card-paper-350")!, { paperId: draft.papers[0].id, priceDelta: "" });
      const assignment = cardsOf(draft).customerChoices.find((item) => item.groupId === "protection")!;
      assignment.valueOverrides!.find((item) => item.valueId === "matte-lamination")!.priceDelta = "";
    });
    const rows = compareAll(config);
    expect(rows.filter((row) => row.page !== row.server)).toEqual([]);
    const unpriced = rows.filter((row) => row.selectedChoices.some((pick) =>
      pick.valueId === "matte-lamination" || pick.valueId === "card-paper-350"));
    expect(unpriced.length).toBeGreaterThan(0);
    expect(unpriced.every((row) => row.server === null)).toBe(true);
  });

  it("tables above 256 combinations do not add a default choice twice", () => {
    const config = automatic((draft) => {
      for (const id of ["corner", "envelope", "wrap"]) {
        draft.choiceGroups.push({
          id, name: `Fake ${id}`, description: "", active: true, defaultValueId: `${id}-yes`,
          values: ["yes", "no", "other"].map((value, index) => ({
            id: `${id}-${value}`, label: `${id} ${value}`, hint: "", priceDelta: String(10 * index + 10), paperId: "", finishingIds: [],
          })),
        });
        cardsOf(draft).customerChoices.push({ groupId: id, valueOverrides: [] });
      }
    });
    const rows = compareAll(config);
    expect(rows.length).toBeGreaterThan(256);
    expect(rows.filter((row) => row.page !== row.server)).toEqual([]);
  });

  it("a number of pieces the table never priced is a quote", () => {
    const config = shop();
    const cards = cardsOf(config);
    cards.customerChoices = cards.customerChoices.filter((item) => item.groupId !== "quantity");
    cards.priceMatrixGroupIds = ["sides"];
    cards.combinationPrices = [{ selections: [{ groupId: "sides", valueId: "one-side" }], price: "200", cost: "", seeded: false }];
    cards.quantities = [100];
    const line = { ...firstLine(publicCards(config)), quantity: 100 };
    expect(publicQuote(config, line).price).toBe("200");
    expect(publicQuote(config, { ...line, quantity: 5000 }).price).toBeNull();
  });
});

describe("decimal arithmetic", () => {
  it("waste percentages never add a sheet because of a float error", () => {
    // 7% of 100 sheets is 7 exactly; 100 * 7 / 100 and 0.07 * 100 disagree
    // in floats, and 1.1% x 1000 sheets has the same trap.
    const auto = {
      ...cardsOf(automatic()).autoPricing,
      itemW: 300, itemH: 430, bleed: 0, gap: 0, sheetW: 320, sheetH: 450, gripper: 10,
      sharedSheet: false, setupSheets: 0, finishingWastePct: 0,
    };
    for (let sheets = 100; sheets <= 1000; sheets += 100)
      for (const runWastePct of [1.1, 2.3, 4.1, 5.7, 7, 8.2]) {
        const exact = Math.ceil(Math.round(sheets * Math.round(runWastePct * 10)) / 1000);
        const result = calculateAutoPrice({ ...auto, runWastePct }, { quantity: sheets, sides: 1 });
        expect(result.ups).toBe(1);
        expect(result.wasteSheets, `${sheets} x ${runWastePct}%`).toBe(exact);
      }
  });

  it("adds and multiplies pounds exactly and never prices a blank", () => {
    expect(addMoney("100.1", "200.2")).toBe(300.3);
    expect(addMoney(0.1, 0.2)).toBe(0.3);
    expect(addMoney("100", null)).toBeNull();
    expect(multiplyMoney("19.99", 3)).toBe(59.97);
    expect(priceOf("")).toBeNull();
    expect(priceOf("0")).toBeNull();
    const message = buildWhatsAppCartMessage({ lines: [
      { productName: "أ", quantity: 1, price: 100.1 }, { productName: "ب", quantity: 1, price: 200.2 },
    ] });
    expect(message).toContain("300.3 جنيه");
  });
});

describe("cart lines are priced from current dashboard data", () => {
  const cardsLine = (config: ShopConfig) => firstLine(publicCards(config));

  it("a dashboard price change reaches a cart saved at the old price", () => {
    const config = shop();
    const line = { ...cardsLine(config), price: "1", name: "Tampered" };
    const [before] = priceLines(config, [{ key: "a", packs: 1, line }]);
    expect(before).toMatchObject({ status: "priced", slug: "business-cards", quantity: 100 });
    const cheapest = cardsOf(config).combinationPrices.find((entry) => entry.price === before.price)!;
    cheapest.price = String(Number(before.price) + 50);
    const [after] = priceLines(config, [{ key: "a", packs: 1, line }]);
    expect(Number(after.price)).toBe(Number(before.price) + 50);
    expect(after.name).not.toBe("Tampered");
  });

  it("one broken line never affects the others, and says what is wrong", () => {
    const config = shop();
    const line = cardsLine(config);
    const removed = { ...line, productId: "gone" };
    const outdated = { ...line, selectedChoices: line.selectedChoices!.slice(1) };
    expect(priceLines(config, [
      { key: "ok", packs: 1, line }, { key: "bad", packs: 1, line: { nonsense: true } },
      { key: "gone", packs: 1, line: removed }, { key: "old", packs: 1, line: outdated },
      { key: "twice", packs: 2, line },
    ]).map(({ key, status }) => [key, status])).toEqual([
      ["ok", "priced"], ["bad", "changed"], ["gone", "unavailable"], ["old", "changed"], ["twice", "priced"],
    ]);
  });

  it("never returns costs", () => {
    const config = shop();
    expect(JSON.stringify(priceLines(config, [{ key: "a", packs: 1, line: cardsLine(config) }])))
      .not.toMatch(/cost|profit/);
  });

  it("the dashboard record uses the shop's price, not the browser's", () => {
    const config = shop();
    const line = cardsLine(config);
    const [quote] = priceLines(config, [{ key: "a", packs: 1, line }]);
    const input = { productName: "Tampered", choices: "Tampered", quantity: 9, lines: [{ key: "a", packs: 1, line }] };
    expect(verifiedLeadLines(config, input)).toMatchObject({
      shownPrice: quote.price, quantity: 100, choices: quote.options, productName: quote.name,
    });
    const gone = { ...input, lines: [{ key: "a", packs: 1, line: { ...line, productId: "gone" } }] };
    expect(verifiedLeadLines(config, gone)).toEqual({ shownPrice: undefined, preliminaryPrice: undefined });
    expect(verifiedLeadLines(config, { productName: "x", choices: "", lines: undefined })).toEqual({});
  });

  it("finished leads leave the list before open ones", () => {
    const lead = (id: string, status: WhatsAppLead["status"]) =>
      ({ id, status, origin: "product", createdAt: "2026-12-28T00:00:00.000Z" }) as WhatsAppLead;
    const leads = [lead("open", "new"), lead("done", "done"), lead("new", "new")];
    expect(trimLeads(leads, 2).map((item) => item.id)).toEqual(["open", "new"]);
    expect(trimLeads(leads, 1).map((item) => item.id)).toEqual(["new"]);
    expect(trimLeads(leads, 5)).toHaveLength(3);
  });
});

describe("a damaged saved line never empties the cart", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    Object.assign(globalThis, {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value),
      },
      window: { dispatchEvent: () => true },
    });
  });
  const item = (key: string) => ({
    key, name: "Fake cards", options: "Fake", fileName: "", price: "200", productId: "business-cards",
    sizeId: "pack", paperId: "pack", sides: 1, quantity: 100, finishingIds: [],
  });

  it("keeps readable lines, reports the rest and sets the original aside", async () => {
    const original = JSON.stringify([item("a"), { ...item("b"), quantity: -1 }, item("a"), item("c")]);
    store.set("mt_cart", original);
    expect(readCartState()).toMatchObject({ damaged: 2, items: [{ key: "a" }, { key: "c" }] });
    const next = await updateCart((current) => current.filter((entry) => entry.key !== "a"));
    expect(next.map((entry) => entry.key)).toEqual(["c"]);
    expect(store.get("mt_cart_recovery")).toBe(original);
  });

  it("text that is not a cart still lets the customer add products", async () => {
    store.set("mt_cart", "{broken");
    expect(readCartState()).toEqual({ items: [], damaged: 1 });
    await updateCart((current) => [...current, item("new") as never]);
    expect(readCartState().items).toHaveLength(1);
    expect(store.get("mt_cart_recovery")).toBe("{broken");
  });
});
