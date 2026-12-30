import { z } from "zod";
import { body, handle, json } from "@/lib/http";
import { samePhone } from "@/lib/order-run";
import { currentStaff, guardOrigin, staff } from "@/lib/security";
import { audit, mutate } from "@/lib/storage";

const input = z.strictObject({
  phone: z.string().max(30).transform(samePhone).pipe(z.string().regex(/^\d{8,15}$/)),
  noMessages: z.boolean(),
});

/** «مش عايز رسايل»: this customer stops showing under «محتاجين متابعة». */
export async function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("orders");
    const { phone, noMessages } = input.parse(await body(request));
    await mutate((state) => {
      currentStaff(state.staff, person, "orders", state.authChanges);
      const rest = (state.noMessages ?? []).filter((item) => item !== phone);
      state.noMessages = noMessages ? [...rest, phone] : rest;
      // The number itself stays out of the activity log.
      audit(state, person.name, noMessages ? "customer.messages.off" : "customer.messages.on", `…${phone.slice(-4)}`);
    });
    return json({ ok: true });
  });
}
