import { linePricesInput, priceLines } from "@/lib/line-prices";
import { body, handle, json } from "@/lib/http";
import { guardOrigin, rateLimit } from "@/lib/security";
import { readState } from "@/lib/storage";

// Current price of the open product or of every cart line. Display only: it never
// creates an order and never returns costs.
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("line-prices-ip", 300, 60);
    const { lines } = linePricesInput.parse(await body(request));
    return json({ lines: priceLines((await readState()).config, lines) });
  });
}
