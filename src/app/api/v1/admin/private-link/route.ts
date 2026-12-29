import { body, handle, json } from "@/lib/http";
import { currentStaff, guardOrigin, rateLimit, staff } from "@/lib/security";
import { freshPrivateCode } from "@/lib/staff-orders";
import { mutate } from "@/lib/storage";

/** A new private code for one quote or order, to send to its customer. */
export function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const actor = await staff("orders");
    await rateLimit("private-link", 60, 3600, actor.id);
    const input = await body(request);
    return json(await mutate((state) =>
      freshPrivateCode(state, input, currentStaff(state.staff, actor, "orders", state.authChanges))), 201);
  });
}
