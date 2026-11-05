import { addItemToCart, readCart, writeCart } from "@/lib/cart";
import { rejectUntrustedOrigin } from "@/lib/api-origin-guard";
import { getProductById, isProductDirectReady } from "@/lib/catalog";
import { calculateProductPrice, parsePricingOptions } from "@/lib/pricing/service";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { jsonError, parsePositiveInt } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = rejectUntrustedOrigin(request);
  if (blocked) return blocked;

  const limit = rateLimit(`cart:${clientIp(request.headers)}`, 40, 60_000);
  if (!limit.ok) {
    return jsonError("طلبات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.", 429);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("طلب غير صالح", 400);
  }
  if (!body || typeof body !== "object") return jsonError("طلب غير صالح", 400);
  const payload = body as Record<string, unknown>;
  const productId = typeof payload.productId === "string" ? payload.productId : "";
  const quantity = parsePositiveInt(
    typeof payload.quantity === "number" || typeof payload.quantity === "string"
      ? payload.quantity
      : "",
  );
  if (!productId || !quantity) return jsonError("بيانات المنتج غير مكتملة", 400);

  const product = getProductById(productId);
  if (!product || !product.active) return jsonError("المنتج غير متاح", 404);
  if (!isProductDirectReady(product)) {
    return jsonError("هذا المنتج يتطلب طلب عرض سعر", 400);
  }

  const options = parsePricingOptions(payload.options);

  const calculation = calculateProductPrice({
    productId,
    pricingInput: { ...options, quantity },
  });
  if (!calculation.ok || !calculation.result.actualPrice) {
    return jsonError(
      calculation.result.errors[0]?.message || "السعر غير مكتمل لهذا الاختيار",
      400,
    );
  }

  try {
    const cart = await readCart();
    addItemToCart(cart, productId, quantity, options);
    await writeCart(cart);
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "تعذر إضافة المنتج للسلة",
      400,
    );
  }

  const cart = await readCart();
  return Response.json(
    {
      ok: true,
      itemCount: cart.items.reduce((total, item) => total + item.quantity, 0),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
