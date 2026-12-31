import { cookies } from "next/headers";
import { body, handle } from "@/lib/http";
import { guardOrigin, rateLimit } from "@/lib/security";
import { shownEntries } from "@/lib/offer-products";
import { countMoment, isMachine, momentInput } from "@/lib/shop-counts";
import { readState } from "@/lib/storage";

/** Adds one to today's total of visits or of a product's page. */
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const input = momentInput.parse(await body(request));
    const done = new Response(null, { status: 204 });
    const jar = await cookies();
    // The team opening its own shop is not a customer.
    if (jar.has("mt_access") || jar.has("mt_demo") || isMachine(request.headers.get("user-agent"))) return done;
    await rateLimit("count-ip", 120, 600);
    // Only a product customers can open: made-up names would fill the table.
    if (input.kind === "product" && !shownEntries((await readState()).config).some((product) => product.slug === input.product)) return done;
    await countMoment(input);
    return done;
  });
}
