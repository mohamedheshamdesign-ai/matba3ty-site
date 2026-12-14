import "server-only";
import { z } from "zod";
import { HttpError } from "./security";
import { audit, type State } from "./storage";

const version = z.int().min(0).max(Number.MAX_SAFE_INTEGER - 1);
const reference = z.string().trim().toUpperCase().min(1).max(32);
const amount = z.string().regex(/^(?:\d{1,8}(?:\.\d{1,2})?)?$/);

const jobSchema = z.strictObject({
  assignee: z.string().trim().max(120),
  due: z.union([z.literal(""), z.iso.date()]).default(""),
  priority: z.enum(["normal", "urgent"]),
  notes: z.string().max(1000),
  checked: z.boolean(),
  version,
});
const draftSchema = z.strictObject({
  total: amount.refine((value) => value === "" || /[1-9]/.test(value)),
  terms: z.string().max(1000),
  amounts: z.array(amount).max(9),
  explain: z.boolean(),
  version,
});
export type Job = z.infer<typeof jobSchema>;
export type OfferDraft = z.infer<typeof draftSchema>;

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
    const order = state.orders.find((item) => item.number === input.number);
    if (!order) throw new HttpError(404, "الطلب مش موجود.");
    order.job = {
      ...input.value,
      version: nextVersion(order.job, input.value.version),
    };
    audit(state, actor, "order.job.saved", order.number);
    return order.job;
  }

  const quote = state.quotations?.find((item) => item.number === input.number);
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
