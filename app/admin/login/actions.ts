"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { login, purgeExpiredSessions, setSessionCookie } from "@/lib/auth";
import { clientIp, loginRateLimit } from "@/lib/rate-limit";
import { formString } from "@/lib/validation";

export type LoginState = { error?: string };

export async function loginAction(
  _previous: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = formString(formData, "email", 254).toLowerCase();
  const password = formString(formData, "password", 200);
  const ip = clientIp(await headers());
  // Two buckets, both always incremented: one per account+IP against password
  // guessing, and one per IP so an attacker cannot bypass the limit by
  // rotating email addresses. A denied decision is made BEFORE the password is
  // verified, so an active lockout rejects even the correct password.
  const limit = loginRateLimit(ip, email);
  if (!limit.ok) {
    return { error: "محاولات دخول كثيرة. انتظر قليلاً ثم حاول مرة أخرى." };
  }
  if (!email || !password) return { error: "أدخل البريد وكلمة المرور." };

  const result = await login(email, password);
  if ("error" in result) return { error: result.error };

  purgeExpiredSessions();
  await setSessionCookie(result.token);
  redirect("/admin");
}
