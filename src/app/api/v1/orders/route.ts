import { body, handle, json } from "@/lib/http";
import { createOrder } from "@/lib/orders";
import { guardOrigin, HttpError, rateLimit, session } from "@/lib/security";
import { canAcceptRequests, readState } from "@/lib/storage";
import { isPrelaunch } from "@/lib/prelaunch";

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("checkout-ip", 50, 3600);
    if (isPrelaunch() && !canAcceptRequests(await readState()))
      throw new HttpError(503, "استقبال الطلبات متوقف مؤقتاً.");
    const identity = await session();
    await rateLimit("checkout", 10, 3600, identity);
    return json(await createOrder(await body(request), identity), 201);
  });
}
