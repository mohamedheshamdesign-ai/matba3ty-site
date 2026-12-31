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

it("stays out of the shop until a shown product is in it, and leaves with the last one", () => {
  const config = fresh(), cards = config.products.find((item) => item.id === "business-cards")!;
  expect(shown(config)).not.toContain(OFFERS_CATEGORY);
  cards.otherCategories = [OFFERS_CATEGORY];
  expect(shown(config)[0]).toBe(OFFERS_CATEGORY);
  expect(cards.categoryId).toBe("cards");
  Object.assign(cards, { active: false, inquiries: false, hidden: true });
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
