import { body, handle, json } from "@/lib/http";
import { currentStaff, guardOrigin, rateLimit, session, staff } from "@/lib/security";
import { createStaffOrder } from "@/lib/staff-orders";
import { mutate } from "@/lib/storage";

/** An order the team writes down at the price it agreed with the customer. */
export function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const actor = await staff("orders");
    await rateLimit("staff-order", 100, 3600, actor.id);
    const input = await body(request);
    const identity = await session(true);
    return json(await mutate((state) =>
      createStaffOrder(state, input, identity, currentStaff(state.staff, actor, "orders", state.authChanges))), 201);
  });
}
