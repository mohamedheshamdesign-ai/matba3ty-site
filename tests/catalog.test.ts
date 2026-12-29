import { expect, it } from "vitest";
import { importedConfig } from "../src/lib/catalog-import";
import { publicCatalog, publicQuote, priceLine } from "../src/lib/pricing";
import { configSchema } from "../src/lib/schema";
import { demoConfig } from "../src/lib/seed";
import { firstLine } from "../src/components/options";
import { existsSync } from "node:fs";
import redirects from "../redirects.json";

it("keeps the archived listings closed until costs are provided and maps every imported image and URL", () => {
  const config = importedConfig();
  expect(publicCatalog(config).products).toHaveLength(0);
  for (const p of config.products) {
    expect(existsSync(`public/shop/${p.image}.webp`)).toBe(true);
    expect(
      redirects.find((r) => r.source === `/products/${p.id}`)?.destination,
    ).toBe(`/products/${p.slug}`);
  }
  config.products[0].active = true;
  expect(configSchema.safeParse(config).success).toBe(false);
});
it("quotes the selected bundle, omits cost and keeps a copy of the original offer", () => {
  const config = structuredClone(demoConfig);
  const product = config.products[0];
  product.listed = true;
  product.packs = [
    { id: "test", name: "Fake bundle", price: "145", cost: "110" },
  ];
  const catalog = publicCatalog(config);
  const line = firstLine(catalog.products[0]);
  const result = priceLine(config, line);
  expect(result.profit).toBe("35");
  expect(JSON.stringify(catalog)).not.toContain('"cost"');
  product.packs[0].price = "180";
  expect(publicQuote(config, line).price).toBe("180");
  expect(result.snapshot.pack).toMatchObject({ price: "145" });
  expect(() => priceLine(config, { ...line, quantity: 2 })).toThrow();
});
it("validates configurable colors, and never repeats a time as an option", () => {
  const config = structuredClone(demoConfig);
  Object.assign(config.products[0], {
    colors: ["Fake ink"],
    turnaround: ["Fake time"],
  });
  const line = firstLine(publicCatalog(config).products[0]);
  const priced = priceLine(config, line);
  expect(priced.options).toContain("Fake ink");
  expect(priced.options).not.toContain("Fake time");
  expect(JSON.stringify(publicCatalog(config))).not.toContain("Fake time");
  // A cart saved before this still works, at the same price.
  expect(priceLine(config, { ...line, turnaround: "Fake time" }).price).toBe(priced.price);
  expect(() => priceLine(config, { ...line, ink: "invalid" })).toThrow();
});
it("says suggested only on the choice the page opens with", () => {
  const config = structuredClone(demoConfig);
  const catalog = publicCatalog(config);
  for (const product of [...catalog.products, ...catalog.inquiries]) {
    const opening = [...product.combinationPrices].filter((entry) => Number(entry.price) > 0)
      .sort((a, b) => Number(a.price) - Number(b.price))[0];
    for (const pick of opening?.selections ?? []) {
      const group = product.customerChoices.find((item) => item.id === pick.groupId);
      for (const value of group?.values ?? [])
        if (value.id !== pick.valueId) expect(value.hint, `${product.id}: ${value.label}`).not.toBe("اختيار مقترح");
    }
  }
});
