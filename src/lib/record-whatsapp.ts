// Client helper: record a WhatsApp order click in the dashboard without
// ever blocking or breaking the wa.me redirect. Fire-and-forget with
// keepalive so the request survives the new tab opening.
import { storedAttributionRef } from "./attribution";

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
}

export function recordWhatsAppClick(lead: WhatsAppLeadClick): void {
  try {
    const price =
      lead.shownPrice === null || lead.shownPrice === undefined || lead.shownPrice === ""
        ? undefined
        : String(Math.round(Number(lead.shownPrice) * 100) / 100);
    const payload = {
      origin: lead.origin,
      productId: lead.productId ?? "",
      productName: lead.productName ?? "",
      choices: lead.choices ?? "",
      ...(lead.quantity ? { quantity: lead.quantity } : {}),
      ...(price && /^\d+(\.\d{1,2})?$/.test(price) ? { shownPrice: price } : {}),
      ...(lead.preliminaryPrice ? { preliminaryPrice: true } : {}),
      customerName: lead.customerName ?? "",
      customerPhone: lead.customerPhone ?? "",
      source: storedAttributionRef() ?? "",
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
