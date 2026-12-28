import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { audit, mutate } from "./storage";
import type { ShopConfig, Staff } from "./schema";
import { currentStaff, HttpError } from "./security";
import { linePricesInput, priceLines } from "./line-prices";
import { addMoney } from "./money";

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
  /** Configured lines; when present the server's own price is recorded. */
  lines: linePricesInput.shape.lines.optional(),
  orderRef: text(60),
  source: text(600),
  referrer: text(200),
  page: text(200),
});

type LeadInput = z.infer<typeof whatsappLeadInput>;

/** Replace browser-reported product text and price with what the shop's own
 * data says for the same lines. Lines without a current price are named as
 * such and never counted in the total. */
export function verifiedLeadLines(
  config: ShopConfig,
  input: Pick<LeadInput, "lines" | "productName" | "choices" | "quantity">,
): Partial<Pick<WhatsAppLead, "productName" | "choices" | "quantity" | "shownPrice" | "preliminaryPrice">> {
  const lines = input.lines?.length ? priceLines(config, input.lines) : [];
  if (!lines.length || lines.some((line) => line.status === "unavailable" || line.status === "changed"))
    // The product changed under the customer: keep their words, but a price
    // the shop cannot reproduce is not recorded as a price.
    return lines.length ? { shownPrice: undefined, preliminaryPrice: undefined } : {};
  const total = addMoney(...lines.map((line) => line.price ?? 0)) ?? 0;
  return {
    productName: lines.map((line) => line.name).join(" + "),
    choices: lines.length === 1
      ? lines[0].options
      : lines.map((line, index) =>
          `${index + 1}. ${line.name} — ${line.options} — الكمية ${line.quantity} — ${line.price ? `${line.price} جنيه` : "سعر بيتأكد"}`,
        ).join(" | "),
    quantity: lines.reduce((sum, line) => sum + (line.quantity ?? 0), 0),
    shownPrice: total > 0 ? String(total) : undefined,
    preliminaryPrice: lines.some((line) => line.preliminary) || undefined,
  };
}

/** Keep every open lead: finished ones leave the list first. */
export function trimLeads(leads: WhatsAppLead[], limit = 1000): WhatsAppLead[] {
  let excess = leads.length - limit;
  if (excess <= 0) return leads;
  const kept = leads.filter((lead) => lead.status !== "done" || excess-- <= 0);
  return kept.slice(-limit);
}

export async function recordWhatsAppLead(raw: unknown): Promise<WhatsAppLead> {
  const input = whatsappLeadInput.parse(raw);
  let lead: WhatsAppLead = {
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
    // The lead is its own dated record. It stays out of the staff audit log,
    // which customer clicks would otherwise push out of its 500 entries.
    lead = JSON.parse(JSON.stringify({ ...lead, ...verifiedLeadLines(state.config, input) }));
    state.whatsappLeads = trimLeads([...(state.whatsappLeads ?? []), lead]);
  });
  return lead;
}

export async function updateWhatsAppLeadStatus(
  actor: Staff,
  id: string,
  status: WhatsAppLeadStatus,
): Promise<void> {
  await mutate((state) => {
    const person = currentStaff(state.staff, actor, "leads", state.authChanges);
    const lead = (state.whatsappLeads ?? []).find((item) => item.id === id);
    if (!lead) throw new HttpError(404, "طلب الواتساب ده مش موجود.");
    lead.status = status;
    audit(state, person.name, "whatsapp.lead.status", `${id}:${status}`);
  });
}
