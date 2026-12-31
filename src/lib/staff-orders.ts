import "server-only";
import Decimal from "decimal.js";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { sourceIds, sourceOfLead } from "./customer-source";
import { fixProductName } from "./display-text";
import { plainNumber } from "./number-input";
import { deliveryWays, designStates } from "./order-status";
import { isPrelaunch } from "./prelaunch";
import type { Staff } from "./schema";
import { digest, HttpError, sameHash } from "./security";
import { snapshotSummary } from "./customer-choices";
import { isOfferId } from "./offers";
import { audit, type Order, type State } from "./storage";
import type { Quotation } from "./quotations";
import type { WhatsAppLead } from "./whatsapp-leads";
import { ownsUpload } from "./orders";

// Orders and quotes the team writes down after agreeing with a customer. The
// agreed amount is the price: nothing here reads the catalogue price, and
// nothing here opens the customer's own checkout, which keeps its rules.

const keysOf = <T extends object>(value: T) => Object.keys(value) as [keyof T & string, ...(keyof T & string)[]];
const amount = z.string().transform(plainNumber)
  .pipe(z.string().regex(/^\d{1,8}(\.\d{1,2})?$/, "اكتب المبلغ بالأرقام."))
  .transform((value) => new Decimal(value).toString());
const phone = z.string().transform((value) => plainNumber(value).replace(/\D/g, "").replace(/^20(?=1)/, "0"))
  .pipe(z.string().regex(/^01[0125]\d{8}$/, "رقم الموبايل لازم يكون 11 رقم ويبدأ بـ 01."));
const person = {
  name: z.string().trim().min(2, "اكتب اسم العميل.").max(100),
  phone,
};
const item = {
  /** Empty for something that is not in the catalogue. */
  product: z.string().max(70).default(""),
  title: z.string().trim().max(120).default(""),
  /** An offer of many products writes all their specs in one line. */
  options: z.string().trim().max(4000).default(""),
  quantity: z.number().int().positive().max(10000000),
};

const orderInput = z.strictObject({
  key: z.uuid(),
  quote: z.strictObject({ number: z.string().max(32), version: z.int().positive() }).optional(),
  leadId: z.uuid().optional(),
  customer: z.strictObject({ ...person, address: z.string().trim().max(500).default("") }),
  governorate: z.string().trim().max(60).default(""),
  delivery: z.enum(keysOf(deliveryWays)),
  shipping: amount.default("0"),
  /** Taken off the print, from the code in the customer's own request. */
  discount: amount.default("0"),
  deposit: z.union([z.literal(""), amount]).default(""),
  due: z.union([z.literal(""), z.iso.date()]).default(""),
  design: z.enum(keysOf(designStates)),
  cameFrom: z.enum(sourceIds).optional(),
  notes: z.string().trim().max(1000).default(""),
  lines: z.array(z.strictObject({ ...item, price: amount, uploadId: z.uuid().optional() })).min(1).max(20),
});
const quoteInput = z.strictObject({
  key: z.uuid(),
  leadId: z.uuid().optional(),
  customer: z.strictObject(person),
  governorate: z.string().trim().min(2, "اختار المحافظة.").max(60),
  notes: z.string().trim().max(1000).default(""),
  /** What the customer was shown, as a start for the price. Never published by itself. */
  total: z.union([z.literal(""), amount]).default(""),
  lines: z.array(z.strictObject(item)).min(1).max(8),
});
export type StaffOrderInput = z.input<typeof orderInput>;
export type StaffQuoteInput = z.input<typeof quoteInput>;

const mine = <T extends { prelaunch?: true }>(record: T | undefined) =>
  record && (!isPrelaunch() || record.prelaunch === true) ? record : undefined;

