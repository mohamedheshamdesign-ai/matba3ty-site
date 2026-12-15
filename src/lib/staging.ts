// This public switch is fixed when the preview bundle is built. It carries no credentials.
export const isStaging = () => process.env.NEXT_PUBLIC_MATBA3TY_STAGING === "true";
export const stagingNotice = "STAGING ENVIRONMENT — DEMO ONLY — NO REAL PAYMENTS OR ORDERS.";
export const outcomes = ["pending", "success", "failed", "cancelled"] as const;
export type DemoOutcome = typeof outcomes[number];
type EventName = "product_viewed" | "search_performed" | "add_to_cart" | "begin_checkout" |
  "demo_order_created" | "quotation_submitted" | `demo_payment_${DemoOutcome}`;
export function debugEvent(name: EventName) {
  if (isStaging() && typeof window !== "undefined") console.info("[demo]", name);
}
export const outcomeLabels: Record<DemoOutcome, string> = {
  pending: "قيد الانتظار",
  success: "نجاح تجريبي",
  failed: "فشل تجريبي",
  cancelled: "إلغاء تجريبي",
};
