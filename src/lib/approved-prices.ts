// Anchor products (cards + flyers): ONE source of truth for their shown
// base price — the product's own default/starting combination in the
// stored catalog data (owner 2026-12-27: whatever price is set must show
// as one and the same number everywhere). No price number lives in code:
// hero, FAQ, JSON-LD, llms.txt, meta, cart note and the preliminary flag
// all derive from anchorBase(product), so editing the product price in
// the dashboard moves every surface together.
import { startingPriceInfo } from "./discovery";

export interface AnchorBase {
  price: number;
  quantity: number;
  unitLabel: string;
}

/** Slugs whose exact default line is the approved base (not preliminary). */
const ANCHOR_UNIT: Record<string, string> = {
  "business-cards": "100 كارت",
  "printing-business-cards": "100 كارت",
  flyers: "100 فلاير",
  "printing-flyers": "100 فلاير",
};

export const isApprovedSlug = (slug: string | undefined | null): boolean =>
  !!slug && slug in ANCHOR_UNIT;

type AnchorProduct = {
  slug: string;
  saleMode?: string;
  startingPrice?: string;
  startingPriceUnit?: string;
  combinationPrices?: { selections?: { groupId: string; valueId: string }[]; price: string }[];
  packs?: { id: string; name: string; price?: string }[];
  customerChoices?: { id?: string; groupId?: string; name: string; values: { id: string; label: string; quantity?: number }[] }[];
};

/** The product's shown base price, from its own data. Null for
 * non-anchor products or when no priced default line exists. */
export function anchorBase(product: AnchorProduct | null | undefined): AnchorBase | null {
  if (!product || !isApprovedSlug(product.slug)) return null;
  const info = startingPriceInfo(product);
  if (!info || !(info.price > 0) || !info.quantity) return null;
  return { price: info.price, quantity: info.quantity, unitLabel: ANCHOR_UNIT[product.slug] };
}

/** Both anchors from a catalog product list, for hero/FAQ/cart copy. */
export function anchorBases(products: readonly AnchorProduct[]): {
  cards: AnchorBase | null;
  flyers: AnchorBase | null;
} {
  const find = (slugs: string[]) =>
    anchorBase(products.find((p) => slugs.includes(p.slug)));
  return {
    cards: find(["business-cards", "printing-business-cards"]),
    flyers: find(["flyers", "printing-flyers"]),
  };
}

/** True only for the exact approved line: anchor product, base quantity,
 * exact base total (no add-ons folded in). Base comes from product data. */
export function isApprovedBaseLine(
  slug: string | undefined | null,
  quantity: number | undefined | null,
  price: number | undefined | null,
  base: AnchorBase | null | undefined,
): boolean {
  return (
    isApprovedSlug(slug) &&
    !!base &&
    quantity === base.quantity &&
    price === base.price
  );
}

/** Preliminary flag for a shown price: verified policy approves all;
 * otherwise only the exact approved base line is not preliminary. */
export function priceIsPreliminary({
  pricesVerified,
  slug,
  quantity,
  price,
  base,
}: {
  pricesVerified: boolean;
  slug?: string | null;
  quantity?: number | null;
  price?: number | null;
  base?: AnchorBase | null;
}): boolean {
  if (pricesVerified) return false;
  return !isApprovedBaseLine(slug, quantity, price, base);
}