function named(state: State, line: { product: string; title: string }) {
  // An offer is not a product: it is written down by its name and contents,
  // also when it ended before the customer answered.
  const asked = isOfferId(line.product) ? "" : line.product;
  const product = asked ? state.config.products.find((entry) => entry.id === asked) : undefined;
  if (asked && !product) throw new HttpError(400, "المنتج ده مش موجود. اختاره من جديد أو اكتبه بإيدك.");
  const title = line.title || (product ? fixProductName(product.name) : "");
  if (title.length < 2) throw new HttpError(400, "اكتب اسم كل بند.");
  return { product: product?.id ?? "", title };
}

/** The designs a customer uploaded with the press. An earlier order or a
 * declined quote may hold the same file: it stays theirs and is shown here too. */
const pressFiles = (state: State, presses: readonly WhatsAppLead[]) => {
  const files = presses.flatMap((press) => press.files ?? []);
  return files.filter(({ id, line }, index) =>
    files.findIndex((item) => item.id === id && item.line === line) === index &&
    state.uploads.some((file) => file.id === id && file.purpose === "design"));
};

function lead(state: State, id: string | undefined) {
  if (!id) return;
  const found = state.whatsappLeads?.find((entry) => entry.id === id);
  if (!found) throw new HttpError(404, "طلب الواتساب ده مش موجود.");
  return found;
}

/** The quote this press led to: opened from it by staff, or sent by the
 * customer on the site just before pressing. */
const quoteOf = (state: State, from: WhatsAppLead) =>
  mine(state.quotations?.find((quote) => quote.number === (from.quoteNumber ?? from.orderRef)));
const leadsOf = (state: State, number: string) =>
  (state.whatsappLeads ?? []).filter((entry) => entry.quoteNumber === number || entry.orderRef === number);

/** The sizes and words the customer accepted, as one line for the order. */
function quotedOptions(entry: Quotation["items"][number]) {
  return [
    snapshotSummary(entry.choices?.filter((choice) => !choice.quantity)),
    entry.width && entry.height ? `المقاس: ${entry.width / 10} × ${entry.height / 10} سم` : "",
    entry.notes,
  ].filter(Boolean).join(" · ").slice(0, 1500);
}
function technical(entry: Quotation["items"][number]) {
  return (entry.choices ?? []).map((choice) =>
    [choice.paperName, ...choice.finishing.map((finish) => finish.name)].filter(Boolean).join(" + "))
    .filter(Boolean).join(" · ");
}

function acceptedQuote(state: State, asked: { number: string; version: number }) {
  const quote = mine(state.quotations?.find((entry) => entry.number === asked.number));
  if (!quote) throw new HttpError(404, "عرض السعر مش موجود.");
  if (quote.orderNumber || state.orders.some((order) => order.sourceQuote?.number === quote.number))
    throw new HttpError(409, "العرض ده اتحوّل لطلب قبل كده. حدّث الصفحة وافتح الطلب المرتبط.");
  if (quote.status !== "accepted" || !quote.offer || quote.version !== asked.version)
    throw new HttpError(409, "العرض اتغيّر أو العميل لسه ما وافقش عليه. حدّث الصفحة وراجعه.");
  return quote;
}

