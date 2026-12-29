import { handle } from "@/lib/http";
import { readState } from "@/lib/storage";
import { isStaging } from "@/lib/staging";
import { afterReply, sendWaiting } from "@/lib/tracking/server";
import { defaultTracking, publicTracking, readTracking } from "@/lib/tracking/settings";

export const dynamic = "force-dynamic";
// The numbers and switches the shop's own pages need, and nothing else. Kept
// for half a minute near the visitor, so a save shows within a minute without
// a rebuild and without one database read per visit.
export function GET() {
  return handle(async () => {
    const settings = isStaging() ? defaultTracking() : readTracking((await readState()).tracking);
    // The shop is open somewhere, so it is a good moment for what waits.
    afterReply(() => sendWaiting(settings));
    return Response.json(publicTracking(settings), { headers: { "Cache-Control": "public, max-age=0, s-maxage=30, stale-while-revalidate=30" } });
  });
}
