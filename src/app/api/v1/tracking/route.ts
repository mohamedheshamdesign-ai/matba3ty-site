import { body, handle, json } from "@/lib/http";
import {
  digest,
  guardOrigin,
  HttpError,
  rateLimit,
  sameHash,
  session,
} from "@/lib/security";
import { readState } from "@/lib/storage";
import { publicOrder } from "@/lib/orders";
import { z } from "zod";

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("tracking-ip", 60, 900);
    const identity = await session(true);
    await rateLimit("tracking", 15, 900, identity);
    const input = z
      .object({
        number: z.string().max(40),
        token: z.string().max(64).default(""),
      })
      .parse(await body(request));
    const order = (await readState()).orders.find(
      (item) =>
        item.number === input.number &&
        (sameHash(item.tokenHash, digest(input.token)) ||
          sameHash(item.sessionHash, identity)),
    );
    if (!order) throw new HttpError(404, "راجع البيانات وحاول تاني.");
    return json(publicOrder(order));
  });
}
