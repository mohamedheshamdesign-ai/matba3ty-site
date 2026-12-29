import "server-only";
import { z } from "zod";
import { HttpError } from "./security";
import { audit, type State } from "./storage";
import { isPrelaunch, reviewOnly } from "./prelaunch";

const version = z.int().min(0).max(Number.MAX_SAFE_INTEGER - 1);
const reference = z.string().trim().toUpperCase().min(1).max(32);
const amount = z.string().regex(/^(?:\d{1,8}(?:\.\d{1,2})?)?$/);

/** What an offer may promise besides its price. */
export const quotePromise = {
  validUntil: z.union([z.literal(""), z.iso.date()]).default(""),
  leadTime: z.string().trim().max(80).default(""),
  deposit: amount.default(""),
};
const jobSchema = z.strictObject({
  assignee: z.string().trim().max(120),
  due: z.union([z.literal(""), z.iso.date()]).default(""),
  priority: z.enum(["normal", "urgent"]),
  notes: z.string().max(1000),
  checked: z.boolean(),
  items: z.array(z.enum(['waiting','printing','checking','finished'])).min(2).max(20).optional(),
  version,
});
const draftSchema = z.strictObject({
  total: amount.refine((value) => value === "" || /[1-9]/.test(value)),
  terms: z.string().max(1000),
  amounts: z.array(amount).max(9),
  explain: z.boolean(),
  ...quotePromise,
  version,
});
export type Job = z.infer<typeof jobSchema>;
type Promised = keyof typeof quotePromise;
type FullDraft = z.infer<typeof draftSchema>;
/** Drafts saved before offers had a date, a lead time and a deposit lack them. */
export type OfferDraft = Omit<FullDraft, Promised> & Partial<Pick<FullDraft, Promised>>;

const updateSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("job"), number: reference, value: jobSchema }),
  z.strictObject({
    kind: z.literal("draft"),
    number: reference,
    value: draftSchema,
  }),
]);

function nextVersion(current: Job | OfferDraft | undefined, expected: number) {
  if ((current?.version ?? 0) !== expected)
    throw new HttpError(409, "البيانات اتغيّرت. حدّث القائمة وراجع تعديلاتك.");
  return expected + 1;
}

export function saveJob(state: State, raw: unknown, actor: string) {
  const input = updateSchema.parse(raw);
  if (input.kind === "job") {
    const order = state.orders.find((item) => item.number === input.number && (!isPrelaunch() || item.prelaunch === true));
    if (!order) throw new HttpError(404, "الطلب مش موجود.");
    if (reviewOnly(order) && (input.value.checked || input.value.items?.some(stage => stage !== "waiting")))
      throw new HttpError(403, "الطلب ده للمراجعة بس. تسجيل الإنتاج بيبدأ مع الطلبات الفعلية.");
    const stages = input.value.items;
    if ((order.paymentReversed || ['ready','shipped','delivered','cancelled'].includes(order.status)) && input.value.checked!==!!order.job?.checked)
      throw new HttpError(409,'مراجعة الجودة مغلقة بعد انتهاء الإنتاج.');
    if (stages && (stages.length !== order.lines.length || order.status !== 'production' || order.paymentReversed))
      throw new HttpError(409, 'راجع حالة الطباعة وعدد البنود.');
    if (order.job?.items && order.status === 'production' && !stages)
      throw new HttpError(409, 'حدّث الطلب وراجع تقدم البنود.');
    if (order.lines.length>1 && input.value.checked && (stages ?? order.job?.items)?.filter(stage=>stage==='finished').length !== order.lines.length)
      throw new HttpError(409, 'كمّل مراجعة كل البنود قبل تأكيد الجودة.');
    order.job = {
      ...input.value,
      ...(order.job?.items && !stages && {items:order.job.items}),
      version: nextVersion(order.job, input.value.version),
    };
    audit(state, actor, "order.job.saved", order.number);
    return order.job;
  }

  const quote = state.quotations?.find((item) => item.number === input.number && (!isPrelaunch() || item.prelaunch === true));
  if (!quote) throw new HttpError(404, "عرض السعر مش موجود.");
  if (quote.status !== "pending")
    throw new HttpError(409, "حدّث عروض الأسعار وراجع الحالة.");
  if (input.value.amounts.length !== quote.items.length + 1)
    throw new HttpError(400, "راجع عدد مبالغ البنود والتسليم.");

  // Draft edits are independent of the customer-facing offer version.
  quote.draft = {
    ...input.value,
    version: nextVersion(quote.draft, input.value.version),
  };
  audit(state, actor, "quotation.draft.saved", quote.number);
  return quote.draft;
}
