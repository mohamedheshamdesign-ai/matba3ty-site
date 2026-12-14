import { body, handle, json } from "@/lib/http";
import { guardOrigin, rateLimit, session } from "@/lib/security";
import { startPayment } from "@/lib/paymob";
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("payment", 15, 900);
    return json(await startPayment(await body(request), await session(true)));
  });
}
