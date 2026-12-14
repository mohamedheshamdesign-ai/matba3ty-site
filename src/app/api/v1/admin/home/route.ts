import { body, handle, json } from "@/lib/http";
import { guardOrigin, staff } from "@/lib/security";
import { mutate } from "@/lib/storage";
import { saveHome } from "@/lib/home-publishing";

export function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("settings");
    const input = await body(request);
    return json(await mutate(state => saveHome(state, input, person)));
  });
}
