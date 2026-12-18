import { body, handle, json } from "@/lib/http";
import { guardOrigin, staff } from "@/lib/security";
import { readState } from "@/lib/storage";
import { lineSchema } from "@/lib/schema";
import { priceLine } from "@/lib/pricing";
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await staff("catalog");
    const input = lineSchema.parse(await body(request));
    const config = (await readState()).config;
    const product = config.products.find((p) => p.id === input.productId);
    if (product) product.active = true;
    const result = priceLine(config, input, { staffTechnical: true });
    return json({
      price: result.price,
      cost: result.cost,
      profit: result.profit,
      options: result.options,
      snapshot: result.snapshot,
    });
  });
}
