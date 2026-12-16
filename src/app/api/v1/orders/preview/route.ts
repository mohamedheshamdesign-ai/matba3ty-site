import { body, handle, json } from "@/lib/http";
import { calculateOrder, conversionSource, reviewId } from "@/lib/orders";
import { currentStaff, guardOrigin, HttpError, rateLimit, session, staff } from "@/lib/security";
import { isDemo, readState } from "@/lib/storage";
import { isStaging } from "@/lib/staging";
import { isPrelaunch } from "@/lib/prelaunch";

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const identity = await session(true);
    await rateLimit("preview", 60, 60, identity);
    const input = await body(request);
    const actor = input?.sourceQuote ? await staff('orders') : undefined;
    const state = await readState();
    if (actor) currentStaff(state.staff, actor, 'orders', state.authChanges);
    if (!isDemo() && !isStaging() && !isPrelaunch() && !state.config.settings.pricesVerified)
      throw new HttpError(503, "الطلبات متوقفة مؤقتًا. لا تحوّل أي مبلغ.");
    const priced = calculateOrder(
      state,
      input,
      identity,
      input?.reviewBeforeTransfer === true,
    );
    if (actor) conversionSource(state, priced);
    return json({
      reviewId: reviewId(state, priced),
      lines: priced.lines.map(({ productName, options, price }) => ({ productName, options, price })),
      subtotal: priced.subtotal,
      shipping: priced.shipping,
      shippingName: priced.shippingName,
      shippingId: priced.shippingId,
      transferInstructions: priced.input.payment==='transfer' ? state.config.settings.transferInstructions : undefined,
      discount: priced.discount,
      total: priced.total,
    });
  });
}
