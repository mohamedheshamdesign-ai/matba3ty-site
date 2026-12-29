import { feedHeaders, feedXml, productFeed } from "@/lib/product-feeds";
import { readState } from "@/lib/storage";

export const dynamic = "force-dynamic";
export async function GET() {
  return new Response(feedXml(productFeed((await readState()).config).items), { headers: feedHeaders("application/xml") });
}
