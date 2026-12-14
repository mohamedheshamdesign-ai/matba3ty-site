import { body, handle, json } from "@/lib/http";
import { createOrder } from "@/lib/orders";
import { guardOrigin, rateLimit, session } from "@/lib/security";
import { isDemo, readState } from "@/lib/storage";
import { HttpError } from "@/lib/security";

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("checkout-ip", 50, 3600);
    const identity = await session();
    await rateLimit("checkout", 10, 3600, identity);
    if (!isDemo() && !(await readState()).config.settings.pricesVerified)
      throw new HttpError(503, "راجع البيانات وحاول تاني.");
    return json(await createOrder(await body(request), identity), 201);
  });
}
