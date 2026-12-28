import { body, handle, json } from "@/lib/http";
import { guardOrigin, HttpError, staff } from "@/lib/security";
import { saveStaff } from "@/lib/admin";
import { createStaff } from "@/lib/staff-access";
import { isStaging } from "@/lib/staging";

export async function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    return json(await saveStaff(await staff("staff"), await body(request)));
  });
}

// Only the super admin (role "owner") adds accounts, on the public site too
// (owner decision, 2026-12-28). The shared staging copy stays closed.
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("staff");
    if (isStaging()) throw new HttpError(403, "إضافة الحسابات متوقفة في نسخة المعاينة.");
    return json(await createStaff(person, await body(request)));
  });
}
