// This public switch is fixed when the preview bundle is built. It carries no credentials.
export const isStaging = () => process.env.NEXT_PUBLIC_MATBA3TY_STAGING === "true";
export function stagingOrigin(environment: Record<string, string | undefined> = process.env) {
  const hostedByVercel = environment.VERCEL !== undefined || environment.VERCEL_ENV !== undefined;
  if (hostedByVercel) {
    const hostname = environment.VERCEL_URL ?? "";
    if (environment.VERCEL !== "1" || environment.VERCEL_ENV !== "preview" ||
        !/^matba3ty-site-[a-z0-9-]+\.vercel\.app$/.test(hostname)) return "";
    return `https://${hostname}`;
  }
  return environment.SITE_URL ?? "";
}
export { stagingNotice } from "./staging-access";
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
