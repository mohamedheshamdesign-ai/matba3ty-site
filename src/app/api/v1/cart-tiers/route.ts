import { publicCatalogForState } from "@/lib/pricing";
import { readState } from "@/lib/storage";
import { cartTiersFor } from "@/lib/cart-tiers";
import { handle, json } from "@/lib/http";

export const dynamic = "force-dynamic";

// Real quantity tiers for the products already in the visitor's cart, so
// cart quantity +/- re-prices from the product's own combination table
// without shipping the whole catalog in the cart page. Public prices
// only — the same combination prices the product page shows.
export async function GET(request: Request) {
  return handle(async () => {
    const ids = (new URL(request.url).searchParams.get("ids") ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
      .slice(0, 20);
    if (!ids.length) return json({ tiers: [] });
    const catalog = publicCatalogForState(await readState());
    return json({ tiers: cartTiersFor(catalog, ids) });
  });
}
