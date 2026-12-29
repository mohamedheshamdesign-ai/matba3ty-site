import "server-only";
import Decimal from "decimal.js";
import { egp } from "./client";
import type { ShopConfig } from "./schema";
import { samePlace } from "./shipping-zones";

// What the customer pays for a whole cart: print, coupon and delivery. One
// answer for the cart page, the WhatsApp message, the recorded lead and an
// order written in the dashboard, always worked out from the current settings.

type Discount = ShopConfig["discounts"][number];

const running = (item: Discount, now: number) => item.active && Date.parse(item.expires) > now;
/** Whether typing a code can lead anywhere at all today. */
export const couponsOpen = (config: Pick<ShopConfig, "discounts">, now = Date.now()) =>
  config.discounts.some((item) => running(item, now) && item.percent > 0);

export type CouponAnswer = { code: string; discount: string; percent?: number; problem?: string };
/** The coupon's effect on this print total, or the reason it has none. */
export function applyCoupon(
  config: Pick<ShopConfig, "discounts">, typed: string, subtotal: Decimal, now = Date.now(),
): CouponAnswer {
  const code = typed.trim().toUpperCase();
  const refuse = (problem: string): CouponAnswer => ({ code, discount: "0", problem });
  const found = config.discounts.find((item) => item.code === code);
  if (!found || !found.active || found.percent <= 0) return refuse("الكود ده مش شغّال. راجع حروفه وأرقامه.");
  if (!running(found, now)) return refuse("الكود ده مدته خلصت.");
  if (subtotal.lt(found.minimum)) return refuse(`الكود ده للطلبات من ${egp(found.minimum)} وطالع.`);
  const discount = subtotal.times(found.percent).div(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  if (discount.lte(0)) return refuse("الكود ده مش بيغيّر سعر الطلب ده.");
  return { code, discount: discount.toString(), percent: found.percent };
}

export type DeliveryAnswer = { name: string; fee: string; free?: true };
/** The owner's fee for this governorate. Nothing when there is none: the
 * delivery then stays «confirmed on WhatsApp», never zero. */
export function deliveryFor(
  config: Pick<ShopConfig, "shipping" | "settings">, governorate: string, printTotal: Decimal,
): DeliveryAnswer | undefined {
  const zone = governorate.trim()
    ? config.shipping.find((item) => item.enabled && samePlace(item.name, governorate)) : undefined;
  if (!zone) return;
  return freeDelivery(config, printTotal)
    ? { name: zone.name, fee: "0", free: true }
    : { name: zone.name, fee: zone.fee };
}
export function freeDelivery(config: Pick<ShopConfig, "settings">, printTotal: Decimal) {
  const from = new Decimal(config.settings.freeShippingFrom || 0);
  return from.gt(0) && printTotal.gte(from);
}

export interface CartSummary {
  subtotal: string;
  coupon?: CouponAnswer;
  shipping?: DeliveryAnswer;
  total: string;
}
/** Lines without a price stay out; the caller says so beside the total. */
export function cartSummary(
  config: ShopConfig, prices: (string | null)[], input: { governorate?: string; coupon?: string }, now = Date.now(),
): CartSummary {
  const subtotal = prices.reduce((sum, price) => sum.plus(price ?? 0), new Decimal(0));
  const coupon = input.coupon?.trim() ? applyCoupon(config, input.coupon, subtotal, now) : undefined;
  const print = subtotal.minus(coupon?.discount ?? 0);
  // The free delivery amount is measured before the code: a discount must
  // never make the whole order cost more.
  const shipping = subtotal.gt(0) ? deliveryFor(config, input.governorate ?? "", subtotal) : undefined;
  return {
    subtotal: subtotal.toString(), ...(coupon && { coupon }), ...(shipping && { shipping }),
    total: print.plus(shipping?.fee ?? 0).toString(),
  };
}
