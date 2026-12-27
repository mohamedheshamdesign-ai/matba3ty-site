import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { audit, mutate } from "./storage";

// WhatsApp order/lead recording: clicking «اطلب على واتساب» records the
// complete request in the dashboard BEFORE wa.me opens — customer name and
// phone from the order/quote form where present, product, choices,
// quantity, shown price, source/UTM/referrer, time and status — so the
// owner can follow up everything even if the customer never sends the
// message. A record proves the click, not that the message was sent.
// Recording is best-effort on the client — WhatsApp opens regardless.

/** Follow-up stages for a WhatsApp lead. A lead is an inquiry to follow
 * up, never an order or a sale, whatever stage it reaches. The original
 * values stay valid so stored records need no migration: "contacted"
 * reads «تم الرد» in the dashboard. */
export type WhatsAppLeadStatus =
  | "new"
  | "contacted"
  | "waiting_details"
  | "quote_created"
  | "done";

export const whatsappLeadStatuses = [
  "new",
  "contacted",
  "waiting_details",
  "quote_created",
  "done",
] as const;

export interface WhatsAppLead {
  id: string;
  createdAt: string;
  status: WhatsAppLeadStatus;
  /** Where the click happened: product / cart / quote / floating / contact. */
  origin: string;
  productId?: string;
  productName?: string;
  /** Plain-language choices summary, e.g. «100 جرام · وش وضهر». */
  choices?: string;
  quantity?: number;
  /** Price shown to the customer at click time (EGP), if any. */
  shownPrice?: string;
  preliminaryPrice?: boolean;
  /** From the order/quote form when the customer filled it in. Absent on a
   * bare click — then name/phone only appear inside WhatsApp itself. */
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  /** Delivery destination/address from the form, when present. */
  destination?: string;
  /** Customer notes carried with the request, when present. */
  notes?: string;
  /** Related order/quote number, when the click follows a saved request. */
  orderRef?: string;
  /** Full UTM source detail captured on landing. */
  source?: string;
  /** External referrer that brought the customer (origin + path). */
  referrer?: string;
  /** Browser path at the click. */
  page?: string;
}

const text = (max: number) => z.string().trim().transform((v) => v.slice(0, max)).optional().default("");
export const whatsappLeadInput = z.object({
  origin: z.enum(["product", "cart", "quote", "floating", "contact", "home"]),
  productId: text(70),
  productName: text(600),
  choices: text(4000),
  quantity: z.number().int().positive().max(1000000).optional(),
  shownPrice: z.string().regex(/^\d{1,8}(\.\d{1,2})?$/).optional(),
  preliminaryPrice: z.boolean().optional(),
  customerName: text(120),
  customerPhone: z.string().trim().max(20).optional().default(""),
  customerEmail: text(160),
  destination: text(300),
  notes: text(1000),
  orderRef: text(60),
  source: text(600),
  referrer: text(200),
  page: text(200),
});

export async function recordWhatsAppLead(raw: unknown): Promise<WhatsAppLead> {
  const input = whatsappLeadInput.parse(raw);
  const lead: WhatsAppLead = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    status: "new",
    origin: input.origin,
    ...(input.productId ? { productId: input.productId } : {}),
    ...(input.productName ? { productName: input.productName } : {}),
    ...(input.choices ? { choices: input.choices } : {}),
    ...(input.quantity ? { quantity: input.quantity } : {}),
    ...(input.shownPrice ? { shownPrice: input.shownPrice } : {}),
    ...(input.preliminaryPrice ? { preliminaryPrice: true } : {}),
    ...(input.customerName ? { customerName: input.customerName } : {}),
    ...(input.customerPhone ? { customerPhone: input.customerPhone } : {}),
    ...(input.customerEmail ? { customerEmail: input.customerEmail } : {}),
    ...(input.destination ? { destination: input.destination } : {}),
    ...(input.notes ? { notes: input.notes } : {}),
    ...(input.orderRef ? { orderRef: input.orderRef } : {}),
    ...(input.source ? { source: input.source } : {}),
    ...(input.referrer ? { referrer: input.referrer } : {}),
    ...(input.page ? { page: input.page } : {}),
  };
  await mutate((state) => {
    state.whatsappLeads = [...(state.whatsappLeads ?? []), lead].slice(-1000);
    audit(state, "whatsapp", "whatsapp.lead", lead.productName || lead.origin);
  });
  return lead;
}

export async function updateWhatsAppLeadStatus(
  actorName: string,
  id: string,
  status: WhatsAppLeadStatus,
): Promise<boolean> {
  let found = false;
  await mutate((state) => {
    const lead = (state.whatsappLeads ?? []).find((item) => item.id === id);
    if (!lead) return;
    lead.status = status;
    found = true;
    audit(state, actorName, "whatsapp.lead.status", `${id}:${status}`);
  });
  return found;
}
