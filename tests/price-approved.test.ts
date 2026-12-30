import { expect, it } from "vitest";
import { anchorBase, isPriceApproved } from "../src/lib/approved-prices";
import { defaultSelections, firstLine, normalizeSelections, resolvedChoices } from "../src/components/options";
import { priceLines } from "../src/lib/line-prices";
import { priceApprovalSummary, shownPriceApproved, shownStart } from "../src/lib/price-approval";
import { cleanProductionState } from "../src/lib/production-initialization";
import { publicCatalog } from "../src/lib/pricing";
import { resolveCustomerChoices } from "../src/lib/customer-choices";

const later = { pricesVerified: false };

it("answers once for the owner's anchors, reviewed products and final prices", () => {
  const { config } = cleanProductionState();
  config.settings.pricesVerified = false;
  const of = (id: string) => config.products.find((item) => item.id === id)!;
  const cards = of("business-cards"), other = config.products.find((item) => item.slug === "mouse-pads")!;
  cards.seededPrice = true;
  expect(shownPriceApproved(config, cards)).toBe(true);
  other.seededPrice = true;
  expect(shownPriceApproved(config, other)).toBe(false);
  // Reviewed, and the figure shown is the figure approved.
  Object.assign(other, { seededPrice: false, approvedPrice: String(shownStart(config, other)!.price) });
  expect(shownPriceApproved(config, other)).toBe(true);
  // A mark with no figure behind it is never called approved.
  other.approvedPrice = undefined;
  expect(shownPriceApproved(config, other)).toBe(false);
  other.seededPrice = true;
  config.settings.pricesVerified = true;
  expect(shownPriceApproved(config, other)).toBe(true);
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
  expect(shownPriceApproved(config, cards)).toBe(true);
  expect(anchorBase({ ...cards, customerChoices: resolveCustomerChoices(config, cards) })).not.toBeNull();

  // Another product: preliminary in both places.
  expect(shownPriceApproved(config, other)).toBe(false);
  expect(cartLine(config, other.id)).toMatchObject({ preliminary: true });
  // A cleared draft mark alone approves no figure: the customer still reads
  // «مبدئي», so the dashboard keeps asking.
  other.seededPrice = false;
  expect(waiting()).toBe(before);
  expect(cartLine(config, other.id)).toMatchObject({ status: "priced", preliminary: true });
  // Approved with its figure: both stop asking together.
  other.approvedPrice = String(shownStart(config, other)!.price);
  expect(waiting()).toBe(before - 1);
  const catalog = publicCatalog(config, true);
  const line = firstLine([...catalog.products, ...catalog.inquiries].find((item) => item.id === other.id)!);
  expect(priceLines(config, [{ key: "first", packs: 1, line }])[0]).toMatchObject({ status: "priced", preliminary: false });
  other.approvedPrice = undefined;
  config.settings.pricesVerified = true;
  expect(cartLine(config, other.id)).toMatchObject({ status: "priced", preliminary: false });
});
