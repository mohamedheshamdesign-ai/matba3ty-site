import { cookies } from "next/headers";
import { body, handle } from "@/lib/http";
import { guardOrigin, rateLimit } from "@/lib/security";
import { countMoment, isMachine, momentInput } from "@/lib/shop-counts";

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
    await countMoment(input);
    return done;
  });
}
