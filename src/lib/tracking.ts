import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { audit, canAcceptRequests, requireCustomerRequests, type ReorderItem, type State, type Upload } from "./storage";
import { digest, holdsCode, HttpError, sameHash } from "./security";
import { publicOrder, transition } from "./orders";
import { publicQuote } from "./pricing";
import { isPrelaunch, reviewOnly } from "./prelaunch";
import { findQuote } from "./quotations";

export const trackingInput = z.object({
  number: z.string().max(40),
  token: z.string().max(64).default(""),
  sourceQuote: z.object({ number: z.string().max(32), token: z.string().max(64).default("") }).optional(),
});
export const decisionInput = trackingInput.extend({
  action: z.enum(["download", "approve", "revise", "reorder"]),
  reorderKey: z.uuid().optional(),
  proofId: z.uuid().optional(),
  feedback: z.string().trim().max(500).optional(),
}).superRefine((input, context) => {
  if (input.action === "reorder" && !input.reorderKey)
    context.addIssue({ code: "custom", path: ["reorderKey"], message: "A reorder operation key is required." });
});
export type Decision = z.infer<typeof decisionInput>;

export function trackedOrder(
  state: State,
  input: z.infer<typeof trackingInput>,
  identity: string,
  allowQuotation = false,
) {
  const matches = state.orders.filter(
    (item) =>
      item.number === input.number &&
      (!isPrelaunch() || item.prelaunch === true),
  );
  const [order] = matches;
  if (matches.length !== 1) throw new HttpError(404, "راجع رقم الطلب ورمز التتبّع.");
  let authorized = holdsCode(order, input.token) ||
    (!order.salesAgent && sameHash(order.sessionHash, identity));
  if (!authorized && allowQuotation && input.sourceQuote) {
    const references = state.quotations?.filter(quote => quote.number === input.sourceQuote!.number) ?? [];
    if (references.length === 1) {
      try {
        const quote = findQuote(state, input.sourceQuote, identity);
        authorized = quote.status === "accepted" && quote.orderNumber === order.number &&
          order.sourceQuote?.number === quote.number && order.sourceQuote.version === quote.version &&
          state.orders.filter(item => item.sourceQuote?.number === quote.number).length === 1 &&
          (state.quotations?.filter(item => item.orderNumber === order.number).length ?? 0) === 1 &&
          !!quote.prelaunch === !!order.prelaunch;
      } catch { authorized = false; }
    }
  }
  if (!authorized) throw new HttpError(404, "راجع رقم الطلب ورمز التتبّع.");
  return order;
}

export function publishProof(
  state: State,
  orderId: string,
  fileId: string,
  actor: { id: string; name: string },
) {
  const order = state.orders.find((item) => item.id === orderId && (!isPrelaunch() || item.prelaunch === true));
  const file = state.uploads.find(
    (item) =>
      item.id === fileId &&
      !item.orderId &&
      item.purpose === "proof" &&
      (!isPrelaunch() || item.prelaunch === true) &&
      item.sessionHash === digest(actor.id),
  );
  if (!order || order.status !== "design_review" || !file)
    throw new HttpError(409, "راجع حالة الطلب وملف المعاينة.");
  file.orderId = order.id;
  if (order.job) order.job = { ...order.job, checked: false, version: order.job.version + 1 };
  order.proof = { id: file.id, sentAt: new Date().toISOString() };
  order.steps = { ...order.steps, proof: order.steps?.proof ?? order.proof.sentAt };
  audit(state, actor.name, "proof.sent", `${order.number} ${file.id}`);
  return { ok: true };
}

export type ReorderUploadPlan = Map<string, { source: Upload; copy: Upload }>;

