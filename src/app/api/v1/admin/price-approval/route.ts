import { z } from "zod";
import { updateSection } from "@/lib/admin";
import { body, handle, json } from "@/lib/http";
import { revalidateShop } from "@/lib/revalidate-shop";
import type { ShopConfig } from "@/lib/schema";
import { guardOrigin, staff } from "@/lib/security";

/** Approve the prices of the named products as they are saved now, or take
 * an approval back. No price changes here. */
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("catalog");
    const { ids, approved, version } = z.strictObject({
      ids: z.array(z.string().max(70)).min(1).max(500),
      approved: z.boolean(),
      version: z.string().length(64),
    }).parse(await body(request));
    const named = new Set(ids);
    const saved = await updateSection(person, "products", (products: ShopConfig["products"]) =>
      products.map((product) => !named.has(product.id) ? product
        : approved
          ? { ...product, seededPrice: false, approvedPrice: "", combinationPrices: product.combinationPrices.map((entry) => ({ ...entry, seeded: false })) }
          : { ...product, seededPrice: true }), version,
      { action: approved ? "config.prices.approved" : "config.prices.withdrawn", details: ids.join(", ").slice(0, 1000) });
    revalidateShop();
    return json(saved);
  });
}
