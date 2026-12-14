import { z } from "zod";
import { body, handle, json } from "@/lib/http";
import { guardOrigin, HttpError, staff } from "@/lib/security";
import { audit, mutate } from "@/lib/storage";
import { statuses } from "@/lib/schema";
import { transition } from "@/lib/orders";
export async function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const input = z
      .object({
        id: z.uuid(),
        status: z.enum(statuses).optional(),
        verifyPayment: z.literal(true).optional(),
      })
      .refine((value) => Boolean(value.status) !== Boolean(value.verifyPayment))
      .parse(await body(request));
    const person = await staff(input.verifyPayment ? "finance" : "orders");
    return json(
      await mutate((state) => {
        const order = state.orders.find((item) => item.id === input.id);
        if (!order) throw new HttpError(404, "الطلب مش موجود.");
        if (input.verifyPayment) {
          if (order.payment !== "transfer" || !order.receiptId)
            throw new HttpError(400, "الطلب مفيهوش إيصال تحويل.");
          order.paymentVerified = true;
        }
        if (input.status) transition(order, input.status);
        audit(
          state,
          person.name,
          input.verifyPayment
            ? "order.payment.verified"
            : "order.status.changed",
          `${order.number}: ${order.status}`,
        );
        return { ok: true };
      }),
    );
  });
}
