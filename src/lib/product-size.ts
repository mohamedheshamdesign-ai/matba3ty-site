// Which size a price is for: written by the owner, worked out by automatic
// pricing, or missing. A size nobody wrote is said to be missing, never guessed.
import { pricedSize } from "./auto-pricing";
import { resolveCustomerChoices } from "./customer-choices";
import { isShown } from "./product-visibility";
import type { ShopConfig } from "./schema";

type Product = ShopConfig["products"][number];

/** A priced product with no size anywhere: not written, not worked out, not a
 * choice, and not marked as having none. */
export const sizeUnconfirmed = (config: Pick<ShopConfig, "choiceGroups">, product: Product): boolean =>
  product.saleMode === "detailed" && !product.sizeless && !pricedSize(config, product) && !picksSize(config, product);
export const picksSize = (config: Pick<ShopConfig, "choiceGroups">, product: Product): boolean =>
  resolveCustomerChoices(config, product).some((group) => /مقاس/.test(group.name));
export const publicSize = (config: Pick<ShopConfig, "choiceGroups">, product: Product): { pricedSize: string; sizeUnconfirmed?: true } => ({
  pricedSize: pricedSize(config, product),
  ...(sizeUnconfirmed(config, product) ? { sizeUnconfirmed: true as const } : {}),
});

export interface MissingSize {
  id: string;
  name: string;
  /** The size the product's own cost sheet uses, when someone set one. */
  sheet: string;
}

/** Shown products that sell a price without saying its size, the most asked
 * for first. `asked` is how many orders and messages named each product. */
export function missingSizes(config: ShopConfig, asked: Record<string, number> = {}, first: readonly string[] = []): MissingSize[] {
  const place = new Map(first.map((id, index) => [id, index]));
  return config.products
    .filter((product) => isShown(product) && sizeUnconfirmed(config, product))
    .map((product) => ({ id: product.id, name: product.name, sheet: sheetSize(product) }))
    .sort((a, b) => (asked[b.id] ?? 0) - (asked[a.id] ?? 0)
      || (place.get(a.id) ?? Infinity) - (place.get(b.id) ?? Infinity) || a.name.localeCompare(b.name, "ar"));
}

/** 100 × 100 mm, and a card's 90 × 50 on anything that is not a card, are what
 * an untouched cost sheet starts with, so they say nothing. */
function sheetSize(product: Product): string {
  const { itemW, itemH } = product.autoPricing;
  return itemW > 0 && itemH > 0 && !(itemW === 100 && itemH === 100)
    && !(itemW === 90 && itemH === 50 && !/card|appointment/.test(product.id))
    ? pricedSize({ choiceGroups: [] }, { ...product, saleMode: "detailed", pricingMode: "auto", sizeless: false, customerChoices: [] })
    : "";
}

export type SizeAnswer = { id: string; size: string; none: boolean };
/** Writes the answers and nothing else. An empty answer leaves its product alone. */
export function withSizes(config: ShopConfig, answers: SizeAnswer[]): { config: ShopConfig; applied: SizeAnswer[] } {
  const next = structuredClone(config);
  const applied = answers.filter((answer) => {
    const product = next.products.find((item) => item.id === answer.id);
    if (!product || (!answer.none && !answer.size.trim())) return false;
    if (answer.none) { product.sizeless = true; product.statedSize = undefined; }
    else { product.statedSize = answer.size.trim(); product.sizeless = undefined; }
    return true;
  });
  return { config: next, applied };
}

/** How many orders and WhatsApp messages named each product. */
export function askedCounts(
  orders: { lines: { input?: { productId?: string } }[] }[], leads: { productId?: string }[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const id of [...orders.flatMap((order) => order.lines.map((line) => line.input?.productId)), ...leads.map((lead) => lead.productId)])
    if (id) counts[id] = (counts[id] ?? 0) + 1;
  return counts;
}
