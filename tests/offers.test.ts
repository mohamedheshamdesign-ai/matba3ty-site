import { beforeEach, describe, expect, it } from "vitest";
import { resolveCustomerChoices } from "@/lib/customer-choices";
import { publicPaths, sitemapEntries } from "@/lib/discoverability";
import { priceOneLine } from "@/lib/line-prices";
import { cardItem, listingPage, productPage } from "@/lib/listing";
import { isOfferId, newOfferId, offerMissing, offerText, type Offer } from "@/lib/offers";
import { itemAlone, offerContents, shownOffers } from "@/lib/offer-products";
import { priceLine, publicCatalog } from "@/lib/pricing";
import { cleanProductionState, normalizeStoredConfig } from "@/lib/production-initialization";
import { productFeed } from "@/lib/product-feeds";
import { configSchema, type ShopConfig } from "@/lib/schema";
import { verifiedLeadLines } from "@/lib/whatsapp-leads";
import { buildWhatsAppCartMessage, buildWhatsAppProductMessage } from "@/lib/whatsapp-order";

let config: ShopConfig;
const item = (productId: string, note = ""): Offer["items"][number] => {
  const product = config.products.find((entry) => entry.id === productId)!;
  return { productId, name: product.name, note, specs: resolveCustomerChoices(config, product).map((group) => {
    const value = group.values.find((entry) => entry.id === group.defaultValueId)!;
    return { groupId: group.id, valueId: value.id, name: group.name, label: value.label, ...(value.quantity ? { quantity: true } : {}) };
  }) };
};
const line = (productId: string, quantity = 1) =>
  ({ productId, sizeId: "pack", paperId: "pack", sides: 1 as const, finishingIds: [], quantity });

beforeEach(() => {
  config = structuredClone(cleanProductionState().config);
  config.offers = [{ id: "offer-save", name: "عرض التوفير", note: "", photo: "", price: "900", visible: true,
    items: [item("business-cards"), item("flyers", "تصميم واحد")] }];
});

