import { expect, it } from "vitest";
import { approvedLine } from "../src/lib/approved-prices";
import { cardItem } from "../src/lib/listing";
import { priceOneLine } from "../src/lib/line-prices";
import { firstLine } from "../src/components/options";
import { publicCatalog } from "../src/lib/pricing";
import { cleanProductionState } from "../src/lib/production-initialization";
import { approvedTime } from "../src/lib/trust";
import { TIME_LATER } from "../src/lib/turnaround";
import { buildWhatsAppCartMessage, buildWhatsAppProductMessage } from "../src/lib/whatsapp-order";

const config = structuredClone(cleanProductionState().config);
for (const item of config.products) item.inquiries = true;
const catalog = publicCatalog(config);
const all = [...catalog.products, ...catalog.inquiries];

it("an approved total is not asked about again, a preliminary one is", () => {
  const message = (preliminary: boolean) => buildWhatsAppProductMessage({ productName: "كروت", quantity: 100, price: 200, preliminary });
  expect(message(false)).toContain("*الإجمالي قبل الشحن:* 200");
  expect(message(false)).toContain("برجاء تأكيد طريقة الدفع وموعد التسليم.");
  expect(message(false)).not.toMatch(/السعر النهائي|مبدئي/);
  expect(message(true)).toContain("*الإجمالي المبدئي قبل الشحن:* 200");
  expect(message(true)).toContain("برجاء تأكيد السعر النهائي وطريقة الدفع وموعد التسليم.");
  expect(buildWhatsAppProductMessage({ productName: "رول أب", price: null })).toContain("السعر النهائي");
});

it("one open part keeps the whole cart open", () => {
  const cart = (...lines: [number | null, boolean][]) => buildWhatsAppCartMessage({
    lines: lines.map(([price, preliminary]) => ({ productName: "بند", quantity: 100, price, preliminary })),
  });
  expect(cart([200, false], [250, false])).not.toMatch(/السعر النهائي|مبدئي/);
  expect(cart([200, false], [250, true])).toMatch(/المبدئي[\s\S]*السعر النهائي/);
  expect(cart([200, false], [null, false])).toContain("السعر النهائي");
});

it("the page and the server use the same word for every opening price", () => {
  for (const product of all.filter((item) => item.saleMode !== "quote")) {
    const line = firstLine(product);
    const server = priceOneLine(config, line);
    if (server.status !== "priced") continue;
    expect(!approvedLine(product, false, Number(server.price), server.quantity), product.id).toBe(server.preliminary);
  }
});

it("an automatic price that differs from the approved one is preliminary from the first moment", () => {
  const live = structuredClone(cleanProductionState().config);
  const flyers = live.products.find((item) => item.id === "flyers")!;
  const words = () => {
    const catalog = publicCatalog(live), shown = [...catalog.products, ...catalog.inquiries].find((item) => item.id === "flyers")!;
    const server = priceOneLine(live, firstLine(shown));
    expect(server.status).toBe("priced");
    return { page: !approvedLine(shown, false, Number(server.price), server.quantity), server: server.preliminary };
  };
  flyers.inquiries = true;
  expect(words()).toEqual({ page: false, server: false });
  // The live flyer: its price is worked out, and nobody approved that number.
  flyers.pricingMode = "auto";
  Object.assign(flyers.autoPricing, { itemW: 148, itemH: 210, paperSheetPrice: "12", clickCost: "1.1", finishingPerSheet: "0" });
  expect(words()).toEqual({ page: true, server: true });
});

it("the card and the product page say the same thing about the time", () => {
  for (const product of all) {
    const category = catalog.categories.find((item) => item.id === product.categoryId);
    expect(cardItem(product, catalog).turnaround, product.id).toBe(approvedTime(product, category) ?? TIME_LATER);
  }
});
