import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { mergeOverride } from "../src/components/product-choice-tables";
import { choicePicture } from "../src/components/v2/choice-art";
import { CHOICE_SETUP, withChoiceSetup } from "../src/lib/choice-setup";
import { choiceImages, resolveCustomerChoices } from "../src/lib/customer-choices";
import { publicCatalog } from "../src/lib/pricing";
import { cleanProductionState, normalizeStoredConfig } from "../src/lib/production-initialization";

const side = (slug: string, id: string) => choicePicture("sides", { id, label: "وش" }, slug);

it("one side and two sides show the product itself, not a business card", () => {
  const { config } = cleanProductionState();
  for (const [slug, name] of Object.entries({
    "id-cards": "idcard", flyers: "flyer", "printing-menus": "menu", "printing-brochures": "brochure", "shop-notebook-covers-printing": "cover",
    "shop-educational-notes-printing": "notes", "shop-printing-presentation-folders": "folder", "shop-printing-prescriptions": "rx",
  })) {
    expect(config.products.some((item) => item.slug === slug), slug).toBe(true);
    expect([side(slug, "one-side"), side(slug, "two-sides")]).toEqual([`${name}-one`, `${name}-two`]);
    for (const end of ["one", "two"]) expect(existsSync(new URL(`../assets/choice-images/${name}-${end}.webp.b64`, import.meta.url)), name).toBe(true);
  }
  expect(side("business-cards", "one-side")).toBe("one-side");
});

it("a picture counts as the product's own change, and taking it off leaves nothing behind", () => {
  const library = { id: "matte-lamination", label: "سلفان مط", hint: "", priceDelta: "0" };
  const mine = mergeOverride(undefined, library, { image: "choice-a" });
  expect(mine).toEqual({ valueId: library.id, enabled: true, image: "choice-a" });
  expect(mergeOverride(mine!, library, { label: "مط ناعم" })).toMatchObject({ image: "choice-a", label: "مط ناعم" });
  expect(mergeOverride(mine!, library, { image: undefined })).toBeNull();
});

it("shows on that product only", () => {
  const { config } = cleanProductionState();
  const shown = config.products.filter((item) => (item.active || item.inquiries) && item.customerChoices.some((entry) => entry.groupId === "sides"));
  expect(shown.length).toBeGreaterThan(1);
  for (const entry of shown[0].customerChoices.filter((item) => item.groupId === "sides"))
    entry.valueOverrides = [...entry.valueOverrides.filter((item) => item.valueId !== "two-sides"), { valueId: "two-sides", enabled: true, image: "choice-own" }];
  expect(choiceImages(shown[0])).toEqual(["choice-own"]);
  const picture = (id: string) => resolveCustomerChoices(config, config.products.find((item) => item.id === id)!).flatMap((group) => group.values).find((value) => value.id === "two-sides")?.image;
  expect(picture(shown[0].id)).toBe("choice-own");
  expect(picture(shown[1].id)).toBeUndefined();
  const catalog = publicCatalog(config);
  expect(JSON.stringify([...catalog.products, ...catalog.inquiries]).split("choice-own")).toHaveLength(2);
});

it("is still there after the shop's data is read back", () => {
  const config = cleanProductionState().config;
  const entry = config.products.find((item) => item.customerChoices.some((choice) => choice.groupId === "sides"))!.customerChoices.find((choice) => choice.groupId === "sides")!;
  entry.valueOverrides = [{ valueId: "two-sides", enabled: true, image: "flyers-printing-egypt-moving-0a1b2c3d" }];
  const read = JSON.stringify(normalizeStoredConfig(JSON.parse(JSON.stringify(config))));
  expect(read).toContain("flyers-printing-egypt-moving-0a1b2c3d");
});

it("stays when the price file sets the product's choices again", () => {
  const { config } = cleanProductionState();
  const product = config.products.find((item) => item.id === "business-cards")!;
  if (!CHOICE_SETUP["business-cards"]) return;
  const before = resolveCustomerChoices(config, product).flatMap((group) => group.values.map((value) => [group.id, value.id] as const));
  for (const entry of product.customerChoices) entry.valueOverrides = [
    ...entry.valueOverrides.filter((item) => item.enabled === false),
    ...before.filter(([group]) => group === entry.groupId).map(([, valueId]) => ({ valueId, enabled: true, image: `own-${valueId}` })),
  ];
  const after = withChoiceSetup(config, [{ id: "business-cards", answers: {} }]).config.products.find((item) => item.id === "business-cards")!;
  const ids = new Set(after.customerChoices.flatMap((entry) => entry.valueOverrides.filter((item) => item.image).map((item) => item.valueId)));
  expect(ids.has("two-sides")).toBe(true);
});
