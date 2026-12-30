import { body, handle, json } from "@/lib/http";
import { currentStaff, guardOrigin, rateLimit, session, staff } from "@/lib/security";
import { createStaffOrder } from "@/lib/staff-orders";
import { mutate } from "@/lib/storage";
import { after } from "next/server";
import { notifyOwner } from "@/lib/notifications";
import { afterReply, reportSale } from "@/lib/tracking/server";

/** An order the team writes down at the price it agreed with the customer. */
export function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const actor = await staff("orders");
    await rateLimit("staff-order", 100, 3600, actor.id);
    const input = await body(request);
    const identity = await session(true);
    const order = await mutate((state) =>
      createStaffOrder(state, input, identity, currentStaff(state.staff, actor, "orders", state.authChanges)));
    afterReply(() => reportSale({ number: order.number }));
    // The owner needs no message about an order the owner wrote down.
    if (actor.role !== "owner") after(() => notifyOwner("order.created", order.number));
    return json(order, 201);
  });
}
