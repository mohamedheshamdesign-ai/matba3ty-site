import { body, handle, json } from "@/lib/http";
import { calculateOrder, reviewId } from "@/lib/orders";
import { guardOrigin, HttpError, rateLimit, session } from "@/lib/security";
import { isDemo, readState } from "@/lib/storage";
import { isStaging } from "@/lib/staging";

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const identity = await session(true);
    await rateLimit("preview", 60, 60, identity);
    const input = await body(request);
    const state = await readState();
    if (!isDemo() && !isStaging() && !state.config.settings.pricesVerified)
      throw new HttpError(503, "الطلبات متوقفة مؤقتًا. لا تحوّل أي مبلغ.");
    const priced = calculateOrder(
      state,
      input,
      identity,
      input?.reviewBeforeTransfer === true,
    );
    return json({
      reviewId: reviewId(state, priced),
      lines: priced.lines.map(({ productName, options, price }) => ({ productName, options, price })),
      subtotal: priced.subtotal,
      shipping: priced.shipping,
      shippingName: priced.shippingName,
      shippingId: priced.shippingId,
      discount: priced.discount,
      total: priced.total,
    });
  });
}
