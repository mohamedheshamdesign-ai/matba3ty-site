import { z } from "zod";
import { body, handle, json } from "@/lib/http";
import { guardOrigin, HttpError, rateLimit, session } from "@/lib/security";
import { isStaging, outcomes } from "@/lib/staging";
import { audit, mutate } from "@/lib/storage";
import { trackedOrder, trackingInput } from "@/lib/tracking";

export function POST(request: Request) {
  return handle(async () => {
    if (!isStaging()) throw new HttpError(404, "غير متاح.");
    await guardOrigin(request);
    await rateLimit("demo-payment", 40, 900);
    const identity = await session(true);
    const input = trackingInput.extend({ outcome: z.enum(outcomes) }).strict().parse(await body(request));
    return json(await mutate(state => {
      const order = trackedOrder(state, input, identity);
      if (!["cod","whatsapp"].includes(order.payment) || order.paymentVerified) throw new HttpError(409, "غير متاح.");
      if (order.demoPayment !== input.outcome) {
        order.demoPayment = input.outcome;
        audit(state, "staging", `demo.payment.${input.outcome}`, order.number);
      }
      return { outcome: order.demoPayment };
    }));
  });
}
