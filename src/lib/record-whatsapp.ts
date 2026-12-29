// Client helper: record a WhatsApp order click — with every detail
// available at click time — in the dashboard without ever blocking or
// breaking the wa.me redirect. Fire-and-forget with keepalive so the
// request survives the new tab opening.
import type { ChoiceLine } from "@/components/options";
import { storedAttributionForLead } from "./attribution";
import { serverHint, track } from "./tracking/track";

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
  /** Uploaded designs, and which line each one belongs to. */
  files?: { id: string; line?: number }[];
  /** The exact configured lines. The server prices them again and records
   * its own total, so the dashboard never depends on a browser number. */
  lines?: { key: string; packs?: number; line: ChoiceLine }[];
}

/** An order written in the message is a lead, also when its price is still to
 * be confirmed. Anything else, such as «عندي استفسار», «مواصفات مختلفة» or a
 * follow-up on a sent request, is a question. The server asks
 * the same thing, so one press is one conversion, never both. */
export const isOrderPress = (lead: { origin: string; orderRef?: string; lines?: unknown[]; choices?: string; productId?: string }) =>
  !lead.orderRef && (Boolean(lead.lines?.length) || (lead.origin === "quote" && Boolean(lead.choices || lead.productId)) || (lead.origin === "product" && Boolean(lead.choices)));

/** Tells the ad platforms, when the visitor agreed. No name, phone or note is
 * ever given to them here. The same order pressed again is the same lead: the
 * shop keeps one record of it, so the platforms count one too. */
function measure(lead: WhatsAppLeadClick): string | undefined {
  const order = isOrderPress(lead), value = Number(lead.shownPrice ?? 0);
  const ids = lead.lines?.map(({ line }) => line.productId) ?? (lead.productId ? [lead.productId] : []);
  return track(order ? "lead" : "contact", order ? {
    items: ids.map((id) => ({ id, quantity: 1 })), source: lead.origin,
    value: value > 0 ? value : undefined, preliminary: lead.preliminaryPrice || undefined,
  } : { source: lead.origin, items: ids.map((id) => ({ id, quantity: 1 })) }, { once: order ? lead.code : undefined });
}

export function recordWhatsAppClick(lead: WhatsAppLeadClick): void {
  try {
    const eventId = measure(lead);
    void sendLead(lead, serverHint(eventId)).catch(() => undefined);
  } catch {
    // Recording must never break opening WhatsApp.
  }
}

/** A design uploaded, swapped or taken out after the order button was pressed
 * joins the same record. It is not another press, so nothing is measured. */
export async function recordLateDesign(lead: WhatsAppLeadClick): Promise<boolean> {
  try {
    return (await sendLead(lead)).ok;
  } catch {
    return false;
  }
}

function sendLead(lead: WhatsAppLeadClick, tracking?: ReturnType<typeof serverHint>): Promise<Response> {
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
    ...(lead.files?.length ? { files: lead.files } : {}),
    orderRef: (lead.orderRef ?? "").slice(0, 60),
    code: lead.code ?? "",
    source: (source ?? "").slice(0, 600),
    referrer: (referrer ?? "").slice(0, 200),
    page: window.location.pathname.slice(0, 200),
    tracking,
  };
  return fetch("/api/v1/whatsapp-leads", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    keepalive: true,
  });
}