export function createStaffOrder(state: State, raw: unknown, sessionHash: string, agent: Staff) {
  const input = orderInput.parse(raw);
  const checkoutHash = digest(JSON.stringify(input));
  const saved = state.orders.filter((order) => order.idempotencyKey === input.key);
  if (saved.length) {
    // The same press again after a cut connection finds its own order.
    if (saved.length !== 1 || saved[0].checkoutHash !== checkoutHash ||
        !saved[0].salesAgentIdHash || !sameHash(saved[0].salesAgentIdHash, digest(agent.id)))
      throw new HttpError(409, "الطلب ده اتسجّل قبل كده بتفاصيل تانية. راجع قائمة الطلبات.");
    return { id: saved[0].id, number: saved[0].number, total: saved[0].total, existing: true };
  }
  const { customer, delivery } = input;
  if (delivery !== "pickup" && customer.address.length < 10)
    throw new HttpError(400, "اكتب عنوان التسليم كامل، أو اختار إنه هيستلم من المطبعة.");
  const quote = input.quote && acceptedQuote(state, input.quote);
  const from = lead(state, input.leadId);
  if (from?.orderNumber) throw new HttpError(409, "طلب الواتساب ده اتسجّل كطلب قبل كده.");
  const open = from && !quote ? quoteOf(state, from) : undefined;
  if (open?.orderNumber) throw new HttpError(409, `العميل ده عنده طلب متسجّل بالفعل: ${open.orderNumber}. افتحه من جدول الطلبات.`);
  if (open && (open.status === "offered" || open.status === "accepted"))
    throw new HttpError(409, `العميل ده عنده عرض سعر ${open.number}. حوّل العرض نفسه لطلب، أو اسحبه الأول.`);
  const already = quote && leadsOf(state, quote.number).find((entry) => entry.orderNumber);
  if (already) throw new HttpError(409, `الشغل ده اتسجّل قبل كده في الطلب ${already.orderNumber}.`);
  if (quote && input.lines.length !== quote.items.length)
    throw new HttpError(400, "عدد البنود مش زي العرض المقبول.");

  // With an accepted quote only the prices of its own items are read, and
  // they must add up to exactly what the customer accepted.
  const lines = input.lines.map((line, index) => {
    const agreed = quote?.items[index];
    return agreed
      ? { product: agreed.product, title: agreed.title, quantity: agreed.quantity, price: line.price,
          options: quotedOptions(agreed), technical: technical(agreed), choices: agreed.choices ?? [] }
      : { ...named(state, line), quantity: line.quantity, price: line.price, options: line.options, technical: "", choices: [] };
  });
  if (delivery !== "paid" && new Decimal(input.shipping).gt(0))
    throw new HttpError(400, "مبلغ التوصيل بيتكتب بس لما العميل يدفعه في الطلب.");
  const subtotal = lines.reduce((sum, line) => sum.plus(line.price), new Decimal(0));
  if (quote && new Decimal(input.discount).gt(0)) throw new HttpError(400, "العرض المقبول مبلغه نهائي، ومفيش خصم فوقه.");
  if (new Decimal(input.discount).gt(0) && subtotal.lte(input.discount)) throw new HttpError(400, "الخصم لازم يكون أقل من سعر المطبوعات.");
  const total = subtotal.minus(input.discount).plus(input.shipping);
  if (total.lte(0)) throw new HttpError(400, "اكتب سعر الطلب.");
  if (quote) {
    const amounts = quote.offerAmounts;
    if (!total.eq(quote.offer!.total) || (amounts && (
      !new Decimal(amounts[lines.length]).eq(input.shipping) || lines.some((line, index) => !new Decimal(amounts[index]).eq(line.price)))))
      throw new HttpError(409, "المبالغ لازم تساوي العرض اللي العميل وافق عليه. لو السعر اتغيّر، ابعت له عرض جديد.");
  }
  const files = input.lines.flatMap((line) => line.uploadId ?? []);
  if (new Set(files).size !== files.length || files.some((file) => !ownsUpload(state, file, "design", sessionHash)))
    throw new HttpError(400, "ملف التصميم مستخدم أو انتهت جلسته. ارفعه من جديد أو سجّل الطلب من غيره.");
  const deposit = input.deposit && new Decimal(input.deposit).gt(0) ? input.deposit : "";
  if (deposit && total.lt(deposit)) throw new HttpError(400, "العربون أكبر من إجمالي الطلب.");

  // Files of the quote itself are already on its items.
  const quoted = new Set(quote ? quote.items.flatMap((item) => item.files) : []);
  const customerFiles = pressFiles(state, from ? [from] : quote ? leadsOf(state, quote.number) : [])
    .filter(({ id }) => !quoted.has(id));
  const token = randomBytes(32).toString("hex");
  const now = new Date().toISOString();
  const press = from ?? (quote && leadsOf(state, quote.number)[0]);
  const cameFrom = input.cameFrom ?? (press && sourceOfLead(press));
  const order: Order = {
    ...(cameFrom && { cameFrom }),
    // A design that came with the press arrived then. One the shop makes
    // itself has nothing to wait for.
    steps: {
      ...(press && { lead: press.createdAt }),
      ...(input.design !== "waiting" && { design: customerFiles.length && press ? press.createdAt : now }),
    },
    // Staff wrote it down, so it is a real order on the public shop as well.
    ...((isPrelaunch() || quote?.prelaunch) && { prelaunch: true as const, open: true as const }),
    ...(quote && { sourceQuote: { number: quote.number, version: quote.version } }),
    typedPrice: true,
    delivery,
    design: input.design,
    ...(deposit && { deposit }),
    ...(from && { leadId: from.id }),
    ...(customerFiles.length && { designFiles: customerFiles }),
    id: randomUUID(),
    number: `MT-${randomBytes(5).toString("hex").toUpperCase()}`,
    tokenHash: digest(token),
    sessionHash,
    idempotencyKey: input.key,
    checkoutHash,
    salesAgent: agent.name,
    salesAgentIdHash: digest(agent.id),
    customer: { name: customer.name, phone: customer.phone, email: "", address: customer.address },
    lines: lines.map((line, index) => ({
      productName: line.title,
      options: line.options,
      technicalOptions: line.technical,
      quantity: line.quantity,
      price: line.price,
      unitPrice: new Decimal(line.price).div(line.quantity).toDecimalPlaces(4).toString(),
      // Nobody has entered what it cost, so the profit stays unknown.
      cost: "0",
      profit: "0",
      selectedChoices: line.choices,
      snapshot: { typedPrice: true },
      input: {
        productId: line.product || "custom", sizeId: "custom", paperId: "custom", sides: 1 as const,
        finishingIds: [], quantity: line.quantity,
        selectedChoices: line.choices.map(({ groupId, valueId }) => ({ groupId, valueId })),
        ...(input.lines[index].uploadId && { uploadId: input.lines[index].uploadId }),
      },
    })),
    subtotal: subtotal.toString(),
    shipping: input.shipping,
    shippingName: input.governorate || quote?.destination.slice(0, 60) || (delivery === "pickup" ? "استلام من المطبعة" : ""),
    discount: input.discount,
    total: total.toString(),
    payment: "whatsapp",
    paymentVerified: false,
    ...((input.due || input.notes) && {
      job: { assignee: "", due: input.due, priority: "normal" as const, notes: input.notes, checked: false, version: 1 },
    }),
    status: "new",
    createdAt: now,
    history: [{ status: "new", date: now }],
  };
  state.orders.push(order);
  const linked = new Set([...files, ...customerFiles.map(({ id }) => id)]);
  state.uploads.forEach((file) => {
    if (linked.has(file.id) && !file.orderId && !file.quotationId) file.orderId = order.id;
  });
  if (quote) {
    quote.orderNumber = order.number;
    audit(state, agent.name, "quotation.converted", `${quote.number} ${order.number}`);
  }
  for (const origin of from ? [from] : quote ? leadsOf(state, quote.number) : []) {
    origin.status = "converted";
    origin.orderNumber = order.number;
  }
  audit(state, agent.name, "order.recorded", `${order.number} ${order.total}`);
  return { id: order.id, number: order.number, total: order.total, token, existing: false };
}

