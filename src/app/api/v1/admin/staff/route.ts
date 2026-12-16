import { z } from "zod";
import { randomUUID } from "node:crypto";
import { body, handle, json } from "@/lib/http";
import { guardOrigin, HttpError, staff } from "@/lib/security";
import { saveStaff } from "@/lib/admin";
import { isStaging } from "@/lib/staging";
import { isPrelaunch } from "@/lib/prelaunch";
import { audit, isDemo, mutate, supabase } from "@/lib/storage";
export async function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    return json(await saveStaff(await staff("staff"), await body(request)));
  });
}
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("staff");
    if (isStaging() || isPrelaunch()) throw new HttpError(403, "إضافة الحسابات متوقفة خلال المعاينة والإطلاق الأولي.");
    const input = z
      .object({
        name: z.string().min(1).max(120),
        email: z.email(),
        password: z.string().min(12).max(100),
        role: z.enum(["owner", "accountant", "sales"]),
      })
      .parse(await body(request));
    if (person.role !== "owner" && input.role === "owner")
      throw new HttpError(403, "إضافة مالك للمالك فقط.");
    let id: string = randomUUID();
    if (!isDemo()) {
      const { data, error } = await supabase().auth.admin.createUser({
        email: input.email,
        password: input.password,
        email_confirm: true,
      });
      if (error || !data.user)
        throw new HttpError(
          400,
          "تعذّر إنشاء الحساب. راجع البريد أو حسابات Supabase.",
        );
      id = data.user.id;
    }
    await mutate((state) => {
      state.staff.push({
        id,
        name: input.name,
        role: input.role,
        permissions: [],
        active: true,
      });
      audit(state, person.name, "staff.created", id);
    });
    return json({ ok: true });
  });
}
