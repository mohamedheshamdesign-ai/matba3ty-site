// Anchor products (cards + flyers): ONE source of truth for their shown
// base price — the product's own default/starting combination in the
// stored catalog data (owner 2026-12-27: whatever price is set must show
// as one and the same number everywhere). No price number lives in code:
// hero, FAQ, JSON-LD, llms.txt, meta, cart note and the preliminary flag
// all derive from anchorBase(product), so editing the product price in
// the dashboard moves every surface together.
import { startingPriceInfo } from "./discovery";
import { turnaroundFor } from "./turnaround";

export interface AnchorBase {
  price: number;
  quantity: number;
  unitLabel: string;
  /** The time shown on the product card, so no other text can disagree. */
  turnaround?: string;
}

/** Anchor products and the word for one piece of each. */
const ANCHOR_UNIT: Record<string, string> = {
  "business-cards": "كارت",
  "printing-business-cards": "كارت",
  flyers: "فلاير",
  "printing-flyers": "فلاير",
};

export const isApprovedSlug = (slug: string | undefined | null): boolean =>
  !!slug && Object.hasOwn(ANCHOR_UNIT, slug);

type AnchorProduct = {
  slug: string;
  saleMode?: string;
  categoryId?: string;
  turnaroundText?: string;
  startingPrice?: string;
  startingPriceUnit?: string;
  combinationPrices?: { selections?: { groupId: string; valueId: string }[]; price: string }[];
  packs?: { id: string; name: string; price?: string }[];
  customerChoices?: { id?: string; groupId?: string; name: string; values: { id: string; label: string; quantity?: number }[] }[];
};

/** The product's shown base price, from its own data. Null for
 * non-anchor products or when no priced default line exists. */
export function anchorBase(product: AnchorProduct | null | undefined): AnchorBase | null {
  if (!product || product.saleMode === "quote" || !isApprovedSlug(product.slug)) return null;
  const info = startingPriceInfo(product);
  if (!info || !(info.price > 0) || !info.quantity) return null;
  return { price: info.price, quantity: info.quantity, unitLabel: `${info.quantity} ${ANCHOR_UNIT[product.slug]}` };
}

/** Both anchors from a catalog product list, for hero/FAQ/cart copy. */
export function anchorBases(
  products: readonly AnchorProduct[],
  categories: readonly { id: string; turnaroundText?: string }[] = [],
): {
  cards: AnchorBase | null;
  flyers: AnchorBase | null;
} {
  const find = (slugs: string[]) => {
    const product = products.find((p) => slugs.includes(p.slug));
    const base = anchorBase(product);
    if (!base || !product) return null;
    const categoryId = product.categoryId ?? "";
    const { text } = turnaroundFor({ ...product, categoryId }, categories.find((c) => c.id === categoryId));
    return { ...base, turnaround: text };
  };
  return {
    cards: find(["business-cards", "printing-business-cards"]),
    flyers: find(["flyers", "printing-flyers"]),
  };
}

/** The one answer to "is this price approved?".
 * For a product (dashboard): every shop price was made final, or staff
 * reviewed the product (its first-draft mark is cleared), or it is one of the
 * owner's anchors, whose base price is approved.
 * For one line a customer sees, pass the line. That answer stays strict: only
 * final shop prices or the exact anchor line. The draft mark covers a whole
 * product and clears when any one of its prices is edited, so it cannot vouch
 * for the other quantities. */
export function isPriceApproved(
  product: { slug?: string | null; seededPrice?: boolean },
  { pricesVerified, line }: {
    pricesVerified: boolean;
    line?: { quantity?: number | null; price?: number | null; base?: AnchorBase | null };
  },
): boolean {
  if (pricesVerified) return true;
  return line
    ? isApprovedBaseLine(product.slug, line.quantity, line.price, line.base)
    : product.seededPrice === false || isApprovedSlug(product.slug);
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

/** Preliminary flag for one shown line: the opposite of isPriceApproved. */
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
  return !isPriceApproved({ slug }, { pricesVerified, line: { quantity, price, base } });
}

/** Whether the shop page already knows a line is approved: every price is
 * final, or it is the approved starting line at its own quantity and price. */
export function approvedLine(
  product: AnchorProduct & { priceApproved?: boolean; anchorApproved?: boolean }, pricesVerified: boolean | undefined,
  price: number | null, quantity: number | undefined,
): boolean {
  if (price === null) return false;
  if (pricesVerified) return true;
  // The server compared the shown price with the approved one already.
  const start = product.priceApproved || product.anchorApproved ? startingPriceInfo(product) : null;
  return !!start && start.price === price && start.quantity === quantity;
}
