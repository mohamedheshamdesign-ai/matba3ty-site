import { body, handle } from "@/lib/http";
import { guardOrigin, rateLimit } from "@/lib/security";
import { afterReply, eventInput, forgetInput, forgetVisitor, reportEvent } from "@/lib/tracking/server";

/** The server's copy of a moment on a public page. The page never waits for
 * it, and what it is worth is worked out here from the shop's own prices. */
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("tracking-event-ip", 120, 600);
    // A second limit for the whole shop, so many addresses cannot fill it.
    await rateLimit("tracking-event-all", 3000, 600, "shop");
    const input = eventInput.parse(await body(request));
    const headers = new Headers(request.headers);
    afterReply(() => reportEvent(headers, input));
    return new Response(null, { status: 204 });
  });
}
/** «لأ شكرًا» after a yes: what was kept for this visitor goes. */
export async function DELETE(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("tracking-forget-ip", 20, 600);
    await forgetVisitor(forgetInput.parse(await body(request)).eventIds);
    return new Response(null, { status: 204 });
  });
}
