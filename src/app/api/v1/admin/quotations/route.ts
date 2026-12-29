import { body, handle, json } from "@/lib/http";
import { currentStaff, guardOrigin, rateLimit, staff } from "@/lib/security";
import { mutate } from "@/lib/storage";
import { offerQuote, withdrawQuote } from "@/lib/quotations";
import { createStaffQuote } from "@/lib/staff-orders";

/** A quote staff open for a customer, before it has a price. */
export function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const actor = await staff("orders");
    await rateLimit("staff-quote", 100, 3600, actor.id);
    const input = await body(request);
    return json(await mutate((state) => createStaffQuote(state, input, currentStaff(state.staff, actor, "orders", state.authChanges))), 201);
  });
}
export function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const actor = await staff("orders");
    const input = await body(request);
    return json(await mutate((state) => {
      const { name } = currentStaff(state.staff, actor, "orders", state.authChanges);
      return input?.action === "withdraw" ? withdrawQuote(state, input, name) : offerQuote(state, input, name);
    }));
  });
}
