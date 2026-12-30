import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { audit, mutate, type State } from "./storage";
import { leadFinished, whatsappLeadStatuses, type WhatsAppLeadStatus } from "./lead-status";
import { orderCodePattern } from "./order-code";
import type { CustomerSource } from "./customer-source";
import type { ShopConfig, Staff } from "./schema";
import { currentStaff, HttpError, sameHash } from "./security";
import { cartSummary, type CouponAnswer, type DeliveryAnswer } from "./cart-summary";
import { linePricesInput, priceLines } from "./line-prices";

// WhatsApp order/lead recording: clicking «اطلب على واتساب» records the
// complete request in the dashboard BEFORE wa.me opens — customer name and
// phone from the order/quote form where present, product, choices,
// quantity, shown price, source/UTM/referrer, time and status — so the
// owner can follow up everything even if the customer never sends the
// message. A record proves the click, not that the message was sent.
// Recording is best-effort on the client — WhatsApp opens regardless.

export { whatsappLeadStatuses, type WhatsAppLeadStatus };

export type LeadFile = { id: string; name: string; line?: number };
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
  /** Total shown to the customer at click time (EGP), if any: the print,
   * less the code, plus the delivery when its fee is known. */
  shownPrice?: string;
  /** The print alone, kept when the total holds more than that. */
  printPrice?: string;
  coupon?: Pick<CouponAnswer, "code" | "discount">;
  shipping?: DeliveryAnswer;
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
  /** Each product on its own line, when more than one was asked for. */
  lines?: { name: string; options: string; quantity?: number; price?: string }[];
  /** Designs the customer uploaded with it; `line` is the product's place. */
  files?: LeadFile[];
  /** The message names an uploaded design that this record could not take. */
  filesMissing?: true;
  /** The code written in the customer's message. */
  code?: string;
  /** Another request carries the same code: match by details, not by code. */
  sameCode?: true;
  /** What staff made out of this press. */
  orderNumber?: string;
  quoteNumber?: string;
  /** Related order/quote number, when the click follows a saved request. */
  orderRef?: string;
  /** Full UTM source detail captured on landing. */
  source?: string;
  /** Written by staff when the link does not say it. */
  cameFrom?: CustomerSource;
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
  governorate: text(60),
  coupon: text(30),
  notes: text(1000),
  /** Configured lines; when present the server's own price is recorded. */
  lines: linePricesInput.shape.lines.optional(),
  files: z.array(z.object({ id: z.uuid(), line: z.number().int().min(0).max(19).optional() })).max(60).optional(),
  orderRef: text(60),
  code: z.union([z.literal(""), z.string().regex(orderCodePattern)]).optional().default(""),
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
  input: Pick<LeadInput, "lines" | "productName" | "choices" | "quantity"> & { governorate?: string; coupon?: string },
): Partial<Pick<WhatsAppLead, "productName" | "choices" | "quantity" | "shownPrice" | "printPrice" | "coupon" | "shipping" | "preliminaryPrice" | "lines">> {
  // A price nobody can check here is not written down as a price: staff
  // start the order from it.
  if (!input.lines?.length) return { shownPrice: undefined, preliminaryPrice: undefined };
  const lines = priceLines(config, input.lines);
  if (!lines.length || lines.some((line) => line.status === "unavailable" || line.status === "changed"))
    // The product changed under the customer: keep their words, but a price
    // the shop cannot reproduce is not recorded as a price.
    return { shownPrice: undefined, preliminaryPrice: undefined };
  const { subtotal, coupon, shipping, total } = cartSummary(config, lines.map((line) => line.price), input);
  const discount = coupon && !coupon.problem ? { code: coupon.code, discount: coupon.discount } : undefined;
  return {
    productName: lines.map((line) => line.name).join(" + "),
    choices: lines.length === 1
      ? lines[0].options
      : lines.map((line, index) =>
          `${index + 1}. ${line.name} — ${line.options} — الكمية ${line.quantity} — ${line.price ? `${line.price} جنيه` : "سعر بيتأكد"}`,
        ).join(" | "),
    // 100 cards and 50 bags are not «150» of anything.
    quantity: lines.length === 1 ? lines[0].quantity ?? undefined : undefined,
    lines: lines.length === 1 ? undefined : lines.map((line) => ({
      name: line.name ?? "", options: line.options ?? "", quantity: line.quantity ?? undefined, price: line.price ? String(line.price) : undefined,
    })),
    shownPrice: Number(subtotal) > 0 ? total : undefined,
    printPrice: discount || shipping ? subtotal : undefined,
    coupon: discount,
    shipping,
    preliminaryPrice: lines.some((line) => line.preliminary) || undefined,
  };
}

/** Keep every open lead: finished ones leave the list first. */
export function trimLeads(leads: WhatsAppLead[], limit = 1000): WhatsAppLead[] {
  let excess = leads.length - limit;
  if (excess <= 0) return leads;
  const kept = leads.filter((lead) => !leadFinished(lead.status) || excess-- <= 0);
  return kept.slice(-limit);
}

const request = (lead: WhatsAppLead) =>
  JSON.stringify([lead.origin, lead.productId, lead.productName, lead.choices, lead.quantity, lead.lines]);

