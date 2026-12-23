import { publicCatalogForState } from "@/lib/pricing";
import { readState } from "@/lib/storage";
import { handle, json } from "@/lib/http";
import { listingPage, parseListingQuery } from "@/lib/listing";

// Card-page endpoint behind the server-sliced listing (I-1): the first
// 24 cards ride in the HTML, «اعرض منتجات أكتر», filter/sort changes and
// header search suggestions fetch further card pages from here. Search
// and filters always run over the full catalog on the server.
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handle(async () => {
    const params = new URL(request.url).searchParams;
    const limit = Number(params.get("limit"));
    const catalog = publicCatalogForState(await readState());
    return json(
      listingPage(catalog, {
        ...parseListingQuery(params),
        limit: Number.isFinite(limit) && limit > 0 ? limit : undefined,
      }),
    );
  });
}
