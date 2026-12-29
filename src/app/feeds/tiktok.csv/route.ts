import { feedCsv, feedHeaders, productFeed } from "@/lib/product-feeds";
import { readState } from "@/lib/storage";

export const dynamic = "force-dynamic";
export async function GET() {
  return new Response(feedCsv(productFeed((await readState()).config).items, "tiktok"), { headers: feedHeaders("text/csv") });
}
