import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { hasAuthChange } from "./auth-policy";
import { permissions, type Permission, type Staff } from "./schema";
import { currentStaff, HttpError } from "./security";
import { audit, isDemo, mutate, readState, supabase } from "./storage";

const password = z.string().min(12).max(128);
const permissionList = z.array(z.enum(permissions))
  .transform((list) => permissions.filter((item) => list.includes(item)));

export const newStaffSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(120),
    username: z.string().trim().toLowerCase().regex(/^[a-z0-9_-]{3,32}$/),
    email: z.email().max(200),
    password,
    role: z.enum(["owner", "sales"]),
    permissions: permissionList,
  })
  .refine((input) => input.role === "owner" || input.permissions.length > 0,
    "اختار حاجة واحدة على الأقل يقدر الحساب يشتغل عليها.");

/** A limited account always stores its exact list. An empty list means the
 * old role defaults, so it is never written for a new account. */
function ownerOnly(person: Staff) {
  if (person.role !== "owner")
    throw new HttpError(403, "إضافة الحسابات وكلمات المرور للمدير الرئيسي بس.");
}

/** The first sign-in with a password someone else chose must replace it. The
 * new credential version also ends every session opened with the old one. */
export const temporaryPasswordPolicy = () => ({
  must_change_password: true,
  credential_version: randomBytes(32).toString("hex"),
});

function usernameFree(staff: Staff[], username: string) {
  if (staff.some((item) => item.username === username))
    throw new HttpError(409, "اسم الدخول ده مستخدم لحساب تاني. اختار اسم غيره.");
}

export async function createStaff(person: Staff, raw: unknown) {
  ownerOnly(person);
  const input = newStaffSchema.parse(raw);
  usernameFree((await readState()).staff, input.username);
  let id: string = randomUUID();
  if (!isDemo()) {
    const { data, error } = await supabase().auth.admin.createUser({
      email: input.email,
      password: input.password,
      email_confirm: true,
      app_metadata: temporaryPasswordPolicy(),
    });
    if (error || !data.user)
      throw new HttpError(400, "تعذّر إنشاء الحساب. اتأكد إن البريد مش مستخدم قبل كده.");
    id = data.user.id;
  }
  const record: Staff = {
    id,
    name: input.name,
    username: input.username,
    role: input.role,
    permissions: input.role === "owner" ? [] : input.permissions as Permission[],
    active: true,
  };
  try {
    await mutate((state) => {
      ownerOnly(currentStaff(state.staff, person, "staff", state.authChanges));
      usernameFree(state.staff, record.username!);
      state.staff.push(record);
      audit(state, person.name, "staff.created", id);
    });
  } catch (error) {
    // Do not leave a login behind that the dashboard does not list. When the
    // record did reach the store, only the reply was lost: keep both.
    if (!isDemo()) {
      const saved = await readState().then((state) => state.staff.some((item) => item.id === id), () => true);
      if (!saved) await supabase().auth.admin.deleteUser(id).catch(() => undefined);
    }
    throw error;
  }
  return { ok: true, id };
}

export async function resetStaffPassword(person: Staff, raw: unknown) {
  ownerOnly(person);
  const input = z.strictObject({ id: z.uuid(), password }).parse(raw);
  if (input.id === person.id)
    throw new HttpError(400, "غيّر كلمة مرورك من أدوات الحساب بعد تأكيد الحالية.");
  const state = await readState();
  if (!state.staff.some((item) => item.id === input.id))
    throw new HttpError(404, "الحساب ده مش موجود.");
  if (hasAuthChange(state.authChanges, input.id))
    throw new HttpError(409, "الحساب ده بيغيّر كلمة المرور دلوقتي. استنى شوية وجرّب تاني.");
  if (!isDemo()) {
    const admin = supabase().auth.admin;
    const current = await admin.getUserById(input.id);
    if (current.error || !current.data.user)
      throw new HttpError(400, "تعذّر تغيير كلمة المرور. راجع الحساب وحاول تاني.");
    const { error } = await admin.updateUserById(input.id, {
      password: input.password,
      app_metadata: { ...current.data.user.app_metadata, ...temporaryPasswordPolicy() },
    });
    if (error) throw new HttpError(400, "تعذّر تغيير كلمة المرور. راجع الحساب وحاول تاني.");
  }
  await mutate((next) => {
    audit(next, person.name, "staff.password_reset", input.id);
  });
  return { ok: true };
}
