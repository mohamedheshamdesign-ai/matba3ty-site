import { handle, json } from "@/lib/http";
import { testNotifications } from "@/lib/notifications";
import { guardOrigin, rateLimit, staff } from "@/lib/security";

/** Sends one test message to the owner's own channels. */
export function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("settings");
    await rateLimit("notification-test", 6, 600, person.id);
    return json(await testNotifications());
  });
}
