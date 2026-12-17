import { z } from "zod";
import { body, handle, json } from "@/lib/http";
import { reconcilePasswordChange } from "@/lib/setup";
import { digest, guardOrigin, HttpError, rateLimit } from "@/lib/security";
import { verifiedStaffTokenMatches } from "@/lib/auth-policy";
import { supabase, readState } from "@/lib/storage";
import { isPrelaunch } from "@/lib/prelaunch";
import { prelaunchConfig } from "@/lib/prelaunch-server";

const inputSchema = z.strictObject({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_-]{3,32}$/),
  password: z.string().min(1).max(300),
});

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    if (!isPrelaunch()) throw new HttpError(404, "استعادة الدخول غير متاحة.");
    await rateLimit("password-recovery-ip", 15, 900);
    const input = inputSchema.safeParse(await body(request));
    if (!input.success) throw new HttpError(400, "راجع البيانات وحاول تاني.");
    const state = await readState();
    const pending = state.authChanges?.[0];
    const person = pending && state.staff.find(member =>
      member.id === pending.userId && member.active && member.username === input.data.username);
    const client = supabase();
    const generic = () => new HttpError(401, "تعذّر تأكيد الحساب. راجع اسم المستخدم وكلمة المرور.");
    if (!pending || !person) throw generic();
    await rateLimit("password-recovery", 5, 900, digest(person.id));
    const account = await client.auth.admin.getUserById(person.id);
    const email = account.data.user?.email;
    if (account.error || !email) throw generic();
    const login = await client.auth.signInWithPassword({ email, password: input.data.password });
    const token = login.data.session?.access_token;
    try {
      if (login.error || !token || login.data.user?.id !== person.id) throw generic();
      const verified = await client.auth.getUser(token);
      if (verified.error || !verified.data.user || verified.data.user.id !== person.id ||
          !verifiedStaffTokenMatches(token, verified.data.user)) throw generic();
      const currentVersion = verified.data.user.app_metadata.credential_version;
      const versionMatches = (currentVersion ?? null) === pending.credentialVersion;
      const reservedWithoutCommit = pending.phase === "reserved" && versionMatches;
      const committedMarker = verified.data.user.app_metadata.password_change_id === pending.id &&
        verified.data.user.app_metadata.must_change_password === false &&
        typeof currentVersion === "string" && /^[a-f0-9]{64}$/.test(currentVersion) && !versionMatches;
      if (!reservedWithoutCommit && !committedMarker) throw generic();
      if (committedMarker) {
        const revoked = await client.auth.admin.signOut(token, "global");
        if (revoked.error) throw new HttpError(503, "تعذّر تأكيد إلغاء الجلسات السابقة. أعد المحاولة بنفس الحساب.");
      }
      const { project } = prelaunchConfig();
      await reconcilePasswordChange(client, project, pending);
      return json({ ok: true });
    } finally {
      if (token) await client.auth.admin.signOut(token, "local").catch(() => undefined);
    }
  });
}
