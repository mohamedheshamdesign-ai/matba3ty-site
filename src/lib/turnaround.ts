// Preliminary turnaround seeds (owner-directed 2026-12-20: «سيبلها مكان
// وحط أوقات من عندك وانا هظبط كل حاجه»). Displayed as «وقت تنفيذ مبدئي
// يُؤكد على واتساب» until Mohamed sets his own text per product/category
// in the dashboard; a dashboard value always wins and is never overwritten
// by these seeds (same draft-seed protection as preliminary prices).
export const SEEDED_TURNAROUND: Record<string, string> = {
  cards: "24–48 ساعة",
  "flyers-brochures": "2–3 أيام عمل",
  "paper-notebooks": "3–5 أيام عمل",
  "stickers-vinyl": "2–3 أيام عمل",
  packaging: "5–7 أيام عمل",
  "large-format": "3–5 أيام عمل",
  promotional: "3–5 أيام عمل",
  "design-services": "يُؤكد على واتساب حسب الشغل",
};

export type TurnaroundDisplay = { text: string; preliminary: boolean };

/** Resolve the turnaround line for a product: owner product text, then
 * owner category text, then the seeded category value (preliminary), then
 * quote/special work confirmed on WhatsApp. */
// Owner-approved 2026-12-22: business cards 24-48h is a real promise.
// Flyer turnaround was never approved, so flyers confirm on WhatsApp
// instead of showing the seeded category estimate as their own.
const APPROVED_TURNAROUND: Record<string, string> = {
  "business-cards": "24–48 ساعة",
  "printing-business-cards": "24–48 ساعة",
};
const CONFIRM_ON_WHATSAPP = new Set(["flyers", "printing-flyers"]);

export function turnaroundFor(product: {
  categoryId: string;
  slug?: string;
  saleMode?: string;
  turnaroundText?: string;
}, category?: { turnaroundText?: string }): TurnaroundDisplay {
  const own = product.turnaroundText?.trim();
  if (own) return { text: own, preliminary: false };
  const categoryOwn = category?.turnaroundText?.trim();
  if (categoryOwn) return { text: categoryOwn, preliminary: false };
  const approved = product.slug ? APPROVED_TURNAROUND[product.slug] : undefined;
  if (approved) return { text: approved, preliminary: false };
  if (product.slug && CONFIRM_ON_WHATSAPP.has(product.slug))
    return { text: "يُؤكد على واتساب حسب الشغل", preliminary: true };
  const seeded = SEEDED_TURNAROUND[product.categoryId];
  if (seeded) return { text: seeded, preliminary: true };
  return { text: "يُؤكد على واتساب حسب الشغل", preliminary: true };
}

export function turnaroundLabel(display: TurnaroundDisplay): string {
  if (!display.preliminary) return `وقت التنفيذ: ${display.text}`;
  // Flyers/design already say «يُؤكد على واتساب حسب الشغل» — never repeat it.
  return display.text.includes("يُؤكد على واتساب")
    ? `وقت التنفيذ ${display.text}`
    : `وقت تنفيذ مبدئي: ${display.text} — يُؤكد على واتساب`;
}
