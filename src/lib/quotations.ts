import "server-only";
import { isShown } from "./product-visibility";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import Decimal from "decimal.js";
import { egp } from "./client";
import { audit, requireCustomerRequests, type State } from "./storage";
import { fixProductName } from "./display-text";
import { digest, holdsCode, HttpError, sameHash } from "./security";
import { dayPassed } from "./books";
import { quotePromise } from "./job-management";
import { isPrelaunch } from "./prelaunch";
import { selectedChoiceSchema } from "./schema";
import {
  resolveCustomerChoices,
  resolveSelectedChoices,
  snapshotSelectedChoices,
  snapshotSummary,
  type SelectedChoiceSnapshot,
} from "./customer-choices";

const length = z.number().positive().max(100000).optional();
const requestSchema = z.object({
  key: z.uuid(),
  name: z.string().trim().min(2).max(100),
  phone: z.string().regex(/^01[0125]\d{8}$/),
  // Governorate-level only before pricing; full address is collected on
  // WhatsApp after the quote is accepted.
  destination: z.string().trim().min(2).max(200),
  items: z
    .array(
      z
        .object({
          product: z.string().max(70),
          quantity: z.number().int().positive().max(10000000),
          width: length,
          height: length,
          notes: z.string().trim().max(1000),
          selectedChoices: z.array(selectedChoiceSchema).max(12).default([]),
          files: z.array(z.uuid()).max(3),
        })
        .refine(
          (i) =>
            Boolean(i.width) === Boolean(i.height) && (i.product || i.notes),
        ),
    )
    .min(1)
    .max(8),
});
export const lookup = z.object({
  number: z.string().trim().toUpperCase().max(32),
  token: z.string().max(64).default(""),
});
const responseSchema = z.object({
  amounts:z.array(z.string().regex(/^\d{1,8}(\.\d{1,2})?$/)).max(9).optional(),
  draftVersion: z.number().int().nonnegative().default(0),
  number: z.string().max(32),
  version: z.number().int().positive(),
  message: z.string().trim().min(3).max(1000),
  ...quotePromise,
  total: z
    .string()
    .regex(/^\d{1,8}(\.\d{1,2})?$/)
    .refine((v) => /[1-9]/.test(v)),
});
type Offer = { total: string; message: string; validUntil?: string; leadTime?: string; deposit?: string };
export type Quotation = Omit<z.infer<typeof requestSchema>, "items"> & {
  prelaunch?: true;
  draft?: import("./job-management").OfferDraft;
  items: (Omit<z.infer<typeof requestSchema>["items"][number], "selectedChoices"> & {
    // Optional in the type for quotations saved before choices existed.
    selectedChoices?: { groupId: string; valueId: string }[];
    title: string;
    /** Customer labels plus technical mapping, frozen at request time. */
    choices?: SelectedChoiceSnapshot[];
  })[];
  number: string;
  createdAt: string;
  sessionHash: string;
  tokenHash: string;
  version: number;
  status: "pending" | "offered" | "accepted" | "declined";
  offer?: Offer;
  /** The terms as staff wrote them, before the breakdown is added. */
  offerTerms?: string;
  /** Offers staff took back, oldest first. */
  earlierOffers?: (Offer & { until: string; status: "offered" | "declined"; amounts?: string[] })[];
  /** Hashes of private codes given after the first one. */
  moreTokenHashes?: string[];
  /** Written down by staff, so a repeated press finds the same quote. */
  staffHash?: string;
  // Keep item amounts in brief order, then freight, outside the shared offer view.
  offerAmounts?: string[];
  orderNumber?: string;
};

