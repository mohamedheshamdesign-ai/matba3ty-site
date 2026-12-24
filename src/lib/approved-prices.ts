// Owner-approved base prices (2026-12-22, «اعتمد الكروت والفلاير الاتنين»):
// business cards 100 = 200 EGP (24–48h), flyers 100 = 250 EGP. These two
// bases are exact everywhere they appear; every larger quantity, add-on
// or other product stays preliminary and is confirmed on WhatsApp.
// One shared definition so the cart, single-product WhatsApp message,
// price centre, meta and structured data can never disagree.
export const APPROVED_BASES: Record<
  string,
  { price: number; quantity: number; unitLabel: string }
> = {
  "business-cards": { price: 200, quantity: 100, unitLabel: "100 كارت" },
  "printing-business-cards": { price: 200, quantity: 100, unitLabel: "100 كارت" },
  flyers: { price: 250, quantity: 100, unitLabel: "100 فلاير" },
  "printing-flyers": { price: 250, quantity: 100, unitLabel: "100 فلاير" },
};

export const isApprovedSlug = (slug: string | undefined | null): boolean =>
  !!slug && slug in APPROVED_BASES;

/** True only for the exact approved line: right product, 100 pieces,
 * exact approved total (no add-ons folded in). */
export function isApprovedBaseLine(
  slug: string | undefined | null,
  quantity: number | undefined | null,
  price: number | undefined | null,
): boolean {
  if (!slug) return false;
  const base = APPROVED_BASES[slug];
  return !!base && quantity === base.quantity && price === base.price;
}

/** Preliminary flag for a shown price: verified policy approves all;
 * otherwise only the exact approved base line is not preliminary. */
export function priceIsPreliminary({
  pricesVerified,
  slug,
  quantity,
  price,
}: {
  pricesVerified: boolean;
  slug?: string | null;
  quantity?: number | null;
  price?: number | null;
}): boolean {
  if (pricesVerified) return false;
  return !isApprovedBaseLine(slug, quantity, price);
}
