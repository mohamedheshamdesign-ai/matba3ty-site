import { cartSummary } from "@/lib/cart-summary";
import { countRefusedCoupon, couponBlocked } from "@/lib/coupon-guard";
import { linePricesInput, priceLines } from "@/lib/line-prices";
import { body, handle, json } from "@/lib/http";
import { guardOrigin, rateLimit } from "@/lib/security";
import { readFreshState } from "@/lib/storage";

// Current price of the open product or of every cart line. Display only: it never
// creates an order and never returns costs.
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("line-prices-ip", 300, 60);
    const { lines, governorate, coupon } = linePricesInput.parse(await body(request));
    const tooMany = coupon ? await couponBlocked() : undefined;
    // The page beside this answer is built from the last save, so this is too.
    const { config } = await readFreshState();
    const prices = priceLines(config, lines);
    const summary = cartSummary(config, prices.map((line) => line.price), { governorate, coupon: tooMany ? "" : coupon });
    if (summary.coupon?.problem) await countRefusedCoupon();
    return json({
      lines: prices,
      summary: tooMany ? { ...summary, coupon: { code: coupon.toUpperCase(), discount: "0", problem: tooMany } } : summary,
    });
  });
}
