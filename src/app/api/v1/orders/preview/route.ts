import { body, handle, json } from "@/lib/http";
import { calculateOrder } from "@/lib/orders";
import { guardOrigin, rateLimit, session } from "@/lib/security";
import { readState } from "@/lib/storage";

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const identity = await session(true);
    await rateLimit("preview", 60, 60, identity);
    const priced = calculateOrder(
      await readState(),
      await body(request),
      identity,
    );
    return json({
      subtotal: priced.subtotal,
      shipping: priced.shipping,
      discount: priced.discount,
      total: priced.total,
    });
  });
}
