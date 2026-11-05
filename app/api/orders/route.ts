import { readCart, priceCart } from "@/lib/cart";
import { rejectUntrustedOrigin } from "@/lib/api-origin-guard";
import { grantOrderAccess } from "@/lib/order-access";
import { createOrder } from "@/lib/orders";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { isValidEmail, jsonError } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = rejectUntrustedOrigin(request);
  if (blocked) return blocked;

  const limit = rateLimit(`order:${clientIp(request.headers)}`, 6, 10 * 60_000);
  if (!limit.ok) {
    return jsonError("محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.", 429);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("طلب غير صالح", 400);
  }
  if (!body || typeof body !== "object") return jsonError("طلب غير صالح", 400);
  const payload = body as Record<string, unknown>;

  const text = (key: string, max = 300): string =>
    typeof payload[key] === "string" ? (payload[key] as string).trim().slice(0, max) : "";

  const customer = {
    name: text("name", 120),
    phone: text("phone", 30),
    email: text("email", 254),
    city: text("city", 120),
    address: text("address", 500),
    notes: text("notes", 2000),
  };

  if (!isValidEmail(customer.email)) {
    return jsonError("البريد الإلكتروني غير صالح", 400, { field: "email" });
  }
  const idempotencyKey = text("idempotencyKey", 100) || undefined;

  const cart = await readCart();
  const priced = priceCart(cart);
  if (priced.lines.length === 0) {
    return jsonError("السلة فارغة", 400);
  }
  if (!priced.valid) {
    return jsonError(
      "السلة تحتوي عناصر غير مكتملة السعر. احذفها أو اطلب عرض سعر.",
      400,
    );
  }

  const result = createOrder({
    cart: priced,
    customer,
    paymentMethod: "manual",
    idempotencyKey,
  });
  if (!result.ok) {
    return jsonError(result.error, 400, result.field ? { field: result.field } : undefined);
  }

  await grantOrderAccess(result.order.id, result.accessToken);
  return Response.json(
    {
      ok: true,
      number: result.order.number,
      totalCents: result.order.total_cents,
      currency: result.order.currency,
    },
    { status: 201, headers: { "cache-control": "no-store" } },
  );
}
