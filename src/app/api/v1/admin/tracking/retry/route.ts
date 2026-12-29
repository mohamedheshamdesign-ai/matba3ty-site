import { body, handle, json } from "@/lib/http";
import { guardOrigin, rateLimit, staff } from "@/lib/security";
import { retryEvent } from "@/lib/tracking/admin";

export function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("marketing");
    await rateLimit("tracking-retry", 60, 600, person.id);
    return json(await retryEvent(person, await body(request)));
  });
}