/** Only files this same visitor uploaded. One may serve two products, or come
 * back with a repeated order. A name is read from the stored file, never from
 * the browser. */
function leadFiles(state: State, asked: LeadInput["files"], identity: string | undefined): LeadFile[] {
  if (!identity || !asked?.length) return [];
  return asked.flatMap(({ id, line }, index) => {
    const file = state.uploads.find((item) => item.id === id);
    if (!file || file.purpose !== "design" || !sameHash(file.sessionHash, identity) ||
      asked.findIndex((item) => item.id === id && item.line === line) !== index) return [];
    return [{ id, name: file.name, ...(line !== undefined && { line }) }];
  });
}

const mergeFiles = (old: LeadFile[] = [], fresh: LeadFile[]) =>
  [...old, ...fresh.filter((file) => !old.some((item) => item.id === file.id))].slice(-60);

/** A design that arrives after staff wrote the order down still reaches it. */
function addToOrder(state: State, number: string | undefined, files: LeadFile[]) {
  const order = number ? state.orders.find((item) => item.number === number) : undefined;
  if (!order || !files.length || ["delivered", "cancelled"].includes(order.status)) return;
  order.designFiles = mergeFiles(order.designFiles, files);
  for (const upload of state.uploads)
    if (files.some((file) => file.id === upload.id) && !upload.orderId && !upload.quotationId) upload.orderId = order.id;
}

/** Writes one press down. The same request pressed again carries the same
 * code, so it completes its first record instead of adding another. */
export function saveLead(state: State, input: LeadInput, identity?: string): WhatsAppLead {
  const files = leadFiles(state, input.files, identity);
  const filesMissing = (input.files ?? []).some(({ id }) => !files.some((file) => file.id === id));
  const known = {
    productId: input.productId, productName: input.productName, choices: input.choices,
    quantity: (input.lines?.length ?? 0) > 1 ? undefined : input.quantity,
    shownPrice: input.shownPrice, preliminaryPrice: input.preliminaryPrice, customerName: input.customerName,
    customerPhone: input.customerPhone, customerEmail: input.customerEmail, destination: input.destination,
    notes: input.notes, orderRef: input.orderRef, code: input.code, source: input.source,
    referrer: input.referrer, page: input.page, ...verifiedLeadLines(state.config, input),
  };
  const lead: WhatsAppLead = {
    id: randomUUID(), createdAt: new Date().toISOString(), status: "new", origin: input.origin,
    ...Object.fromEntries(Object.entries(known).filter(([, value]) => value)),
    ...(files.length && { files }),
    ...(filesMissing && { filesMissing }),
  };
  const leads = state.whatsappLeads ?? [];
  const sharing = lead.code ? leads.filter((item) => item.code === lead.code) : [];
  const same = sharing.find((item) => request(item) === request(lead));
  if (same) {
    const { customerName, customerPhone, customerEmail, destination, notes } = lead;
    Object.assign(same, Object.fromEntries(
      Object.entries({ customerName, customerPhone, customerEmail, destination, notes }).filter(([, value]) => value)));
    // Once staff closed it or made something of it, its amounts and files are
    // what they worked from. A later press adds a design and moves nothing.
    const settled = leadFinished(same.status) || same.orderNumber || same.quoteNumber;
    // Before that the files follow the message: a design the customer swapped
    // or took out must not be the one that gets printed.
    const now = settled || filesMissing ? mergeFiles(same.files, files) : files;
    if (now.length) same.files = now; else delete same.files;
    if (filesMissing) same.filesMissing = true; else if (!settled) delete same.filesMissing;
    if (settled) { addToOrder(state, same.orderNumber, files); return same; }
    // A code or a governorate added since the first press changed the total
    // in the message, so the record follows the message.
    for (const key of ["shownPrice", "printPrice", "coupon", "shipping", "preliminaryPrice"] as const)
      if (lead[key]) Object.assign(same, { [key]: lead[key] });
      else delete same[key];
    return same;
  }
  // Two different requests on one code: say so on both, and keep both.
  for (const item of sharing) item.sameCode = lead.sameCode = true;
  state.whatsappLeads = trimLeads([...leads, lead]);
  return lead;
}

export async function recordWhatsAppLead(raw: unknown, identity?: string): Promise<WhatsAppLead> {
  const input = whatsappLeadInput.parse(raw);
  // The lead is its own dated record. It stays out of the staff audit log,
  // which customer clicks would otherwise push out of its 500 entries.
  return mutate((state) => structuredClone(saveLead(state, input, identity)));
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

export async function setLeadSource(actor: Staff, id: string, cameFrom: CustomerSource): Promise<void> {
  await mutate((state) => {
    const person = currentStaff(state.staff, actor, "leads", state.authChanges);
    const lead = (state.whatsappLeads ?? []).find((item) => item.id === id);
    if (!lead) throw new HttpError(404, "طلب الواتساب ده مش موجود.");
    lead.cameFrom = cameFrom;
    audit(state, person.name, "whatsapp.lead.source", `${id}:${cameFrom}`);
  });
}
