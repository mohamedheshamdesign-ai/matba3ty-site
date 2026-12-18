import { expect, it } from "vitest";
import { publicCatalog } from "../src/lib/pricing";
import { demoConfig } from "../src/lib/seed";
import { quoteFields, quoteLink } from "../src/lib/quote-handoff";

const catalog = publicCatalog(demoConfig);
const line = {
  productId: "business-cards",
  quantity: 250,
  sizeId: "card",
  paperId: "coated-350",
  sides: 2 as const,
  finishingIds: ["matte", "rounded"],
  uploadId: "fictional-upload",
  artworkNote: "fictional-private-note",
};

it("carries only public choices and resolves both finishes from the current catalog", () => {
  const params = new URL(quoteLink(line), "https://example.invalid")
    .searchParams;
  expect(params.toString()).not.toMatch(/fictional|uploadId|artworkNote/);
  const query = {
    ...Object.fromEntries(params),
    finish: params.getAll("finish"),
  };
  const fields = quoteFields(catalog, query);
  expect(fields).toMatchObject({ quantity: "250", width: "90", height: "50" });
  for (const finish of catalog.finishing.filter((f) =>
    line.finishingIds.includes(f.id),
  ))
    expect(fields?.notes).toContain(finish.name);
  expect(quoteFields(catalog, { ...query, stock: "retired" })).toBeUndefined();
  expect(
    quoteFields(catalog, { ...query, finish: ["matte", "matte"] }),
  ).toBeUndefined();
  expect(quoteFields(catalog, { ...query, qty: "251" })).toBeUndefined();
  expect(quoteFields(catalog, { product: "business-cards" })).toBeUndefined();
});

it("preserves long finish names and dimensions for editing before review", () => {
  const copy = structuredClone(catalog);
  const product = copy.products.find((p) => p.id === line.productId)!;
  copy.finishing = Array.from({ length: 9 }, (_, index) => ({
    id: `finish-${index}`,
    name: `Finish ${index}`.padEnd(120, "x"),
  }));
  product.finishingIds = copy.finishing.map((f) => f.id);
  const params = new URL(
    quoteLink({ ...line, finishingIds: product.finishingIds }),
    "https://example.invalid",
  ).searchParams;
  const fields = quoteFields(copy, {
    ...Object.fromEntries(params),
    finish: params.getAll("finish"),
  });
  expect(fields).toMatchObject({ quantity: "250", width: "90", height: "50" });
  expect(fields?.notes.length).toBeGreaterThan(1000);
  for (const finish of copy.finishing) expect(fields?.notes).toContain(finish.name);
});

it("keeps the pack description without assuming the number of pieces", () => {
  const copy = structuredClone(catalog);
  const product = copy.products[0];
  product.listed = true;
  product.packs = [{ id: "sample", name: "Fictional pack" }];
  const fields = quoteFields(copy, { product: product.id, pack: "sample" });
  expect(fields).toEqual({
    quantity: "",
    width: "",
    height: "",
    notes: "Fictional pack",
    selectedChoices: [],
  });
});
