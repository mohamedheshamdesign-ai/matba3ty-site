import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { applyCoupon, cartSummary, couponsOpen, deliveryFor } from "../src/lib/cart-summary";
import { demoConfig } from "../src/lib/seed";

const day = 86_400_000;
const shop = () => {
  const config = structuredClone(demoConfig);
  config.shipping = [
    { id: "cairo", name: "القاهرة", fee: "60", enabled: true },
    { id: "aswan", name: "أسوان", fee: "120", enabled: false },
    { id: "alexandria", name: "اسكندرية", fee: "85.5", enabled: true },
  ];
  config.discounts = [
    { code: "SAVE10", percent: 10, minimum: "300", expires: new Date(Date.now() + day).toISOString(), active: true },
    { code: "OLD", percent: 10, minimum: "0", expires: new Date(Date.now() - day).toISOString(), active: true },
    { code: "OFF", percent: 10, minimum: "0", expires: new Date(Date.now() + day).toISOString(), active: false },
  ];
  return config;
};

describe("delivery", () => {
  it("adds the fee of an enabled governorate, however its name is written", () => {
    expect(cartSummary(shop(), ["200", "250"], { governorate: "القاهرة" }))
      .toEqual({ subtotal: "450", shipping: { name: "القاهرة", fee: "60" }, total: "510" });
    expect(cartSummary(shop(), ["200"], { governorate: "الإسكندرية" }).total).toBe("285.5");
  });
  it("says nothing for a governorate without an enabled fee", () => {
    for (const governorate of ["أسوان", "قنا", ""])
      expect(cartSummary(shop(), ["200"], { governorate })).toEqual({ subtotal: "200", total: "200" });
  });
  it("adds no delivery to a cart nobody priced yet", () => {
    expect(cartSummary(shop(), [null], { governorate: "القاهرة" })).toEqual({ subtotal: "0", total: "0" });
  });
  it("is free from the owner's amount, measured before the coupon", () => {
    const config = shop();
    config.settings.freeShippingFrom = "500";
    expect(deliveryFor(config, "القاهرة", new Decimal(499.99))).toEqual({ name: "القاهرة", fee: "60" });
    expect(cartSummary(config, ["500"], { governorate: "القاهرة" }).shipping).toEqual({ name: "القاهرة", fee: "0", free: true });
    expect(cartSummary(config, ["500"], { governorate: "القاهرة", coupon: "SAVE10" }).total).toBe("450");
  });
  it("never costs more because of a code", () => {
    const config = shop();
    config.settings.freeShippingFrom = "500";
    for (const print of ["300", "499", "500", "520", "555", "900"]) {
      const plain = cartSummary(config, [print], { governorate: "القاهرة" });
      const cheaper = cartSummary(config, [print], { governorate: "القاهرة", coupon: "SAVE10" });
      expect(Number(cheaper.total)).toBeLessThan(Number(plain.total));
    }
  });
});

describe("coupon", () => {
  it("takes its percent off the print only", () => {
    expect(cartSummary(shop(), ["450"], { governorate: "القاهرة", coupon: " save10 " })).toEqual({
      subtotal: "450", coupon: { code: "SAVE10", discount: "45", percent: 10 },
      shipping: { name: "القاهرة", fee: "60" }, total: "465",
    });
  });
  it("gives the reason when it does not apply, and changes nothing", () => {
    const say = (code: string, amount = 450) => applyCoupon(shop(), code, new Decimal(amount));
    expect(say("OLD").problem).toContain("مدته خلصت");
    expect(say("SAVE10", 200).problem).toContain("300");
    expect(say("OFF").problem).toBe(say("NOPE").problem);
    for (const answer of [say("OLD"), say("SAVE10", 200), say("OFF"), say("NOPE")]) expect(answer.discount).toBe("0");
    expect(cartSummary(shop(), ["200"], { coupon: "SAVE10" }).total).toBe("200");
  });
  it("shows the field only while a code can work", () => {
    expect(couponsOpen(shop())).toBe(true);
    expect(couponsOpen({ discounts: shop().discounts.slice(1) })).toBe(false);
  });
});
