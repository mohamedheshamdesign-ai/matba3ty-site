import { body, handle, json } from "@/lib/http";
import { saveJob } from "@/lib/job-management";
import { currentStaff, guardOrigin, staff } from "@/lib/security";
import { mutate } from "@/lib/storage";

export function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const actor = await staff("orders");
    const input = await body(request);
    return json(await mutate((state) => saveJob(state, input, currentStaff(state.staff,actor,"orders",state.authChanges).name)));
  });
}
