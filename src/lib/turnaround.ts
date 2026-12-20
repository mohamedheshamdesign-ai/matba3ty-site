// Preliminary turnaround seeds (owner-directed 2026-12-20: «سيبلها مكان
// وحط أوقات من عندك وانا هظبط كل حاجه»). Displayed as «وقت تنفيذ مبدئي
// يُأكد على واتساب» until Mohamed sets his own text per product/category
// in the dashboard; a dashboard value always wins and is never overwritten
// by these seeds (same draft-seed protection as preliminary prices).
export const SEEDED_TURNAROUND: Record<string, string> = {
  cards: "2–3 أيام عمل",
  "flyers-brochures": "2–3 أيام عمل",
  "paper-notebooks": "3–5 أيام عمل",
  "stickers-vinyl": "2–3 أيام عمل",
  packaging: "5–7 أيام عمل",
  "large-format": "3–5 أيام عمل",
  promotional: "3–5 أيام عمل",
  "design-services": "يُأكد على واتساب حسب الشغل",
};

export type TurnaroundDisplay = { text: string; preliminary: boolean };

/** Resolve the turnaround line for a product: owner product text, then
 * owner category text, then the seeded category value (preliminary), then
 * quote/special work confirmed on WhatsApp. */
export function turnaroundFor(product: {
  categoryId: string;
  saleMode?: string;
  turnaroundText?: string;
}, category?: { turnaroundText?: string }): TurnaroundDisplay {
  const own = product.turnaroundText?.trim();
  if (own) return { text: own, preliminary: false };
  const categoryOwn = category?.turnaroundText?.trim();
  if (categoryOwn) return { text: categoryOwn, preliminary: false };
  const seeded = SEEDED_TURNAROUND[product.categoryId];
  if (seeded) return { text: seeded, preliminary: true };
  return { text: "يُأكد على واتساب حسب الشغل", preliminary: true };
}

export function turnaroundLabel(display: TurnaroundDisplay): string {
  return display.preliminary
    ? `وقت تنفيذ مبدئي: ${display.text} — يُأكد على واتساب`
    : `وقت التنفيذ: ${display.text}`;
}
