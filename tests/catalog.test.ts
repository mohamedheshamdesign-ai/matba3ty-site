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
it("validates configurable colors and turnaround", () => {
  const config = structuredClone(demoConfig);
  Object.assign(config.products[0], {
    colors: ["Fake ink"],
    turnaround: ["Fake time"],
  });
  const line = firstLine(publicCatalog(config).products[0]);
  expect(priceLine(config, line).options).toContain("Fake ink · Fake time");
  expect(() => priceLine(config, { ...line, turnaround: "invalid" })).toThrow();
});
