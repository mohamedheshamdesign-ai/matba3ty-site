import { afterEach, expect, it, vi } from "vitest";
import { applyChoiceFit20261229 } from "@/lib/choice-fit";
import { resolveCustomerChoices } from "@/lib/customer-choices";
import { publicCatalog, publicQuote } from "@/lib/pricing";
import { pricedSize } from "@/lib/auto-pricing";
import { cleanProductionState, normalizeStoredConfig } from "@/lib/production-initialization";
import { configSchema, type ShopConfig } from "@/lib/schema";
import { listingPage } from "@/lib/listing";
import { productSummary, snippet } from "@/lib/discoverability";
import { firstLine } from "@/components/options";

// The choice clean-up of 2026-12-29 only takes unsuitable choices away.
// Prices, price tables and times belong to the owner and must not move.

afterEach(() => vi.unstubAllEnvs());

/** The shop as it was the day before: every clean-up undone. */
function before(): ShopConfig {
  const config = structuredClone(cleanProductionState().config);
  config.choiceFit20261229Applied = false;
  return config;
}
const product = (config: ShopConfig, id: string) => config.products.find((item) => item.id === id)!;
const labels = (config: ShopConfig, id: string, groupId: string) =>
  resolveCustomerChoices(config, product(config, id)).find((group) => group.id === groupId)?.values.map((value) => value.id);

/** A stored config whose wrong choices are still there. */
function withWrongChoices(): ShopConfig {
  const config = before();
  const give = (id: string, groupId: string) => {
    const item = product(config, id);
    item.customerChoices = item.customerChoices.filter((assignment) => assignment.groupId !== groupId);
    item.customerChoices.unshift({ groupId, valueOverrides: [] });
  };
  give("x-banner", "size-banner");
  give("printing-vinyl", "sticker-material");
  give("hang-tags", "paper-type");
  config.choiceGroups.find((group) => group.id === "roll-up-size")!.description =
    "مقاسات شائعة للرول أب، وتقدر تعدلها من لوحة التحكم.";
  return config;
}

it("takes unsuitable choices away and keeps the rest of the group", () => {
  const config = applyChoiceFit20261229(withWrongChoices());
  expect(labels(config, "x-banner", "size-banner")).toBeUndefined();
  expect(labels(config, "printing-vinyl", "sticker-material")).not.toContain("sticker-paper");
  expect(labels(config, "printing-vinyl", "sticker-material")!.length).toBeGreaterThan(0);
  expect(labels(config, "hang-tags", "paper-type")).toEqual(["paper-100", "paper-130", "paper-coated"]);
  expect(config.choiceGroups.find((group) => group.id === "roll-up-size")!.description).not.toMatch(/لوحة التحكم/);
  expect(configSchema.safeParse(config).success).toBe(true);
});

it("never moves a price, a price table or a delivery time", () => {
  const old = withWrongChoices();
  const next = applyChoiceFit20261229(old);
  const money = (config: ShopConfig) => config.products.map((item) => ({
    id: item.id, startingPrice: item.startingPrice, unit: item.startingPriceUnit,
    combos: item.combinationPrices, matrix: item.priceMatrixGroupIds, packs: item.packs,
    auto: item.autoPricing, time: item.turnaroundText,
    deltas: item.customerChoices.flatMap((assignment) => assignment.valueOverrides
      .filter((value) => value.priceDelta !== undefined).map((value) => [assignment.groupId, value.valueId, value.priceDelta])),
  }));
  const oldMoney = money(old);
  money(next).forEach((item, index) => {
    const { deltas, ...rest } = item;
    const { deltas: oldDeltas, ...oldRest } = oldMoney[index];
    expect(rest).toEqual(oldRest);
    for (const delta of deltas) expect(oldDeltas).toContainEqual(delta);
  });
  expect(next.choiceGroups.map((group) => group.values.map((value) => [value.id, value.priceDelta])))
    .toEqual(old.choiceGroups.map((group) => group.values.map((value) => [value.id, value.priceDelta])));
});

it("never touches a group inside a product's price table", () => {
  const old = withWrongChoices();
  product(old, "x-banner").priceMatrixGroupIds = ["size-banner"];
  expect(labels(applyChoiceFit20261229(old), "x-banner", "size-banner")).toBeDefined();
});

