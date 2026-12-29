import { expect, it } from "vitest";
import { anchorBase, isPriceApproved } from "../src/lib/approved-prices";
import { defaultSelections, firstLine, normalizeSelections, resolvedChoices } from "../src/components/options";
import { priceLines } from "../src/lib/line-prices";
import { priceApprovalSummary } from "../src/lib/price-approval";
import { cleanProductionState } from "../src/lib/production-initialization";
import { publicCatalog } from "../src/lib/pricing";
import { resolveCustomerChoices } from "../src/lib/customer-choices";

const later = { pricesVerified: false };

it("answers once for the owner's anchors, reviewed products and final prices", () => {
  expect(isPriceApproved({ slug: "business-cards", seededPrice: true }, later)).toBe(true);
  expect(isPriceApproved({ slug: "mouse-pads", seededPrice: true }, later)).toBe(false);
  expect(isPriceApproved({ slug: "mouse-pads", seededPrice: false }, later)).toBe(true);
  expect(isPriceApproved({ slug: "mouse-pads", seededPrice: true }, { pricesVerified: true })).toBe(true);
  // A product whose review state is unknown is never called approved.
  expect(isPriceApproved({ slug: "mouse-pads" }, later)).toBe(false);
});

it("an anchor vouches for its base line only", () => {
  const base = { price: 200, quantity: 100, unitLabel: "" };
  const cards = { slug: "business-cards", seededPrice: true };
  expect(isPriceApproved(cards, { ...later, line: { quantity: 100, price: 200, base } })).toBe(true);
  expect(isPriceApproved(cards, { ...later, line: { quantity: 200, price: 280, base } })).toBe(false);
});

type Config = ReturnType<typeof cleanProductionState>["config"];

/** One product's starting line, priced the way the cart does it. */
function cartLine(config: Config, id: string) {
  const catalog = publicCatalog(config, true);
  const product = [...catalog.products, ...catalog.inquiries].find((item) => item.id === id);
  if (!product) return undefined;
  const groups = resolvedChoices(product);
  const line = { ...firstLine(product), selectedChoices: normalizeSelections(groups, defaultSelections(groups)) };
  return priceLines(config, [{ key: id, packs: 1, line }])[0];
}

it("the owner's anchors read approved everywhere, and an unreviewed line never does", () => {
  const { config } = cleanProductionState();
  config.settings.pricesVerified = false;
  const cards = config.products.find((item) => item.id === "business-cards")!;
  const other = config.products.find((item) =>
    item.seededPrice && !["business-cards", "flyers"].includes(item.slug) && cartLine(config, item.id)?.status === "priced")!;
  const waiting = () => priceApprovalSummary(config).states.base.preliminary;

  // Cards: stored as a first draft, yet the owner's anchor everywhere.
  cards.seededPrice = true;
  const before = waiting();
  expect(isPriceApproved(cards, config.settings)).toBe(true);
  expect(anchorBase({ ...cards, customerChoices: resolveCustomerChoices(config, cards) })).not.toBeNull();

  // Another product: preliminary in both places.
  expect(isPriceApproved(other, config.settings)).toBe(false);
  expect(cartLine(config, other.id)).toMatchObject({ preliminary: true });
  // Staff reviewed it: the dashboard stops asking. One edited price clears the
  // mark of the whole product, so the customer still reads «مبدئي» until the
  // shop's prices are final.
  other.seededPrice = false;
  expect(waiting()).toBe(before - 1);
  expect(cartLine(config, other.id)).toMatchObject({ status: "priced", preliminary: true });
  config.settings.pricesVerified = true;
  expect(cartLine(config, other.id)).toMatchObject({ status: "priced", preliminary: false });
});