/** A quote staff open for a customer who asked on WhatsApp. It waits for its
 * price like any other; the customer sees it only through its private link. */
export function createStaffQuote(state: State, raw: unknown, agent: Staff) {
  const input = quoteInput.parse(raw);
  const queue = (state.quotations ??= []);
  const saved = queue.find((quote) => quote.key === input.key);
  if (saved) {
    if (!mine(saved) || saved.staffHash !== digest(JSON.stringify(input)))
      throw new HttpError(409, "العرض ده اتسجّل قبل كده بتفاصيل تانية. راجع قائمة العروض.");
    return { number: saved.number, existing: true };
  }
  const from = lead(state, input.leadId);
  if (from?.orderNumber) throw new HttpError(409, "طلب الواتساب ده اتسجّل كطلب قبل كده.");
  if (from && (quoteOf(state, from)?.status ?? "declined") !== "declined") throw new HttpError(409, "طلب الواتساب ده اتعمله عرض سعر قبل كده.");
  const lines = input.lines.map((line) => ({ ...named(state, line), options: line.options, quantity: line.quantity }));
  const customerFiles = pressFiles(state, from ? [from] : []);
  /** Three designs to an item, beside the product they came with. */
  const taken = new Set<string>();
  const filesOf = (index: number) => [...new Set(customerFiles
    .filter(({ line }) => (line === undefined || line >= lines.length ? 0 : line) === index)
    .map(({ id }) => id))].slice(0, 3).map((id) => { taken.add(id); return id; });
  const quote: Quotation = {
    ...(isPrelaunch() && { prelaunch: true as const }),
    key: input.key,
    staffHash: digest(JSON.stringify(input)),
    name: input.customer.name,
    phone: input.customer.phone,
    destination: input.governorate,
    items: lines.map((line, index) => ({
      product: line.product, title: line.title, quantity: line.quantity,
      notes: line.options, files: filesOf(index), selectedChoices: [], choices: [],
    })),
    number: `Q-${randomBytes(6).toString("hex").toUpperCase()}`,
    // Nobody holds these yet; a private link is made when staff ask for one.
    sessionHash: digest(randomBytes(32).toString("hex")),
    tokenHash: digest(randomBytes(32).toString("hex")),
    createdAt: new Date().toISOString(),
    status: "pending",
    version: 1,
    ...((input.total || input.notes) && {
      draft: { total: input.total, terms: input.notes, amounts: Array(lines.length + 1).fill(""), explain: false, version: 1,
        validUntil: "", leadTime: "", deposit: "" },
    }),
  };
  queue.push(quote);
  state.uploads.forEach((file) => {
    if (taken.has(file.id) && !file.orderId && !file.quotationId) file.quotationId = quote.number;
  });
  if (from) {
    from.status = "following";
    from.quoteNumber = quote.number;
  }
  audit(state, agent.name, "quotation.recorded", quote.number);
  return { number: quote.number, existing: false };
}