it("leaves the owner's own edits alone and runs once", () => {
  const old = withWrongChoices();
  product(old, "x-banner").customerChoices.find((item) => item.groupId === "size-banner")!
    .valueOverrides.push({ valueId: "size-1x1", enabled: true, label: "60 × 160 سم" });
  const next = applyChoiceFit20261229(old);
  expect(labels(next, "x-banner", "size-banner")).toContain("size-1x1");
  // Switched back on in the dashboard afterwards: it stays on.
  product(next, "hang-tags").customerChoices.find((item) => item.groupId === "paper-type")!.valueOverrides = [];
  expect(labels(normalizeStoredConfig(next), "hang-tags", "paper-type")).toContain("paper-80");
});

it("keeps «مبدئي» out of product text and drops the repeated sentence", () => {
  const old = before();
  const cards = product(old, "business-cards");
  cards.description = "كروت مطبوعة. اختار المواصفات والكمية وهيظهر السعر حسب اختيارك، والسعر مبدئي يُأكد على واتساب قبل التنفيذ.";
  cards.details!.faqs = [{ question: "السعر بيتحسب إزاي؟", answer: "بيظهر حسب اختيارك. السعر مبدئي يُأكد على واتساب قبل أي تنفيذ." }];
  const sides = old.choiceGroups.find((group) => group.id === "sides")!;
  sides.name = "وش / وش وضهر";
  const next = applyChoiceFit20261229(old);
  expect(product(next, "business-cards").description).toBe("كروت مطبوعة.");
  expect(product(next, "business-cards").details!.faqs[0].answer).toBe("بيظهر حسب اختيارك. السعر النهائي يُأكد على واتساب قبل أي تنفيذ.");
  expect(next.choiceGroups.find((group) => group.id === "sides")!.name).toBe("الطباعة");
  // The owner's own heading stays.
  sides.name = "عدد الأوجه";
  expect(applyChoiceFit20261229(old).choiceGroups.find((group) => group.id === "sides")!.name).toBe("عدد الأوجه");
  for (const item of cleanProductionState().config.products) expect(item.description, item.id).not.toMatch(/مبدئي/);
});

it("finds the printed product before the design service", () => {
  vi.stubEnv("MATBA3TY_DEMO", "true");
  const catalog = publicCatalog(cleanProductionState().config);
  expect(listingPage(catalog, { q: "علب" }).items[0].name).toMatch(/^علب/);
  expect(listingPage(catalog, { q: "لوجو" }).items[0].name).toMatch(/لوجو/);
});

it("ends a search description on a whole sentence or clause", () => {
  expect(snippet("جملة قصيرة.")).toBe("جملة قصيرة.");
  const long = `${"كلمة ".repeat(20).trim()}. ${"زيادة ".repeat(30)}`;
  expect(snippet(long)).toBe(`${"كلمة ".repeat(20).trim()}.`);
  const clause = snippet("كلمة، ".repeat(60));
  expect(clause.length).toBeLessThanOrEqual(155);
  expect(clause.endsWith("كلمة…")).toBe(true);
  expect(productSummary("وصف. ".repeat(60), "السعر على واتساب.").length).toBeLessThanOrEqual(155);
});

it("says «suggested» only on the choice the page opens on", () => {
  vi.stubEnv("MATBA3TY_DEMO", "true");
  const catalog = publicCatalog(cleanProductionState().config);
  for (const item of [...catalog.products, ...catalog.inquiries]) {
    const opening = firstLine(item).selectedChoices ?? [];
    for (const group of item.customerChoices)
      for (const value of group.values)
        if (value.hint === "اختيار مقترح")
          expect(opening, item.name).toContainEqual({ groupId: group.id, valueId: value.id });
  }
});

it("names the size behind an automatic price, and only there", () => {
  const { config } = cleanProductionState();
  const flyers = product(config, "flyers");
  flyers.saleMode = "detailed";
  flyers.pricingMode = "auto";
  Object.assign(flyers.autoPricing, { itemW: 148, itemH: 210 });
  expect(pricedSize(config, flyers)).toBe("A5 (14.8 × 21 سم)");
  flyers.autoPricing.itemW = 100;
  expect(pricedSize(config, flyers)).toBe("10 × 21 سم");
  expect(pricedSize(config, { ...flyers, pricingMode: "fixed" as typeof flyers.pricingMode })).toBe("");
  Object.assign(flyers.autoPricing, { itemW: 148, itemH: 210 });
  flyers.active = true;
  const item = publicCatalog(config, true).inquiries.concat(publicCatalog(config, true).products as never[])
    .find((entry) => entry.id === "flyers")!;
  expect(item.pricedSize).toBe("A5 (14.8 × 21 سم)");
  expect(publicQuote(config, firstLine(item) as never).options).toMatch(/^المقاس: A5 \(14\.8 × 21 سم\)/);
});
