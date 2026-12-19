import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { audit, mutate } from "./storage";

// WhatsApp order/lead recording: clicking «اطلب على واتساب» records the
// request in the dashboard BEFORE wa.me opens, so the owner sees every
// WhatsApp order attempt even if the customer never sends the message.
// Recording is best-effort on the client — WhatsApp opens regardless.

export type WhatsAppLeadStatus = "new" | "contacted" | "done";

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
  customerName?: string;
  customerPhone?: string;
  /** UTM / source ref captured on landing. */
  source?: string;
  page?: string;
}

const text = (max: number) => z.string().trim().max(max).optional().default("");
export const whatsappLeadInput = z.object({
  origin: z.enum(["product", "cart", "quote", "floating", "contact", "home"]),
  productId: text(70),
  productName: text(160),
  choices: text(500),
  quantity: z.number().int().positive().max(100000).optional(),
  shownPrice: z.string().regex(/^\d{1,8}(\.\d{1,2})?$/).optional(),
  preliminaryPrice: z.boolean().optional(),
  customerName: text(120),
  customerPhone: z.string().trim().max(20).optional().default(""),
  source: text(160),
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
    ...(input.source ? { source: input.source } : {}),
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
