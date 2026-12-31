import { expect, it } from "vitest";
import { applyOffersCategory, OFFERS_CATEGORY, sortedCategories } from "../src/lib/categories";
import { publicCatalog } from "../src/lib/pricing";
import { cleanProductionState, normalizeStoredConfig } from "../src/lib/production-initialization";
import type { ShopConfig } from "../src/lib/schema";

const fresh = () => structuredClone(cleanProductionState().config);
const shown = (config: ShopConfig) => publicCatalog(config).categories.map((category) => category.id);

it("is always the first category, whatever order it was given", () => {
  const config = fresh();
  config.categories.find((item) => item.id === OFFERS_CATEGORY)!.sortOrder = 5000;
  expect(sortedCategories(config.categories)[0].id).toBe(OFFERS_CATEGORY);
  expect(config.categories[0].id).not.toBe(OFFERS_CATEGORY);
});

it("stays out of the shop until an offer is on, and leaves with the last one", () => {
  const config = fresh();
  expect(shown(config)).not.toContain(OFFERS_CATEGORY);
  config.offers = [{ id: "offer-one", name: "عرض", note: "", photo: "", price: "500", visible: true,
    items: [{ productId: "business-cards", name: "كروت شخصية", specs: [], note: "" }] }];
  expect(shown(config)[0]).toBe(OFFERS_CATEGORY);
  config.offers[0].visible = false;
  expect(shown(config)).not.toContain(OFFERS_CATEGORY);
});

it("is added once to a stored shop, and a deletion is respected", () => {
  const stored = fresh();
  stored.offersCategoryAdded = false;
  stored.categories = stored.categories.filter((item) => item.id !== OFFERS_CATEGORY);
  const added = normalizeStoredConfig(structuredClone(stored))!;
  expect(added.categories.filter((item) => item.id === OFFERS_CATEGORY)).toHaveLength(1);
  added.categories = added.categories.filter((item) => item.id !== OFFERS_CATEGORY);
  expect(applyOffersCategory(added).categories.some((item) => item.id === OFFERS_CATEGORY)).toBe(false);
  expect(normalizeStoredConfig(structuredClone(added))!.categories.some((item) => item.id === OFFERS_CATEGORY)).toBe(false);
});
