// Conversion events (Phase 0 measurement): fire only when the owner has
// configured a real analytics ID via env (see components/analytics.tsx).
// With no IDs set this is a no-op — no fake IDs, no third-party calls.
const configured = Boolean(
  process.env.NEXT_PUBLIC_GTM_ID ||
    process.env.NEXT_PUBLIC_GA4_ID ||
    process.env.NEXT_PUBLIC_META_PIXEL_ID,
);

export type ConversionEvent =
  | "whatsapp_click"
  | "add_to_cart"
  | "cart_send"
  | "quote_submit"
  | "product_video_play"
  | "product_3d_open";

export function trackConversion(
  event: ConversionEvent,
  params: Record<string, string | number | undefined> = {},
): void {
  if (!configured || typeof window === "undefined") return;
  const clean = Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== undefined && value !== ""),
  );
  const w = window as unknown as {
    dataLayer?: Record<string, unknown>[];
    gtag?: (...args: unknown[]) => void;
    fbq?: (...args: unknown[]) => void;
  };
  w.dataLayer = w.dataLayer ?? [];
  w.dataLayer.push({ event, ...clean });
  w.gtag?.("event", event, clean);
  if (event === "add_to_cart") w.fbq?.("track", "AddToCart", clean);
  if (event === "cart_send" || event === "whatsapp_click")
    w.fbq?.("track", "Contact", clean);
  if (event === "quote_submit") w.fbq?.("track", "Lead", clean);
}
