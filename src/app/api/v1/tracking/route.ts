import { body, handle, json } from "@/lib/http";
import { guardOrigin, HttpError, rateLimit, session } from "@/lib/security";
import { mutate, readState } from "@/lib/storage";
import { publicOrder } from "@/lib/orders";
import {
  customerAction,
  decisionInput,
  trackedOrder,
  trackingInput,
} from "@/lib/tracking";
import { download } from "@/lib/uploads";

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("tracking-ip", 60, 900);
    const identity = await session(true);
    await rateLimit("tracking", 15, 900, identity);
    const input = trackingInput.parse(await body(request));
    const order = trackedOrder(await readState(), input, identity, true);
    return json(publicOrder(order));
  });
}

export async function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("customer-action", 60, 900);
    const identity = await session(true);
    const input = decisionInput.parse(await body(request));
    if (input.action !== "download")
      return json(
        await mutate((state) => customerAction(state, input, identity)),
      );
    const state = await readState();
    const order = trackedOrder(state, input, identity, true);
    const file = state.uploads.find(
      (f) =>
        f.orderId === order.id &&
        f.purpose === "proof" &&
        f.id === order.proof?.id &&
        f.id === input.proofId,
    );
    if (!file) throw new HttpError(404, "حدّث الطلب لمراجعة آخر نسخة.");
    const result = await download(file);
    if (result.url) return json({ url: result.url });
    return new Response(new Uint8Array(result.bytes!), {
      headers: { "Content-Type": file.mime, "Cache-Control": "no-store" },
    });
  });
}
