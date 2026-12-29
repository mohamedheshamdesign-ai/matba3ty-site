import { body, handle } from "@/lib/http";
import { guardOrigin, rateLimit } from "@/lib/security";
import { afterReply, eventInput, reportEvent } from "@/lib/tracking/server";

/** The server's copy of a moment on a public page. The page never waits for
 * it, and what it is worth is worked out here from the shop's own prices. */
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("tracking-event-ip", 120, 600);
    const input = eventInput.parse(await body(request));
    const headers = new Headers(request.headers);
    afterReply(() => reportEvent(headers, input));
    return new Response(null, { status: 204 });
  });
}
