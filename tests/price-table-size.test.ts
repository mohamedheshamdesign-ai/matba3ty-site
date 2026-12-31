import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ProductPrices } from "../src/components/product-choice-tables";
import { body } from "../src/lib/http";
import { cleanProductionState } from "../src/lib/production-initialization";
import { configSchema, MAX_TABLE_PRICES, type ShopConfig } from "../src/lib/schema";

/** A product whose table has `papers` × 4 × 6 prices. */
function shop(papers: number) {
  const config = structuredClone(cleanProductionState().config);
  const group = (id: string, name: string, count: number, quantity = false) => ({
    id, name, internalName: "", active: true,
    values: Array.from({ length: count }, (_, i) => ({
      id: `${id}-${i}`, label: `${name} ${i + 1}`, hint: "", priceDelta: "0", ...(quantity && { quantity: (i + 1) * 100 }),
    })),
  }) as unknown as ShopConfig["choiceGroups"][number];
  const groups = [group("big-paper", "ورق", papers), group("big-size", "مقاس", 4), group("big-amount", "كمية", 6, true)];
  config.choiceGroups.push(...groups);
  const product = config.products.find((item) => item.id === "flyers")!;
  Object.assign(product, {
    saleMode: "detailed", pricingMode: "fixed", priceMatrixGroupIds: groups.map((item) => item.id),
    customerChoices: groups.map((item) => ({ groupId: item.id, valueOverrides: [] })),
    combinationPrices: groups[0].values.flatMap((a) => groups[1].values.flatMap((b) => groups[2].values.map((c, i) => ({
      selections: [{ groupId: "big-paper", valueId: a.id }, { groupId: "big-size", valueId: b.id }, { groupId: "big-amount", valueId: c.id }],
      price: i ? "100" : "", cost: "", seeded: false,
    })))),
  });
  return { config, product };
}
const page = (papers: number) => renderToStaticMarkup(createElement(ProductPrices, { ...shop(papers), update: vi.fn() }));

describe("a price table as big as the owner needs", () => {
  it("saves more than a thousand prices on one product", () => {
    const { config, product } = shop(50);
    expect(product.combinationPrices).toHaveLength(1200);
    expect(configSchema.safeParse(config).error?.issues ?? []).toEqual([]);
  });

  it("opens it one paper at a time, and says how many are left empty", () => {
    const html = page(50);
    expect(html).not.toContain('role="alert"');
    expect(html.match(/aria-label="سعر /g)).toHaveLength(24);
    expect(html).toContain("ظاهر 24 من 1,200 سعر");
    expect(html).toContain("200 لسه فاضيين");
    expect(html).toContain("زوّد الأسعار الظاهرة بنسبة");
  });

  it("shows a small table whole, as before", () => {
    const html = page(2);
    expect(html.match(/aria-label="سعر /g)).toHaveLength(48);
    expect(html).not.toContain("<select");
    expect(html).toContain("زوّد كل الأسعار بنسبة");
  });

  it("stops only past the real limit", () => {
    expect(page(Math.ceil(MAX_TABLE_PRICES / 24) + 1)).toContain('role="alert"');
  });

  it("lets a staff screen send the whole product list, and nothing else that size", async () => {
    const send = () => new Request("http://shop.test", { method: "POST", body: JSON.stringify("x".repeat(1024 * 1024 + 10)) });
    await expect(body(send())).rejects.toMatchObject({ status: 413 });
    await expect(body(send(), 4 * 1024 * 1024)).resolves.toHaveLength(1024 * 1024 + 10);
  });
});
