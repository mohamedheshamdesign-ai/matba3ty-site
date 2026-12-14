import { body, handle, json } from "@/lib/http";
import { verifyNotification, settle } from "@/lib/paymob";
import { mutate } from "@/lib/storage";
import { rateLimit } from "@/lib/security";
export async function POST(request: Request) {
  return handle(async () => {
    await rateLimit("paymob-webhook", 120, 60);
    const payment = verifyNotification(
      await body(request),
      new URL(request.url).searchParams.get("hmac") || "",
    );
    return json(await mutate((state) => settle(state, payment)));
  });
}
