import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { audit, type State } from "./storage";
import { digest, HttpError, sameHash } from "./security";
import { publicOrder, transition } from "./orders";
import { publicQuote } from "./pricing";
import { isPrelaunch } from "./prelaunch";
import { findQuote } from "./quotations";

export const trackingInput = z.object({
  number: z.string().max(40),
  token: z.string().max(64).default(""),
  sourceQuote: z.object({ number: z.string().max(32), token: z.string().max(64).default("") }).optional(),
});
export const decisionInput = trackingInput.extend({
  action: z.enum(["download", "approve", "revise", "reorder"]),
  proofId: z.uuid().optional(),
  feedback: z.string().trim().max(500).optional(),
});
type Decision = z.infer<typeof decisionInput>;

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
  let authorized = sameHash(order.tokenHash, digest(input.token)) ||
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
  audit(state, actor.name, "proof.sent", `${order.number} ${file.id}`);
  return { ok: true };
}

export function customerAction(
  state: State,
  input: Decision,
  identity: string,
) {
  const order = trackedOrder(state, input, identity, true);
  if (input.action === "approve" && (isPrelaunch() || order.prelaunch))
    throw new HttpError(403, "اعتماد التنفيذ متوقف خلال الإطلاق الأولي. الطلب محفوظ للمراجعة.");
  if (input.action === "reorder") {
    const items = order.lines.map(({ input: line }) => {
      const file = state.uploads.find(
        (f) =>
          f.id === line.uploadId &&
          f.orderId === order.id &&
          f.purpose === "design",
      );
      if (!file)
        throw new HttpError(409, "ارفع التصميم من جديد من صفحة المنتج.");
      let quote;
      try {
        quote = publicQuote(state.config, line);
      } catch {
        throw new HttpError(
          409,
          "المواصفات اتغيرت. اختارها من جديد من صفحة المنتج.",
        );
      }
      // A new binding shares the immutable object. Original order and access stay intact.
      const copy = {
        ...file,
        id: randomUUID(),
        sessionHash: identity,
        orderId: undefined,
        createdAt: new Date().toISOString(),
      };
      state.uploads.push(copy);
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
