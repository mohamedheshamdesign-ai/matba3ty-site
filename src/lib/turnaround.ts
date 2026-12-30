// The printing time of a product: only one the owner wrote or approved. Every
// other product says the same honest line on its card and on its page (review
// of 30 December 2026: a card must not promise what the page does not say).
export const TIME_LATER = "الميعاد بنأكده معاك";

export type TurnaroundDisplay = { text: string; preliminary: boolean };

// Owner-approved 2026-12-22: business cards 24-48h is a real promise.
const APPROVED_TURNAROUND: Record<string, string> = {
  "business-cards": "24–48 ساعة",
  "printing-business-cards": "24–48 ساعة",
};

/** Owner product text, then owner category text, then an approved time, then
 * the line that promises nothing. */
export function turnaroundFor(product: {
  categoryId: string;
  slug?: string;
  saleMode?: string;
  turnaroundText?: string;
}, category?: { turnaroundText?: string }): TurnaroundDisplay {
  const text = product.turnaroundText?.trim() || category?.turnaroundText?.trim() ||
    (product.slug && Object.hasOwn(APPROVED_TURNAROUND, product.slug) ? APPROVED_TURNAROUND[product.slug] : "");
  return text ? { text, preliminary: false } : { text: TIME_LATER, preliminary: true };
}