describe("season offers", () => {
  it("costs the customer its own price, whatever they send", () => {
    expect(priceOneLine(config, line("offer-save"))).toMatchObject({ status: "priced", name: "عرض التوفير", slug: "offer-save", price: "900", quantity: 1, preliminary: false });
    expect(priceOneLine(config, line("offer-save", 500))).toMatchObject({ price: "900", quantity: 1 });
    config.offers[0].price = "850";
    expect(priceOneLine(config, line("offer-save")).price).toBe("850");
  });

  it("is gone from the shop, and from an old cart, once it is switched off or unfinished", () => {
    for (const change of [{ visible: false }, { price: "" }, { price: "0" }, { items: [] }, { name: "" }]) {
      const next = { ...config, offers: [{ ...config.offers[0], ...change }] };
      expect(shownOffers(next)).toEqual([]);
      expect(publicCatalog(next).inquiries.some((entry) => entry.id === "offer-save")).toBe(false);
      expect(priceOneLine(next, line("offer-save")).status).toBe("unavailable");
      expect(() => priceLine(next, line("offer-save"), { displayOnly: true })).toThrow();
      expect(publicPaths(next)).not.toContain("/categories/offers");
    }
    expect(offerMissing({ ...config.offers[0], items: [] })).toBe("ضيف منتجات");
    expect(offerMissing(config.offers[0])).toBe("");
  });

  it("leads the shop with one price and names what is in it", () => {
    const catalog = publicCatalog(config), offer = catalog.inquiries[0];
    expect(offer).toMatchObject({ id: "offer-save", name: "عرض التوفير", priceApproved: true });
    expect(cardItem(offer, catalog)).toMatchObject({ contents: "كروت شخصية + فلايرات", price: { price: 900, basis: "للعرض كله" } });
    expect(listingPage(catalog, { category: "offers" }).items.map((entry) => entry.id)).toEqual(["offer-save"]);
    expect(productPage(catalog, "offer-save")!.product.name).toBe("عرض التوفير");
    expect(publicPaths(config)).toEqual(expect.arrayContaining(["/categories/offers", "/products/offer-save"]));
    expect(sitemapEntries(config, "https://shop.test").find((entry) => entry.url.endsWith("offer-save"))!.images?.length).toBeGreaterThan(0);
  });

  it("keeps every other product as it was", () => {
    const rest = (value: ShopConfig) => { const { inquiries, products } = publicCatalog(value); return [...products, ...inquiries].filter((entry) => !isOfferId(entry.id)); };
    expect(rest(config)).toEqual(rest({ ...config, offers: [] }));
    expect(JSON.stringify(publicCatalog(config).inquiries[0])).not.toMatch(/"cost"|"machineId"|"finishingIds"/);
    expect(productFeed(config).items.some((entry) => entry.id.includes("offer"))).toBe(false);
  });

  it("writes each product once in the message, with its quantity and specs", () => {
    const options = offerText(offerContents(config, config.offers[0]));
    expect(options.split(" · ")).toHaveLength(2);
    const message = buildWhatsAppProductMessage({ productName: "عرض التوفير", options, price: 900, preliminary: false });
    expect(message).toMatch(/• كروت شخصية: \d+ قطعة، /);
    expect(message).toMatch(/• فلايرات: \d+ قطعة، .*، تصميم واحد/);
    expect(message).toContain("900 جنيه");
    const cart = buildWhatsAppCartMessage({ lines: [{ productName: "عرض التوفير", options, quantity: 1, price: 900, preliminary: false, offer: true }] });
    expect(cart).toContain("• كروت شخصية: ");
    expect(cart).not.toContain("الكمية: 1 قطعة");
  });

  it("keeps both when the same product is in the offer twice, and one piece of something", () => {
    config.offers[0].items = [item("business-cards"), item("business-cards"), { productId: "printing-roll-up", name: "رول أب", specs: [], note: "1 قطعة" }];
    const options = offerText(offerContents(config, config.offers[0]));
    const cart = buildWhatsAppCartMessage({ lines: [{ productName: "عرض", options, quantity: 1, price: 900, offer: true }] });
    expect(cart).toContain("كروت شخصية (1): ");
    expect(cart).toContain("كروت شخصية (2): ");
    expect(cart).toMatch(/• رول أب.*: 1 قطعة/);
  });

  it("follows a renamed choice, and still reads after the product is deleted", () => {
    const spec = config.offers[0].items[0].specs.find((entry) => !entry.quantity)!;
    const value = config.choiceGroups.find((group) => group.id === spec.groupId)!.values.find((entry) => entry.id === spec.valueId)!;
    const product = config.products.find((entry) => entry.id === "business-cards")!;
    for (const assigned of product.customerChoices) for (const own of assigned.valueOverrides) if (own.valueId === value.id) delete own.label;
    value.label = "اسم جديد";
    expect(offerText(offerContents(config, config.offers[0]))).toContain("اسم جديد");
    config.products = config.products.filter((entry) => entry.id !== "business-cards");
    const [gone] = offerContents(config, config.offers[0]);
    expect(gone.name).toBe("كروت شخصية");
    expect(gone.slug).toBeUndefined();
    expect(gone.specs.find((entry) => entry.name === spec.name)!.label).toBe(spec.label);
    expect(priceOneLine(config, line("offer-save")).price).toBe("900");
  });

  it("is written down with the shop's own price", () => {
    expect(verifiedLeadLines(config, { productName: "x", choices: "y", lines: [{ key: "line", packs: 1, line: line("offer-save") }] }))
      .toMatchObject({ productName: "عرض التوفير", shownPrice: "900", quantity: 1 });
  });

  it("tells the owner what one product costs alone, only when it is really known", () => {
    const cards = config.products.find((entry) => entry.id === "business-cards")!, alone = itemAlone(config, config.offers[0].items[0]);
    const shown = publicCatalog(config).inquiries.find((entry) => entry.id === cards.id)!;
    expect(alone === null || shown.combinationPrices.some((entry) => Number(entry.price) <= alone)).toBe(true);
    expect(itemAlone(config, { ...config.offers[0].items[0], specs: [] })).toBeNull();
    expect(itemAlone(config, { productId: "gone", name: "x", specs: [], note: "" })).toBeNull();
  });

  it("is stored as written, and an older shop starts with none", () => {
    expect(configSchema.safeParse(config).success).toBe(true);
    expect(normalizeStoredConfig(structuredClone(config))!.offers).toEqual(config.offers);
    const old = structuredClone(config) as Partial<ShopConfig>;
    delete old.offers;
    expect(normalizeStoredConfig(old)!.offers).toEqual([]);
    expect(isOfferId(newOfferId())).toBe(true);
    expect(configSchema.safeParse({ ...config, offers: [config.offers[0], config.offers[0]] }).success).toBe(false);
    config.products[0].slug = "offer-save";
    expect(configSchema.safeParse(config).success).toBe(false);
  });
});
