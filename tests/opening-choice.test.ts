import { expect, it } from "vitest";
import { firstLine, openingSelections, resolvedChoices } from "../src/components/options";
import { combinationPriceFor } from "../src/lib/combination-price";
import { startingPriceInfo } from "../src/lib/discovery";
import { quoteFormCatalog } from "../src/lib/listing";
import { publicCatalog } from "../src/lib/pricing";
import { cleanProductionState } from "../src/lib/production-initialization";
import { readPrintSize } from "../src/lib/size-guide";
import { buildWhatsAppProductMessage } from "../src/lib/whatsapp-order";

function shop() {
  const config = structuredClone(cleanProductionState().config);
  for (const item of config.products) item.inquiries = true;
  return publicCatalog(config);
}
const all = (catalog = shop()) => [...catalog.products, ...catalog.inquiries];

it("every product opens on the choice its shown price was made for", () => {
  const products = all();
  expect(products.length).toBeGreaterThan(100);
  let sizes = 0;
  for (const product of products) {
    const shown = startingPriceInfo(product);
    if (!shown) continue;
    const opening = firstLine(product).selectedChoices ?? [];
    if (product.saleMode !== "quote") expect(combinationPriceFor(product, opening), product.id).toBe(shown.price);
    const named = readPrintSize(product.startingPriceUnit);
    if (!named) continue;
    const labels = resolvedChoices(product).flatMap((group) => {
      const value = group.values.find((item) => opening.some((pick) => pick.groupId === group.groupId && pick.valueId === item.id));
      return readPrintSize(value?.label) ?? [];
    });
    if (!labels.length) continue;
    sizes += 1;
    expect(labels[0], product.id).toMatchObject({ width: named.width, height: named.height });
  }
  expect(sizes).toBeGreaterThan(0);
});

it("a roll-up priced at 80 × 200 opens at 80 × 200, on its page and in the quote form", () => {
  const catalog = shop();
  for (const list of [all(catalog), all(quoteFormCatalog(catalog))]) {
    const rollUp = list.find((item) => item.id === "printing-roll-up")!;
    expect(openingSelections(rollUp, resolvedChoices(rollUp))).toContainEqual({ groupId: "roll-up-size", valueId: "rollup-80x200" });
  }
});

it("the message carries the shown starting price and still asks for confirmation", () => {
  expect(buildWhatsAppProductMessage({ productName: "رول أب", price: null, priceFrom: "يبدأ من 1,200 جنيه للوحدة 80×200 سم" }))
    .toContain("*السعر:* يبدأ من 1,200 جنيه للوحدة 80×200 سم، ومحتاج تأكيد على واتساب");
  expect(buildWhatsAppProductMessage({ productName: "منتج" })).toContain("*السعر:* محتاج تأكيد على واتساب");
});