export function customerView(q: Quotation) {
  return {
    prelaunch: q.prelaunch,
    number: q.number,
    status: q.status,
    version: q.version,
    createdAt: q.createdAt,
    offer: q.offer,
    destination: q.destination,
    items: q.items.map(({ title, quantity, width, height, notes, files, choices }) => ({
      title,
      quantity,
      width,
      height,
      notes,
      fileCount: files.length,
      // Customer language only; technical mapping stays in the staff view.
      selectedChoices: (choices ?? []).map(
        ({ groupId, groupName, valueId, valueLabel }) => ({
          groupId,
          groupName,
          valueId,
          valueLabel,
        }),
      ),
      // The quantity the customer typed is the one that counts.
      choicesSummary: snapshotSummary(choices?.filter((choice) => !choice.quantity)),
    })),
  };
}
export function staffView(q: Quotation) {
  const summary = customerView(q);
  return {
    ...summary,
    orderNumber: q.orderNumber,
    draft: q.draft,
    offerAmounts: q.offerAmounts,
    earlierOffers: (q.earlierOffers ?? []).map(({ total, until, status }) => ({ total, until, status })),
    name: q.name,
    phone: q.phone,
    items: summary.items.map((item, n) => ({
      ...item,
      product: q.items[n].product,
      files: q.items[n].files,
      choices: q.items[n].choices ?? [],
    })),
  };
}
export function requestQuote(state: State, raw: unknown, identity: string) {
  const input = requestSchema.parse(raw);
  const queue = (state.quotations ??= []);
  const existing = queue.find((q) => q.key === input.key);
  if (existing) {
    if ((isPrelaunch() && !existing.prelaunch) || !sameHash(existing.sessionHash, identity))
      throw new HttpError(409, "تعذّر تأكيد الطلب. راجع طلبات التسعير من المتصفح الأصلي قبل إرسال طلب جديد.");
    const original = requestSchema.parse(existing);
    if (JSON.stringify(original) !== JSON.stringify(input))
      throw new HttpError(
        409,
        "استلمنا النسخة الأولى. راجع عروضك قبل إرسال طلب جديد.",
      );
    return customerView(existing);
  }
  try { requireCustomerRequests(state); }
  catch { throw new HttpError(503, "استقبال طلبات عروض الأسعار غير متاح مؤقتًا."); }
  const items = input.items.map((item) => {
    const product = state.config.products.find(
      (p) => p.id === item.product && isShown(p),
    );
    if (item.product && !product)
      throw new HttpError(400, "راجع المنتج أو اختار طلب مخصص.");
    if (!product && item.selectedChoices.length)
      throw new HttpError(400, "راجع اختيارات المنتج وحاول تاني.");
    let choices: SelectedChoiceSnapshot[] = [];
    if (product) {
      try {
        choices = snapshotSelectedChoices(
          state.config,
          resolveSelectedChoices(
            resolveCustomerChoices(state.config, product),
            item.selectedChoices,
          ),
        );
      } catch {
        throw new HttpError(400, "راجع اختيارات المنتج وحاول تاني.");
      }
    }
    return { ...item, title: product ? fixProductName(product.name) : "طلب مخصص", choices };
  });
  const ids = items.flatMap((item) => item.files);
  const uploads = state.uploads.filter(
    (f) =>
      ids.includes(f.id) &&
      f.purpose === "design" &&
      sameHash(f.sessionHash, identity) &&
      !f.orderId &&
      !f.quotationId,
  );
  if (uploads.length !== ids.length)
    throw new HttpError(
      409,
      "ملف مكرر أو مستخدم. احذفه من العرض وارفعه من جديد.",
    );
  const token = randomBytes(32).toString("hex");
  const quote: Quotation = {
    ...(isPrelaunch() && {prelaunch: true as const}),
    ...input,
    items,
    number: `Q-${randomBytes(6).toString("hex").toUpperCase()}`,
    sessionHash: identity,
    tokenHash: digest(token),
    createdAt: new Date().toISOString(),
    status: "pending",
    version: 1,
  };
  uploads.forEach((f) => {
    f.quotationId = quote.number;
  });
  queue.push(quote);
  audit(state, "guest", "quotation.created", quote.number);
  return { ...customerView(quote), token };
}
export function findQuote(state: State, raw: unknown, identity: string) {
  const { number, token } = lookup.parse(raw);
  const q = state.quotations?.find(
    (q) =>
      q.number === number &&
      (!isPrelaunch() || q.prelaunch === true) &&
      (sameHash(q.sessionHash, identity) ||
        holdsCode(q, token)),
  );
  if (!q) throw new HttpError(404, "راجع رقم عرض السعر والرمز الخاص بيك.");
  return q;
}
export function offerQuote(state: State, raw: unknown, actor: string) {
  const { number, version, message, total, draftVersion, amounts, validUntil, leadTime, deposit } = responseSchema.parse(raw);
  const q = state.quotations?.find((q) => q.number === number && (!isPrelaunch() || q.prelaunch === true));
  if (!q || q.version !== version || q.status !== "pending" || (q.draft?.version ?? 0) !== draftVersion)
    throw new HttpError(409, "حدّث عروض الأسعار وراجع الحالة.");
  if (dayPassed(validUntil)) throw new HttpError(400, "تاريخ انتهاء العرض عدّى. اختار يوم جاي.");
  if (deposit && new Decimal(deposit).gt(total)) throw new HttpError(400, "العربون أكبر من إجمالي العرض.");
  let terms=message;
  if(amounts){
    if(amounts.length!==q.items.length+1 || !amounts.reduce((sum,value)=>sum.plus(value),new Decimal(0)).eq(total))
      throw new HttpError(400,"راجع مجموع البنود والتسليم.");
    terms += "\n\n"+amounts.map((value,index)=>{
      const item=q.items[index];
      const label=item?`البند ${index+1} (الكمية ${item.quantity})`:"التسليم";
      return `${label} — ${egp(value)}`;
    }).join("\n");
    if(terms.length>1000)throw new HttpError(400,"اختصر النص قبل النشر.");
  }
  q.offer = { message: terms, total, ...(validUntil && { validUntil }), ...(leadTime && { leadTime }), ...(Number(deposit) > 0 && { deposit }) };
  q.offerTerms = message;
  if (amounts) q.offerAmounts = amounts;
  else delete q.offerAmounts;
  delete q.draft;
  q.status = "offered";
  q.version++;
  audit(state, actor, "quotation.offered", number);
  return staffView(q);
}
/** Takes an offer back so a corrected one can be sent. What the customer had
 * been offered stays on the record; an accepted offer is never taken back. */
