// Client helper: record a WhatsApp order click — with every detail
// available at click time — in the dashboard without ever blocking or
// breaking the wa.me redirect. Fire-and-forget with keepalive so the
// request survives the new tab opening.
import type { ChoiceLine } from "@/components/options";
import { storedAttributionForLead } from "./attribution";

export interface WhatsAppLeadClick {
  origin: "product" | "cart" | "quote" | "floating" | "contact" | "home";
  productId?: string;
  productName?: string;
  choices?: string;
  quantity?: number;
  shownPrice?: number | string | null;
  preliminaryPrice?: boolean;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  destination?: string;
  governorate?: string;
  /** The code that worked in the cart. The server checks it again. */
  coupon?: string;
  notes?: string;
  orderRef?: string;
  /** The code already written in the message. */
  code?: string;
  /** The exact configured lines. The server prices them again and records
   * its own total, so the dashboard never depends on a browser number. */
  lines?: { key: string; packs?: number; line: ChoiceLine }[];
}

type AnalyticsWindow = Window & {
  dataLayer?: Record<string, unknown>[];
  gtag?: (...args: unknown[]) => void;
  fbq?: (...args: unknown[]) => void;
};

/** Conversion events ready for the owner's GA4/GTM/Meta IDs: fired on every
 * WhatsApp click, no-ops until the scripts load. No customer name/phone is
 * ever sent to analytics — product, price and source only. */
export function trackWhatsAppConversion(lead: WhatsAppLeadClick): void {
  try {
    const w = window as AnalyticsWindow;
    const value = lead.shownPrice === null || lead.shownPrice === undefined || lead.shownPrice === ""
      ? undefined : Number(lead.shownPrice);
    const params = {
      product_id: lead.productId ?? "",
      product_name: lead.productName ?? "",
      source: lead.origin,
      ...(lead.quantity ? { quantity: lead.quantity } : {}),
      ...(value !== undefined && Number.isFinite(value) && value > 0
        ? { value, currency: "EGP" } : {}),
      ...(lead.preliminaryPrice ? { preliminary_price: true } : {}),
    };
    w.dataLayer = w.dataLayer ?? [];
    w.dataLayer.push({ event: "whatsapp_click", ...params });
    w.gtag?.("event", "whatsapp_click", params);
    w.gtag?.("event", "generate_lead", params);
    w.fbq?.("track", "Lead", {
      content_name: params.product_name,
      content_category: params.source,
      ...(params.value ? { value: params.value, currency: "EGP" } : {}),
    });
  } catch {
    // Analytics must never break opening WhatsApp.
  }
}

export function recordWhatsAppClick(lead: WhatsAppLeadClick): void {
  trackWhatsAppConversion(lead);
  try {
    const price =
      lead.shownPrice === null || lead.shownPrice === undefined || lead.shownPrice === ""
        ? undefined
        : String(Math.round(Number(lead.shownPrice) * 100) / 100);
    const { source, referrer } = storedAttributionForLead();
    const payload = {
      origin: lead.origin,
      productId: lead.productId ?? "",
      productName: (lead.productName ?? "").slice(0, 300),
      choices: (lead.choices ?? "").slice(0, 4000),
      ...(lead.quantity ? { quantity: lead.quantity } : {}),
      ...(price && /^\d+(\.\d{1,2})?$/.test(price) ? { shownPrice: price } : {}),
      ...(lead.preliminaryPrice ? { preliminaryPrice: true } : {}),
      customerName: (lead.customerName ?? "").slice(0, 120),
      customerPhone: (lead.customerPhone ?? "").slice(0, 20),
      customerEmail: (lead.customerEmail ?? "").slice(0, 160),
      destination: (lead.destination ?? "").slice(0, 300),
      governorate: (lead.governorate ?? "").slice(0, 60),
      coupon: (lead.coupon ?? "").slice(0, 30),
      notes: (lead.notes ?? "").slice(0, 1000),
      ...(lead.lines?.length ? { lines: lead.lines } : {}),
      orderRef: (lead.orderRef ?? "").slice(0, 60),
      code: lead.code ?? "",
      source: (source ?? "").slice(0, 600),
      referrer: (referrer ?? "").slice(0, 200),
      page: window.location.pathname.slice(0, 200),
    };
    void fetch("/api/v1/whatsapp-leads", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Recording must never break opening WhatsApp.
  }
}
