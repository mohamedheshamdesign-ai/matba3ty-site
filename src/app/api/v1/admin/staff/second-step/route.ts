import { z } from "zod";
import { removeFactors } from "@/lib/account-security";
import { body, handle, json } from "@/lib/http";
import { currentStaff, guardOrigin, HttpError, isOwner, rateLimit, staff } from "@/lib/security";
import { audit, isDemo, mutate, readState, supabase } from "@/lib/storage";

/** The owner lets somebody who lost their phone back in. */
export async function DELETE(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const actor = await staff("staff");
    const { id } = z.strictObject({ id: z.uuid() }).parse(await body(request));
    const state = await readState();
    if (!isOwner(currentStaff(state.staff, actor, "staff", state.authChanges))) throw new HttpError(403, "ده للسوبر أدمن بس.");
    if (id === actor.id) throw new HttpError(400, "حسابك أنت بتغيّره من «حسابي وأمانه».");
    if (!state.staff.some((person) => person.id === id)) throw new HttpError(404, "الحساب مش موجود.");
    await rateLimit("second-step-reset", 10, 900, actor.id);
    if (!isDemo()) {
      const { data, error } = await supabase().auth.admin.getUserById(id);
      if (error || !data.user) throw new HttpError(503, "ماقدرناش نوصل للحساب دلوقتي. جرّب تاني.");
      await removeFactors(id, data.user.factors ?? []);
    }
    await mutate((now) => {
      const owner = currentStaff(now.staff, actor, "staff", now.authChanges);
      if (!isOwner(owner)) throw new HttpError(403, "ده للسوبر أدمن بس.");
      now.recoveryCodes = now.recoveryCodes?.filter((item) => item.userId !== id);
      audit(now, owner.name, "account.second-step.reset", id);
    });
    return json({ ok: true });
  });
}
