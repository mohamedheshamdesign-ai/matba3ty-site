import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { anchorBase, anchorBases } from "../src/lib/approved-prices";
import { startingPriceInfo } from "../src/lib/discovery";
import { homeFaqSchema, visibleHomeFaq } from "../src/lib/home-faq";
import { productData } from "../src/lib/discoverability";

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// Owner 2026-12-27: whatever the set price is, it must show as one and
// the same number everywhere. The product's own default line is the
// single source; every surface derives from it.
describe("anchor price consistency (one source)", () => {
  const flyers = {
    slug: "flyers",
    name: "فلايرات وبروشور",
    startingPrice: "310",
    startingPriceUnit: "100 قطعة",
    combinationPrices: [
      { selections: [{ groupId: "quantity", valueId: "qty-100" }], price: "310" },
      { selections: [{ groupId: "quantity", valueId: "qty-200" }], price: "470" },
    ],
    customerChoices: [
      { groupId: "quantity", name: "الكمية", values: [
        { id: "qty-100", label: "100", quantity: 100 },
        { id: "qty-200", label: "200", quantity: 200 },
      ] },
    ],
  };
  const cards = { slug: "business-cards", startingPrice: "200", startingPriceUnit: "100 قطعة" };

  it("anchor base equals the card starting price", () => {
    expect(anchorBase(flyers)?.price).toBe(startingPriceInfo(flyers)?.price);
    expect(anchorBase(flyers)?.price).toBe(310);
    expect(anchorBases([cards, flyers]).flyers?.price).toBe(310);
  });

  it("FAQ visible text and schema carry the same derived numbers", () => {
    const anchors = anchorBases([cards, flyers]);
    const visible = visibleHomeFaq(undefined, anchors);
    const schema = homeFaqSchema(undefined, anchors);
    const answer = visible.find((f) => f.question === "السعر اللي شايفه نهائي؟")!.answer;
    expect(answer).toContain("200 جنيه للمية");
    expect(answer).toContain("310 جنيه للمية");
    expect(JSON.stringify(schema)).toContain("310 جنيه للمية");
  });

  it("the time follows the dashboard, and the FAQ points to the card instead of repeating it", () => {
    const written = { ...cards, turnaroundText: "أسبوع لعشر أيام" };
    expect(anchorBases([written, flyers]).cards?.turnaround).toBe("أسبوع لعشر أيام");
    const text = JSON.stringify(homeFaqSchema(undefined, anchorBases([written, flyers])));
    expect(text).not.toContain("أسبوع لعشر أيام");
    expect(text).not.toContain("24–48");
    // The word belongs to the cart and the WhatsApp message only.
    expect(text).not.toContain("مبدئي");
    // Nothing written: the time the owner approved stays.
    expect(anchorBases([cards, flyers]).cards?.turnaround).toBe("24–48 ساعة");
    // A time written for the whole category counts too.
    expect(anchorBases([{ ...cards, slug: "printing-business-cards", categoryId: "cards" }], [{ id: "cards", turnaroundText: "3 أيام" }]).cards?.turnaround).toBe("3 أيام");
  });

  it("JSON-LD offer price is the derived base, scoped to 100", () => {
    const ld = JSON.parse(productData(flyers as never, "فلاير").__html);
    const product = ld["@graph"][0];
    expect(product.offers.price).toBe(310);
    expect(product.offers.eligibleQuantity.minValue).toBe(100);
  });

  it("no surface hardcodes an anchor price number", () => {
    for (const path of [
      "src/lib/approved-prices.ts",
      "src/lib/home-faq.ts",
      "src/lib/discoverability.ts",
      "src/app/llms.txt/route.ts",
      "src/app/(ar)/products/[slug]/page.tsx",
      "src/components/v2/storefront.tsx",
      "src/components/v2/cart-page.tsx",
      "src/components/price-center.tsx",
      "src/components/price-tables.tsx",
    ]) {
      const source = read(path);
      expect(source, path).not.toMatch(/200 جنيه للمية|250 جنيه للمية|200 للمية|250 للمية/);
      expect(source, path).not.toContain("APPROVED_BASES");
    }
  });
});
