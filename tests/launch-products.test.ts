import { describe, expect, it } from "vitest";
import { keepLaunchOnly, LAUNCH_PRODUCT_IDS, outsideLaunch } from "@/lib/launch-products";
import { isShown } from "@/lib/product-visibility";
import { demoConfig } from "@/lib/seed";

describe("first launch product set", () => {
  const products = keepLaunchOnly(demoConfig.products);

  it("shows only the launch products and keeps every record", () => {
    expect(products).toHaveLength(demoConfig.products.length);
    expect(outsideLaunch(products)).toEqual([]);
    for (const product of products.filter(isShown)) expect(LAUNCH_PRODUCT_IDS.has(product.id)).toBe(true);
  });

  it("changes nothing but visibility on the drafted products", () => {
    products.forEach((product, index) => {
      const before = demoConfig.products[index];
      if (product === before) return;
      expect({ ...product, active: before.active, inquiries: before.inquiries, hidden: before.hidden })
        .toEqual({ ...before, hidden: before.hidden });
    });
  });

  it("never publishes a launch product the owner has archived", () => {
    const archived = demoConfig.products.map((product) =>
      product.id === "flyers" ? { ...product, active: false, inquiries: false, hidden: true } : product);
    expect(isShown(keepLaunchOnly(archived).find((product) => product.id === "flyers")!)).toBe(false);
  });
});
