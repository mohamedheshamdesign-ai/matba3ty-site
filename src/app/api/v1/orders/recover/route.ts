import { body, handle, json } from "@/lib/http";
import { savedConfirmation } from "@/lib/orders";
import { checkoutSchema } from "@/lib/schema";
import { guardOrigin, rateLimit, session } from "@/lib/security";
import { readState } from "@/lib/storage";

export function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("order-recovery-ip", 120, 900);
    const identity = await session();
    await rateLimit("order-recovery", 30, 900, identity);
    const input = checkoutSchema.parse(await body(request));
    const confirmation = savedConfirmation(await readState(), input, identity);
    return json({ confirmation });
  });
}
