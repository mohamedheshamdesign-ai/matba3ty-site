import { body, handle, json } from "@/lib/http";
import { currentStaff, guardOrigin, staff } from "@/lib/security";
import { mutate } from "@/lib/storage";
import { offerQuote } from "@/lib/quotations";

export function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const actor = await staff("orders");
    const input = await body(request);
    return json(await mutate((state) => offerQuote(state, input, currentStaff(state.staff,actor,"orders",state.authChanges).name)));
  });
}