export function prepareReorderUploads(
  state: State,
  input: Decision,
  identity: string,
): ReorderUploadPlan {
  if (input.action !== "reorder") throw new HttpError(400, "راجع الطلب.");
  const order = trackedOrder(state, input, identity, true);
  try { requireCustomerRequests(state); }
  catch { throw new HttpError(503, "استقبال طلبات جديدة متوقف مؤقتًا."); }
  const plan: ReorderUploadPlan = new Map();
  for (const { input: line } of order.lines) {
    const source = state.uploads.find(file =>
      file.id === line.uploadId && file.orderId === order.id && file.purpose === "design");
    if (!source) throw new HttpError(409, "ارفع التصميم من جديد من صفحة المنتج.");
    if (!source.contentHash) throw new HttpError(409, "ارفع التصميم من جديد قبل إعادة الطلب.");
    try { publicQuote(state.config, line, canAcceptRequests(state)); }
    catch { throw new HttpError(409, "المواصفات اتغيرت. اختارها من جديد من صفحة المنتج."); }
    if (plan.has(source.id)) throw new HttpError(409, "حدّث الطلب قبل إعادة المحاولة.");
    const id = randomUUID();
    plan.set(source.id, {
      source: { ...source },
      copy: {
        ...source,
        id,
        sessionHash: identity,
        path: `${identity}/${id}`,
        orderId: undefined,
        quotationId: undefined,
        createdAt: new Date().toISOString(),
      },
    });
  }
  return plan;
}

export function reorderItems(
  state: State,
  input: Decision,
  identity: string,
  preparedUploads: ReadonlyMap<string, { source: Upload; copy: Upload }>,
): ReorderItem[] {
  if (input.action !== "reorder") throw new HttpError(400, "راجع الطلب.");
  const order = trackedOrder(state, input, identity, true);
  try { requireCustomerRequests(state); }
  catch { throw new HttpError(503, "استقبال طلبات جديدة متوقف مؤقتًا."); }
  return order.lines.map(({ input: line }) => {
    const file = state.uploads.find(upload =>
      upload.id === line.uploadId && upload.orderId === order.id && upload.purpose === "design");
    if (!file) throw new HttpError(409, "ارفع التصميم من جديد من صفحة المنتج.");
    const prepared = preparedUploads.get(file.id);
    const copy = prepared?.copy;
    if (!prepared || !copy || prepared.source.path !== file.path ||
        prepared.source.sessionHash !== file.sessionHash || prepared.source.size !== file.size ||
        prepared.source.contentHash !== file.contentHash || prepared.source.orderId !== file.orderId ||
        copy.id === file.id || copy.sessionHash !== identity || copy.path !== `${identity}/${copy.id}` ||
        copy.purpose !== "design" || copy.orderId || copy.quotationId)
      throw new HttpError(409, "تعذّر تجهيز ملف إعادة الطلب.");
    let quote;
    try { quote = publicQuote(state.config, line, canAcceptRequests(state)); }
    catch { throw new HttpError(409, "المواصفات اتغيرت. اختارها من جديد من صفحة المنتج."); }
    if (!quote.price) throw new HttpError(409, "السعر محتاج تأكيد. اطلب عرض سعر من صفحة المنتج.");
    return {
      ...line,
      uploadId: copy.id,
      key: randomUUID(),
      name: quote.productName,
      fileName: file.name,
      price: quote.price,
      options: quote.options,
    };
  });
}

export function customerAction(
  state: State,
  input: Decision,
  identity: string,
  preparedUploads?: ReadonlyMap<string, { source: Upload; copy: Upload }>,
) {
  const order = trackedOrder(state, input, identity, true);
  if (input.action === "reorder") {
    try { requireCustomerRequests(state); }
    catch { throw new HttpError(503, "استقبال طلبات جديدة متوقف مؤقتًا."); }
  }
  if (input.action === "approve" && reviewOnly(order))
    throw new HttpError(403, "الطلب محفوظ للمراجعة بس. كلّمنا على واتساب عشان نأكده.");
  if (input.action === "reorder") {
    if (!preparedUploads) throw new HttpError(409, "تعذّر تجهيز ملف إعادة الطلب.");
    const items = reorderItems(state, input, identity, preparedUploads);
    state.uploads.push(...[...preparedUploads.values()].map(entry => entry.copy));
    audit(state, "guest", "cart.reordered", order.number);
    return { items };
  }
  const proof = order.proof;
  if (
    !proof ||
    proof.id !== input.proofId ||
    proof.feedback ||
    order.status !== "design_review"
  )
    throw new HttpError(409, "حدّث الطلب وراجع آخر نسخة.");
  if (input.action === "approve") {
    proof.approvedAt = new Date().toISOString();
    transition(order, "approved");
  } else if (input.action === "revise" && input.feedback) {
    proof.feedback = input.feedback;
  } else throw new HttpError(400, "اكتب التعديلات المطلوبة.");
  audit(state, "guest", `proof.${input.action}`, `${order.number} ${proof.id}`);
  return publicOrder(order);
}
