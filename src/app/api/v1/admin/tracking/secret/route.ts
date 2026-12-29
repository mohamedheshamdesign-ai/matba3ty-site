import { body, handle, json } from "@/lib/http";
import { guardOrigin, rateLimit, staff } from "@/lib/security";
import { removeSecret, saveSecret } from "@/lib/tracking/admin";

// Write only: a saved token can be replaced or removed, never read back.
export function PUT(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("marketing");
    await rateLimit("tracking-secret", 30, 600, person.id);
    return json(await saveSecret(person, await body(request)));
  });
}
export function DELETE(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    return json(await removeSecret(await staff("marketing"), await body(request)));
  });
}