export function withdrawQuote(state: State, raw: unknown, actor: string) {
  const input = z.object({ number: z.string().max(32), version: z.int().positive() }).parse(raw);
  const q = state.quotations?.find((q) => q.number === input.number && (!isPrelaunch() || q.prelaunch === true));
  if (!q?.offer || q.version !== input.version || (q.status !== "offered" && q.status !== "declined"))
    throw new HttpError(409, "العرض اتغيّر. حدّث الصفحة وراجع حالته.");
  const { offer, offerAmounts: amounts, offerTerms } = q;
  q.earlierOffers = [...(q.earlierOffers ?? []), { ...offer, until: new Date().toISOString(), status: q.status, ...(amounts && { amounts }) }].slice(-10);
  // The next offer starts from this one. An older offer keeps its breakdown
  // inside the text, so it is not switched on a second time.
  q.draft = {
    total: offer.total, terms: offerTerms ?? offer.message, amounts: amounts ?? Array(q.items.length + 1).fill(""),
    explain: !!amounts && offerTerms !== undefined, version: 1,
    validUntil: dayPassed(offer.validUntil) ? "" : offer.validUntil ?? "", leadTime: offer.leadTime ?? "", deposit: offer.deposit ?? "",
  };
  delete q.offer; delete q.offerAmounts; delete q.offerTerms;
  q.status = "pending";
  q.version++;
  audit(state, actor, "quotation.withdrawn", q.number);
  return staffView(q);
}
export function decideQuote(state: State, raw: unknown, identity: string) {
  const input = lookup
    .extend({
      version: z.number().int(),
      decision: z.enum(["accepted", "declined"]),
    })
    .parse(raw);
  const q = findQuote(state, input, identity);
  if (q.status !== "offered" || q.version !== input.version)
    throw new HttpError(409, "افتح آخر نسخة من العرض الأول.");
  if (input.decision === "accepted" && dayPassed(q.offer?.validUntil))
    throw new HttpError(409, "مدة العرض انتهت. كلّمنا على واتساب وهنبعتلك عرض محدّث.");
  q.status = input.decision;
  q.version++;
  audit(state, "guest", `quotation.${q.status}`, q.number);
  return customerView(q);
}
