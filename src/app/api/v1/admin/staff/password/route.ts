import { z } from "zod";
import { body, handle, json } from "@/lib/http";
import { guardOrigin, HttpError, staff } from "@/lib/security";
import { isStaging } from "@/lib/staging";
import { isPrelaunch } from "@/lib/prelaunch";
import { audit, isDemo, mutate, readState, supabase } from "@/lib/storage";

// Owner sets a new password for a limited account (he hands it over himself;
// the system never sends or shows passwords). Own password changes go
// through the verified self-service flow instead.
export async function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("staff");
    if (person.role !== "owner")
      throw new HttpError(403, "تغيير كلمات مرور الحسابات للمدير فقط.");
    if (isStaging() || isPrelaunch())
      throw new HttpError(403, "إدارة الحسابات متوقفة خلال المعاينة والإطلاق الأولي.");
    const input = z
      .object({ id: z.uuid(), password: z.string().min(12).max(200) })
      .parse(await body(request));
    if (input.id === person.id)
      throw new HttpError(400, "غيّر كلمة مرورك من أدوات الحساب بعد تأكيد الحالية.");
    const state = await readState();
    const target = state.staff.find((item) => item.id === input.id);
    if (!target) throw new HttpError(404, "الحساب ده مش موجود.");
    if (!isDemo()) {
      const { error } = await supabase().auth.admin.updateUserById(input.id, {
        password: input.password,
      });
      if (error) throw new HttpError(400, "تعذّر تغيير كلمة المرور. راجع الحساب وحاول تاني.");
    }
    await mutate((next) => {
      audit(next, person.name, "staff.password_reset", input.id);
    });
    return json({ ok: true });
  });
}
