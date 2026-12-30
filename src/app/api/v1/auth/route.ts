import { cookies } from "next/headers";
import { z } from "zod";
import type { User } from "@supabase/supabase-js";
import { body, handle, json } from "@/lib/http";
import { hasAuthChange, passwordChangeRequired, sameCredentialVersion, verifiedStaffTokenMatches } from "@/lib/auth-policy";
import { missingSecondStep, passCode, phoneCode, recordLogin, recover, verifiedFactors, type SignedIn } from "@/lib/account-security";
import { authenticatedStaff, digest, guardOrigin, HttpError, rateLimit, setLoginCookies, staffLoginCookie } from "@/lib/security";
import { isDemo, readState, supabase } from "@/lib/storage";

export async function GET() {
  return handle(async () => {
    const identity = await authenticatedStaff({ allowPasswordChange: true });
    return json({
      passwordChangeRequired: !identity.demo && passwordChangeRequired(identity.user.app_metadata),
      accountRecoveryRequired: identity.accountRecoveryRequired,
      scope: digest(JSON.stringify([identity.person.id, identity.person.role, identity.person.permissions, identity.person.active])),
    });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("login", 8, 900);
    const input = z
      .object({ email: z.string().max(200), password: z.string().max(300), code: z.string().trim().max(40).optional() })
      .parse(await body(request));
    const jar = await cookies();
    const options = {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict" as const,
      path: "/",
      maxAge: 3600,
    };
    if (isDemo()) {
      const username = input.email.trim().toLowerCase();
      const member = (await readState()).staff.find((item) => item.username === username);
      if (member && !member.active) throw new HttpError(401, "الحساب ده موقوف.");
      jar.set("mt_demo", member?.id ?? "owner", options);
      return json({ ok: true });
    }
    const client = supabase();
    const before = await readState();
    const identifier = input.email.trim().toLowerCase();
    const byEmail = identifier.includes("@");
    let beforeUser: User | undefined;
    // Email is not stored in the staff registry. Resolve only registered active
    // Auth identities, never a client-supplied ID, before verifying a password.
    for (const person of before.staff.filter((item) => item.active &&
      (byEmail || item.username === identifier))) {
      const account = await client.auth.admin.getUserById(person.id);
      const candidate = account.data.user;
      if (!account.error && candidate?.email &&
          (!byEmail || candidate.email.toLowerCase() === identifier)) {
        beforeUser = candidate;
        break;
      }
    }
    if (!beforeUser?.email) throw new HttpError(401, "راجع البيانات وحاول تاني.");
    const wasLocked = hasAuthChange(before.authChanges, beforeUser.id);
    const { data, error } = await client.auth.signInWithPassword({ email: beforeUser.email, password: input.password });
    if (error || !data.session || !data.user)
      throw new HttpError(401, "راجع البيانات وحاول تاني.");
    let granted = false;
    let entered: SignedIn = { client, token: data.session.access_token, seconds: data.session.expires_in, user: data.user };
    try {
      const verified = await supabase().auth.getUser(data.session.access_token);
      const user = verified.data.user;
      if (
        verified.error || !user || user.id !== beforeUser.id || user.id !== data.user.id ||
        !sameCredentialVersion(beforeUser.app_metadata, data.user.app_metadata) ||
        !sameCredentialVersion(beforeUser.app_metadata, user.app_metadata) ||
        !verifiedStaffTokenMatches(data.session.access_token, user)
      )
        throw new HttpError(401, "راجع البيانات وحاول تاني.");
      const state = await readState();
      if (!state.staff.some((person) => person.id === user.id && person.active))
        throw new HttpError(401, "راجع البيانات وحاول تاني.");
      if (wasLocked || hasAuthChange(state.authChanges, user.id))
        return json({ error: "يلزم استعادة الحساب قبل المتابعة.", accountRecoveryRequired: true }, 409);
      entered.user = user;
      if (missingSecondStep(user, entered.token)) {
        if (!input.code) return json({ ok: false, codeRequired: true });
        const fromPhone = phoneCode(input.code);
        entered = fromPhone
          ? await passCode(entered, verifiedFactors(user)[0].id, fromPhone)
          : await recover(entered, state, input.code);
      }
      setLoginCookies(jar, entered.token, entered.user, entered.seconds);
      granted = true;
      // A first sign-in only changes its password and is asked in again.
      if (!passwordChangeRequired(user.app_metadata))
        await recordLogin(user.id, entered.token, entered.seconds, request.headers.get("user-agent"));
      return json({
        ok: true,
        passwordChangeRequired: passwordChangeRequired(user.app_metadata),
        accountRecoveryRequired: false,
      });
    } finally {
      if (!granted)
        await supabase().auth.admin.signOut(data.session.access_token, "local").catch(() => undefined);
    }
  });
}
export async function DELETE(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const jar = await cookies();
    const token = jar.get("mt_access")?.value;
    try {
      if (token && !isDemo()) {
        const client = supabase();
        const revoked = await client.auth.admin.signOut(token, "global");
        if (revoked.error) return json({ ok: false, localSignedOut: true, globalRevocationUnconfirmed: true,
          error: "تم الخروج من هذا المتصفح. تعذّر تأكيد إنهاء الجلسات الأخرى؛ راجع مسؤول الحساب." }, 503);
      }
    } finally {
      jar.delete("mt_access");
      jar.delete(staffLoginCookie);
      jar.delete("mt_demo");
    }
    return json({ ok: true });
  });
}
