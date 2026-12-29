import "server-only";
import { HttpError, rateLimit, rateLimitSpent } from "./security";

// Guessing codes stops here without stopping the prices beside them. Only a
// refused code is counted: many customers share one mobile address, and a
// working code is checked again on every change of the cart.
const scope = "coupon-ip";
const limit = 30;

/** Why no code is looked at right now, if that is so. */
export async function couponBlocked(): Promise<string | undefined> {
  try {
    if (await rateLimitSpent(scope, limit)) return "جرّبت أكواد كتير. استنى شوية وجرّب تاني.";
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    return "ما قدرناش نراجع الكود دلوقتي. جرّب تاني بعد شوية.";
  }
}
export async function countRefusedCoupon() {
  await rateLimit(scope, limit, 600).catch((error: unknown) => {
    if (!(error instanceof HttpError)) throw error;
  });
}
