import { body, handle, json } from "@/lib/http";
import { calculateOrder, conversionSource, reviewId } from "@/lib/orders";
import { currentStaff, guardOrigin, HttpError, rateLimit, session, staff } from "@/lib/security";
import { canAcceptRequests, isDemo, readState } from "@/lib/storage";
import { isStaging } from "@/lib/staging";
import { isPrelaunch } from "@/lib/prelaunch";
import { countRefusedCoupon, couponBlocked } from "@/lib/coupon-guard";

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    // By address first: a new visitor identity costs nothing to create.
    await rateLimit("preview-ip", 240, 60);
    const identity = await session(true);
    await rateLimit("preview", 60, 60, identity);
    let input;
    try { input = await body(request); }
    catch (error) {
      const pausedState = await readState();
      if (isPrelaunch() && !canAcceptRequests(pausedState))
        throw new HttpError(503, "استقبال الطلبات متوقف مؤقتًا.");
      throw error;
    }
    const actor = input?.sourceQuote
      ? await staff('orders')
      : await staff('orders').catch(() => undefined);
    const state = await readState();
    if (actor) currentStaff(state.staff, actor, 'orders', state.authChanges);
    if (isPrelaunch() && !actor && !canAcceptRequests(state))
      throw new HttpError(503, "استقبال الطلبات متوقف مؤقتًا.");
    if (!isDemo() && !isStaging() && !isPrelaunch() && !state.config.settings.pricesVerified)
      throw new HttpError(503, "الطلبات متوقفة مؤقتًا. لا تحوّل أي مبلغ.");
    const guessing = !actor && Boolean(input?.discountCode);
    const blocked = guessing ? await couponBlocked() : undefined;
    if (blocked) throw new HttpError(429, blocked);
    let priced;
    try {
      priced = calculateOrder(
        state,
        input,
        identity,
        input?.reviewBeforeTransfer === true,
        !!actor,
      );
    } catch (error) {
      if (guessing) await countRefusedCoupon();
      throw error;
    }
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
