import { cookies, headers } from "next/headers";
import { z } from "zod";
import {
  confirmPassword, devicesOf, keepCodes, leaveQuietly, loginId, newRecoveryCodes, passCode, recordLogin, removeFactors, verifiedFactors,
} from "@/lib/account-security";
import { body, handle, json } from "@/lib/http";
import { authenticatedStaff, currentStaff, guardOrigin, HttpError, rateLimit, setLoginCookies } from "@/lib/security";
import { audit, mutate, readState, supabase } from "@/lib/storage";

const password = z.string().min(1).max(300);
const input = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("start"), password }),
  z.strictObject({ action: z.literal("confirm"), password, code: z.string().trim().regex(/^\d{6}$/, "اكتب الكود المكوّن من 6 أرقام.") }),
  z.strictObject({ action: z.literal("codes"), password }),
  z.strictObject({ action: z.literal("off"), password }),
  z.strictObject({ action: z.literal("end"), id: z.string().regex(/^[a-f0-9]{64}$/) }),
  z.strictObject({ action: z.literal("end-others") }),
]);

/** What this account's own page shows. */
export async function GET() {
  return handle(async () => {
    const identity = await authenticatedStaff(), state = await readState();
    return json({
      demo: identity.demo, secondStep: !identity.demo && verifiedFactors(identity.user).length > 0,
      codesReady: !!state.recoveryCodes?.some((item) => item.userId === identity.person.id && item.on),
      devices: devicesOf(state, identity.person.id, identity.token),
    });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const identity = await authenticatedStaff();
    if (identity.demo) throw new HttpError(404, "أمان الحساب بيشتغل على الموقع الحي بس.");
    const sent = input.parse(await body(request));
    const { user, token, person } = identity;
    await rateLimit("account-security", 20, 900, user.id);

    if (sent.action === "end" || sent.action === "end-others") {
      const current = loginId(token);
      await mutate((state) => {
        currentStaff(state.staff, person, undefined, state.authChanges);
        state.logins = state.logins?.map((item) => item.userId === user.id && item.id !== current && (sent.action === "end-others" || item.id === sent.id)
          ? { ...item, ended: true as const } : item);
      });
      // The list above already closes them here. A sign-in that never reached
      // the list ends only at the provider, so its answer matters.
      if (sent.action === "end-others") {
        const { error } = await supabase().auth.admin.signOut(token, "others");
        if (error) throw new HttpError(503, "خرّجنا الأجهزة اللي في القايمة، بس ماقدرناش نتأكد من غيرها. جرّب تاني بعد شوية.");
      }
      return json({ ok: true });
    }

    const signedIn = await confirmPassword(user, sent.password);
    let keep = false;
    try {
      const on = verifiedFactors(user).length > 0;
      const save = (codes: string[] | null, action?: string) => mutate((state) => {
        const { name } = currentStaff(state.staff, person, undefined, state.authChanges);
        if (codes) keepCodes(state, user.id, codes, on);
        else state.recoveryCodes = state.recoveryCodes?.filter((item) => item.userId !== user.id);
        if (action) audit(state, name, action, user.id);
      });
      switch (sent.action) {
        case "start": {
          if (on) throw new HttpError(409, "التحقق بخطوتين شغّال فعلًا.");
          // What an earlier unfinished try left behind.
          await removeFactors(user.id, (signedIn.user.factors ?? user.factors ?? []).filter((factor) => factor.status !== "verified"));
          const { data, error } = await signedIn.client.auth.mfa.enroll({ factorType: "totp", issuer: "Matba3ty", friendlyName: `matba3ty-${Date.now()}` });
          if (error || !data) throw new HttpError(503, "ماقدرناش نجهّز التحقق دلوقتي. حسابك زي ما هو، جرّب تاني بعد شوية.");
          // Saved before anything is switched on.
          const codes = newRecoveryCodes();
          await save(codes);
          return json({ qr: data.totp.qr_code, secret: data.totp.secret, codes });
        }
        case "confirm": {
          if (on) throw new HttpError(409, "التحقق بخطوتين شغّال فعلًا.");
          const factor = (signedIn.user.factors ?? []).filter((item) => item.status !== "verified").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
          const ready = (await readState()).recoveryCodes?.some((item) => item.userId === user.id && item.hashes.length > 0);
          if (!factor || !ready) throw new HttpError(409, "ابدأ التجهيز من الأول.");
          const passed = await passCode(signedIn, factor.id, sent.code);
          keep = true;
          await setLoginCookies(await cookies(), passed.token, passed.user, passed.seconds);
          await mutate((state) => {
            const { name } = currentStaff(state.staff, person, undefined, state.authChanges);
            state.recoveryCodes = state.recoveryCodes?.map((item) => item.userId === user.id ? { ...item, on: true as const } : item);
            audit(state, name, "account.second-step.on", user.id);
          });
          await recordLogin(user.id, passed.token, passed.seconds, (await headers()).get("user-agent"));
          return json({ ok: true });
        }
        case "codes": {
          if (!on) throw new HttpError(409, "شغّل التحقق بخطوتين الأول.");
          const codes = newRecoveryCodes();
          await save(codes, "account.second-step.codes");
          return json({ codes });
        }
        case "off":
          await removeFactors(user.id, user.factors ?? []);
          await save(null, "account.second-step.off");
          return json({ ok: true });
      }
    } finally {
      if (!keep) await leaveQuietly(signedIn.token);
    }
  });
}
