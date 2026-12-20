// Client helper: record a WhatsApp order click — with every detail
// available at click time — in the dashboard without ever blocking or
// breaking the wa.me redirect. Fire-and-forget with keepalive so the
// request survives the new tab opening.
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
  notes?: string;
  orderRef?: string;
}

export function recordWhatsAppClick(lead: WhatsAppLeadClick): void {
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
      choices: (lead.choices ?? "").slice(0, 1000),
      ...(lead.quantity ? { quantity: lead.quantity } : {}),
      ...(price && /^\d+(\.\d{1,2})?$/.test(price) ? { shownPrice: price } : {}),
      ...(lead.preliminaryPrice ? { preliminaryPrice: true } : {}),
      customerName: (lead.customerName ?? "").slice(0, 120),
      customerPhone: (lead.customerPhone ?? "").slice(0, 20),
      customerEmail: (lead.customerEmail ?? "").slice(0, 160),
      destination: (lead.destination ?? "").slice(0, 300),
      notes: (lead.notes ?? "").slice(0, 1000),
      orderRef: (lead.orderRef ?? "").slice(0, 60),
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
