import { body, handle, json } from "@/lib/http";
import { guardOrigin, rateLimit, staff } from "@/lib/security";
import { saveTracking, trackingAdmin } from "@/lib/tracking/admin";

export function GET() {
  return handle(async () => json(await trackingAdmin(await staff("marketing"))));
}
export function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("marketing");
    await rateLimit("tracking-settings", 300, 600, person.id);
    return json(await saveTracking(person, await body(request)));
  });
}