/** Whether the artwork is here yet, changed from the order's own page. */
export function setDesign(order: Order, raw: unknown) {
  if (["ready", "shipped", "delivered", "cancelled"].includes(order.status))
    throw new HttpError(409, "الطلب عدّى مرحلة التصميم.");
  order.design = z.enum(keysOf(designStates)).parse(raw);
  if (order.design !== "waiting") order.steps = { ...order.steps, design: order.steps?.design ?? new Date().toISOString() };
}

const linkInput = z.strictObject({
  kind: z.enum(["quote", "order"]), number: z.string().trim().toUpperCase().max(32),
  /** Close every link made before this one. */
  only: z.boolean().default(false),
});
/** A fresh private code for a customer who lost theirs, or never had one.
 * Only its hash is kept. The first code keeps working, and so do the last
 * five made here, unless staff ask for this one only: then every older code
 * stops, also those of the quote the order came from, because that quote's
 * link opens the order too. The customer's own device still opens both. */
export function freshPrivateCode(state: State, raw: unknown, agent: Staff) {
  const { kind, number, only } = linkInput.parse(raw);
  const record = kind === "quote"
    ? mine(state.quotations?.find((entry) => entry.number === number))
    : mine(state.orders.find((entry) => entry.number === number));
  if (!record) throw new HttpError(404, kind === "quote" ? "عرض السعر مش موجود." : "الطلب مش موجود.");
  const token = randomBytes(32).toString("hex");
  if (only) {
    record.tokenHash = digest(token);
    record.moreTokenHashes = [];
    const source = kind === "order" && state.quotations?.find((entry) => entry.orderNumber === number);
    if (source) {
      source.tokenHash = digest(randomBytes(32).toString("hex"));
      source.moreTokenHashes = [];
    }
  } else record.moreTokenHashes = [...(record.moreTokenHashes ?? []), digest(token)].slice(-5);
  audit(state, agent.name, "private-link.made", number);
  return { kind, number, token };
}
