import { clientIp, rateLimit } from "@/lib/rate-limit";
import { parsePositiveInt, jsonError } from "@/lib/validation";
import { calculateProductPrice, parsePricingOptions, toPublicPrice } from "@/lib/pricing/service";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const limit = rateLimit(`price:${clientIp(request.headers)}`, 90, 60_000);
  if (!limit.ok) {
    return jsonError("طلبات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.", 429, {
      retryAfter: limit.retryAfterSeconds,
    });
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
  if (!productId || !quantity) {
    return jsonError("بيانات التسعير غير مكتملة", 400);
  }
  const options = parsePricingOptions(payload.options);

  const settings = getSettings();
  const currency = settings.currency || "EGP";
  const calculation = calculateProductPrice({
    productId,
    pricingInput: { ...options, quantity },
  });
  if (calculation.result.errors.some((error) => error.code === "QUOTE_ONLY")) {
    return Response.json(
      {
        ok: false,
        errors: calculation.result.errors,
        quantity,
        currency,
        warnings: [],
        calculatedAt: new Date().toISOString(),
      },
      { headers: { "cache-control": "no-store" } },
    );
  }

  const publicResult = toPublicPrice(calculation.result, {
    quantity,
    currency,
    ruleVersion: calculation.rule?.version,
  });

  return Response.json(publicResult, {
    headers: { "cache-control": "no-store" },
  });
}
