import { body, handle, json } from "@/lib/http";
import { guardOrigin, HttpError, staff } from "@/lib/security";
import { resetStaffPassword } from "@/lib/staff-access";
import { isStaging } from "@/lib/staging";

// The super admin sets a temporary password for another account and hands it
// over in person; the system never sends or shows passwords. Changing your
// own password goes through the verified self-service flow instead.
export async function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("staff");
    if (isStaging()) throw new HttpError(403, "إدارة الحسابات متوقفة في نسخة المعاينة.");
    return json(await resetStaffPassword(person, await body(request)));
  });
}
