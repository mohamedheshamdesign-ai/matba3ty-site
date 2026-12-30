import { randomUUID } from "node:crypto";
import { z } from "zod";
import { verifiedPayment } from "@/lib/books-server";
import { body, handle, json } from "@/lib/http";
import {
  guardOrigin,
  currentStaff,
  HttpError,
  staff,
  session,
  rateLimit,
} from "@/lib/security";
import { audit, mutate } from "@/lib/storage";
import { statuses } from "@/lib/schema";
import { after } from "next/server";
import { notifyOwner } from "@/lib/notifications";
import { createOrder, transition } from "@/lib/orders";
import { orderNotes, setFollowed, setTrouble } from "@/lib/order-run";
import { setDesign } from "@/lib/staff-orders";
import { publishProof } from "@/lib/tracking";
import { afterReply, reportSale } from "@/lib/tracking/server";
import { isStaging } from "@/lib/staging";
import { isPrelaunch } from "@/lib/prelaunch";

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("orders");
    await rateLimit("pos", 100, 3600, person.id);
    const order = await createOrder(await body(request), await session(), person);
    afterReply(() => reportSale({ number: order.number }));
    // The owner needs no message about an order the owner wrote down.
    if (person.role !== "owner" && !order.existing) after(() => notifyOwner("order.created", order.number));
    return json(order, 201);
  });
}
export async function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await staff();
    const input = z
      .object({
        id: z.uuid(),
        status: z.enum(statuses).optional(),
        verifyPayment: z.literal(true).optional(),
        proofId: z.uuid().optional(),
        design: z.string().max(20).optional(),
        ...orderNotes,
        previousProofId: z.uuid().optional(),
        reviewedFeedback: z.boolean().default(false),
      })
      .refine(
        (value) =>
          [value.status, value.verifyPayment, value.proofId, value.design, value.cameFrom, value.trouble, value.followed].filter(Boolean)
            .length === 1,
      )
      .parse(await body(request));
    const person = await staff(input.verifyPayment ? "finance" : "orders");
    if (input.verifyPayment && (isStaging() || isPrelaunch())) throw new HttpError(403, "المدفوعات متوقفة.");
    const saved = await mutate((state) => {
        currentStaff(state.staff, person, input.verifyPayment ? "finance" : "orders", state.authChanges);
        const order = state.orders.find((item) => item.id === input.id && (!isPrelaunch() || item.prelaunch === true));
        if (!order) throw new HttpError(404, "الطلب مش موجود.");
        if (input.design) {
          setDesign(order, input.design);
          audit(state, person.name, "order.design.changed", order.number);
          return { ok: true };
        }
        if (input.cameFrom || input.trouble || input.followed) {
          if (input.cameFrom) order.cameFrom = input.cameFrom;
          if (input.trouble) setTrouble(order, input.trouble);
          if (input.followed) setFollowed(order, input.followed);
          audit(state, person.name, input.cameFrom ? "order.source.changed" : input.trouble ? "order.trouble.changed" : "order.followed", order.number);
          return { ok: true };
        }
        if (input.proofId) {
          const current = order.proof;
          if (current?.id!==input.previousProofId || !!current?.feedback!==input.reviewedFeedback) throw new HttpError(409,'المعاينة أو ملاحظات العميل اتغيّرت. حدّث الطلب وراجع آخر نسخة.');
          return publishProof(state, input.id, input.proofId, person);
        }
        if (input.verifyPayment && order.prelaunch) throw new HttpError(403, "هذا طلب مراجعة بدون تحصيل مدفوعات.");
        if (input.verifyPayment) {
          if (order.payment !== "transfer" || !order.receiptId)
            throw new HttpError(400, "الطلب مفيهوش إيصال تحويل.");
          if (!order.paymentVerified) {
            const payment = verifiedPayment(order, randomUUID(), person.name);
            order.paymentVerified = true;
            (order.payments ??= []).push(payment);
          }
        }
        if (input.status) transition(order, input.status);
        if (isStaging()) audit(state, "staging", "notification.preview", `order.${order.status}`);
        audit(
          state,
          person.name,
          input.verifyPayment
            ? "order.payment.verified"
            : "order.status.changed",
          `${order.number}: ${order.status}`,
        );
        return { ok: true };
      });
    if (input.status) afterReply(() => reportSale({ id: input.id }));
    return json(saved);
  });
}
