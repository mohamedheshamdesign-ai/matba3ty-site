import { body, handle, json } from "@/lib/http";
import { guardOrigin, rateLimit, staff } from "@/lib/security";
import { testPlatform } from "@/lib/tracking/admin";

export function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("marketing");
    await rateLimit("tracking-test", 20, 600, person.id);
    return json(await testPlatform(person, await body(request), request.headers.get("user-agent") ?? ""));
  });
}
