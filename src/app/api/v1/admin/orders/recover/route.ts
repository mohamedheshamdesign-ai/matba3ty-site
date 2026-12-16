import { body, handle, json } from "@/lib/http";
import { savedConfirmation } from "@/lib/orders";
import { checkoutSchema } from "@/lib/schema";
import { currentStaff, guardOrigin, rateLimit, session, staff } from "@/lib/security";
import { readState } from "@/lib/storage";

const submission = checkoutSchema
  .required({ expectedTotal: true, reviewId: true })
  .refine(
    (input) =>
      input.lines.every((line) => line.uploadId) &&
      (input.payment === "transfer") === Boolean(input.receiptId),
    "راجع ملفات الطلب والإيصال.",
  );

export function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const actor = await staff("orders");
    await rateLimit("pos-recovery", 30, 900, actor.id);
    const identity = await session();
    const input = submission.parse(await body(request));
    const state = await readState();
    const agent = currentStaff(state.staff, actor, "orders", state.authChanges);
    return json({ order: savedConfirmation(state, input, identity, agent) });
  });
}
