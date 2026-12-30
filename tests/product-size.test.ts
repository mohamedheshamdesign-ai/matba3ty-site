import { expect, it } from "vitest";
import { resolveCustomerChoices } from "../src/lib/customer-choices";
import { publicCatalog, priceLine } from "../src/lib/pricing";
import { askedCounts, missingSizes, withSizes } from "../src/lib/product-size";
import { englishSize, shortSize, sizeOption } from "../src/lib/size-text";
import { cleanProductionState } from "../src/lib/production-initialization";
import { configSchema, type ShopConfig } from "../src/lib/schema";
import { buildWhatsAppProductMessage } from "../src/lib/whatsapp-order";

const shop = () => {
  const config = structuredClone(cleanProductionState().config);
  for (const item of config.products) item.inquiries = true;
  return config;
};
const product = (config: ShopConfig, id: string) => config.products.find((item) => item.id === id)!;
const options = (config: ShopConfig, id: string) => priceLine(config, {
  productId: id, sizeId: "pack", paperId: "pack", sides: 1, quantity: 100, finishingIds: [],
  selectedChoices: resolveCustomerChoices(config, product(config, id)).map((group) => ({ groupId: group.id, valueId: group.defaultValueId })),
}, { displayOnly: true }).options;
const shown = (config: ShopConfig, id: string) => {
  const catalog = publicCatalog(config);
  return [...catalog.products, ...catalog.inquiries].find((item) => item.id === id)!;
};

it("a written size travels to the page, the server's line and the message", () => {
  const config = withSizes(shop(), [{ id: "printing-stickers", size: "5 × 5 سم", none: false }]).config;
  expect(shown(config, "printing-stickers")).toMatchObject({ pricedSize: "5 × 5 سم" });
  expect(options(config, "printing-stickers")).toMatch(/^المقاس: 5 × 5 سم · /);
  expect(buildWhatsAppProductMessage({ productName: "استيكر", options: options(config, "printing-stickers"), quantity: 100, price: 190 }))
    .toContain("• المقاس: 5 × 5 سم");
});

it("says a missing size is missing, and never makes one up", () => {
  const config = shop();
  expect(shown(config, "thank-you")).toMatchObject({ pricedSize: "", sizeUnconfirmed: true });
  expect(options(config, "thank-you")).toMatch(/^المقاس: محتاج تأكيد · /);
  expect(sizeOption(shown(config, "thank-you"))).toBe("المقاس: محتاج تأكيد");
});

it("keeps quiet for a product with no size, and for one whose size is a choice", () => {
  const config = withSizes(shop(), [{ id: "thank-you", size: "", none: true }]).config;
  expect(options(config, "thank-you")).not.toContain("المقاس");
  expect(shown(config, "thank-you").sizeUnconfirmed).toBeUndefined();
  for (const item of config.products) {
    const picks = resolveCustomerChoices(config, item).some((group) => /مقاس/.test(group.name));
    if (picks || item.saleMode === "quote") expect(shown(config, item.id).sizeUnconfirmed, item.id).toBeUndefined();
  }
});

it("every priced product names a size, lets the customer pick one, or says it is not confirmed", () => {
  const config = shop();
  for (const item of config.products.filter((entry) => entry.saleMode === "detailed")) {
    const listed = shown(config, item.id);
    const picks = resolveCustomerChoices(config, item).some((group) => /مقاس/.test(group.name));
    expect(Boolean(listed.pricedSize || listed.sizeUnconfirmed || picks), item.id).toBe(true);
  }
});

it("lists what is missing with the most asked for first, and empties as it is filled", () => {
  const config = shop();
  const asked = askedCounts([{ lines: [{ input: { productId: "printing-menus" } }] }], [{ productId: "printing-menus" }, { productId: "thank-you" }]);
  const rows = missingSizes(config, asked, ["business-cards"]);
  expect(rows.slice(0, 3).map((row) => row.id)).toEqual(["printing-menus", "thank-you", "business-cards"]);
  // The cost sheet's own size is only offered; an untouched sheet says nothing.
  expect(rows.find((row) => row.id === "printing-menus")!.sheet).toBe("A4 (21 × 29.7 سم)");
  expect(rows.find((row) => row.id === "instruction-cards")!.sheet).toBe("");
  const filled = withSizes(config, rows.map((row) => ({ id: row.id, size: "10 × 7 سم", none: false }))).config;
  expect(missingSizes(filled)).toEqual([]);
  expect(configSchema.safeParse(filled).success).toBe(true);
});

it("an empty answer changes nothing", () => {
  const config = shop();
  expect(withSizes(config, [{ id: "thank-you", size: "  ", none: false }, { id: "nothing", size: "1", none: false }])).toEqual({ config, applied: [] });
});

it("reads short on a card and in English", () => {
  expect(shortSize("A5 (14.8 × 21 سم)")).toBe("A5");
  expect(shortSize("9 × 5 سم")).toBe("9 × 5 سم");
  expect(englishSize("A5 (14.8 × 21 سم)")).toBe("A5 (14.8 × 21 cm)");
  expect(englishSize("2 × 1 متر")).toBe("2 × 1 m");
});
