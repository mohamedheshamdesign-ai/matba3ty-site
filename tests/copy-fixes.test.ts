import { expect, it } from "vitest";
import { brokenPromises, offeredChoices, suggestedCopyFixes, withCopyFixes, withoutBrokenPromises } from "../src/lib/copy-fixes";
import { cleanProductionState } from "../src/lib/production-initialization";

it("finds the choices a sentence promises and the product does not offer", () => {
  const text = "ماوس باد للمكاتب. اختار الحماية والكمية وهيظهر السعر حسب اختيارك.";
  expect(brokenPromises(text, ["الكمية"])).toEqual(["الحماية"]);
  expect(brokenPromises(text, ["الحماية", "الكمية"])).toEqual([]);
  expect(withoutBrokenPromises(text, ["الكمية"]))
    .toBe("ماوس باد للمكاتب. اختار الكمية وهيظهر السعر حسب اختيارك.");
  expect(withoutBrokenPromises("اختار نوع الورق والحماية والكمية.", ["نوع الورق", "الكمية"]))
    .toBe("اختار نوع الورق والكمية.");
  expect(withoutBrokenPromises("اختار المقاس، الورق والطباعة.", ["الكمية"])).toBe("اختار الكمية.");
  // Not a promise about a choice: left alone.
  for (const kept of ["اختار اللي يناسبك وابعت التصميم.", "اختار الورقة المناسبة.", "اختيارات كتير."])
    expect(withoutBrokenPromises(kept, [])).toBe(kept);
});

it("stays quick on a long run of spaces", () => {
  const started = performance.now();
  brokenPromises(`اختار الورق${" ".repeat(1400)}x`, []);
  brokenPromises(`Pick paper${" ".repeat(1400)}x`, []);
  expect(performance.now() - started).toBeLessThan(100);
});

it("does the same for the English pages", () => {
  expect(withoutBrokenPromises("Mouse pads. Pick protection and quantity to see the price.", ["الكمية"]))
    .toBe("Mouse pads. Pick a quantity to see the price.");
  expect(withoutBrokenPromises("Pick paper, protection and quantity.", ["نوع الورق", "الكمية"]))
    .toBe("Pick paper and quantity.");
  expect(brokenPromises("Pick a size and quantity.", ["المقاس"])).toEqual([]);
});

it("no product we ship promises a choice it does not have", () => {
  const { config } = cleanProductionState();
  const wrong = config.products.flatMap((product) => {
    const groups = offeredChoices(config, product);
    const texts = JSON.stringify([product.description, product.shortDescription, product.seoDescription,
      product.socialDescription, product.englishDescription, product.seoDescriptionEn, product.details]);
    return brokenPromises(texts, groups).map((word) => `${product.id}: ${word}`);
  });
  expect(wrong).toEqual([]);
});

it("suggests old → new, and writes only what was approved", () => {
  const { config } = cleanProductionState();
  const [first, second] = config.products;
  first.name = "روشيتات";
  second.description = "وصف كتبه صاحب المحل. اختار الشكل والكمية.";
  config.categories[0].name = "استيكرات وملصقات";
  const before = structuredClone(config);

  const fixes = suggestedCopyFixes(config);
  expect(fixes.find((fix) => fix.id === first.id)).toMatchObject({ field: "name", from: "روشيتات", to: "روشتات" });
  expect(fixes.find((fix) => fix.kind === "category")).toMatchObject({ to: "استيكر وملصقات" });
  expect(fixes.find((fix) => fix.key === `product:${second.id}:description`))
    .toMatchObject({ from: "اختار الشكل والكمية", to: "اختار الكمية" });

  const { config: after, applied } = withCopyFixes(config, [`product:${first.id}:name`, "product:nothing:name"]);
  expect(applied).toHaveLength(1);
  expect(after).toEqual({ ...before, products: before.products.map((product) =>
    product.id === first.id ? { ...product, name: "روشتات" } : product) });
  expect(config).toEqual(before);

  const all = withCopyFixes(config, fixes.map((fix) => fix.key)).config;
  expect(suggestedCopyFixes(all)).toEqual([]);
  expect(all.products[1].description).toBe("وصف كتبه صاحب المحل. اختار الكمية.");
});
