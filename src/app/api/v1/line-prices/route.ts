import { cartSummary } from "@/lib/cart-summary";
import { linePricesInput, priceLines } from "@/lib/line-prices";
import { body, handle, json } from "@/lib/http";
import { guardOrigin, HttpError, rateLimit } from "@/lib/security";
import { readState } from "@/lib/storage";

// Current price of the open product or of every cart line. Display only: it never
// creates an order and never returns costs.
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("line-prices-ip", 300, 60);
    const { lines, governorate, coupon } = linePricesInput.parse(await body(request));
    const tooMany = coupon ? await couponGuard() : undefined;
    const { config } = await readState();
    const prices = priceLines(config, lines);
    const summary = cartSummary(config, prices.map((line) => line.price), { governorate, coupon: tooMany ? "" : coupon });
    return json({
      lines: prices,
      summary: tooMany ? { ...summary, coupon: { code: coupon.toUpperCase(), discount: "0", problem: tooMany } } : summary,
    });
  });
}

/** Guessing codes stops here without stopping the prices beside them. */
async function couponGuard(): Promise<string | undefined> {
  try { await rateLimit("coupon-ip", 60, 600); }
  catch (error) {
    if (!(error instanceof HttpError)) throw error;
    return error.status === 429 ? "جرّبت أكواد كتير. استنى شوية وجرّب تاني." : "ما قدرناش نراجع الكود دلوقتي. جرّب تاني بعد شوية.";
  }
}
