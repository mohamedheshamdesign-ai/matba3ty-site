import "server-only";
import { randomBytes } from "node:crypto";
import type { User } from "@supabase/supabase-js";
import { parseVerifiedStaffClaims, sameCredentialVersion, verifiedStaffTokenMatches } from "./auth-policy";
import { plainNumber } from "./number-input";
import { digest, HttpError, rateLimit } from "./security";
import { audit, mutate, supabase, type State } from "./storage";

// The second step of signing in (a code from a phone app) and the list of
// devices an account signed in from. Supabase Auth keeps the app's secret.
// The shop keeps the recovery codes, hashed, and they exist before the second
// step is switched on, so a lost phone never locks anyone out.

export interface RecoveryCodes { userId: string; hashes: string[]; /** The second step is on for this account. */ on?: true }
export interface Login { id: string; userId: string; name: string; at: string; until: string; ended?: true }

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** Eighty random bits each, in a shape that is easy to copy by hand. */
export const newRecoveryCodes = () => Array.from({ length: 8 }, () =>
  [...randomBytes(16)].map((byte) => alphabet[byte % 32]).join("").match(/.{4}/g)!.join("-"));
/** "123 456" and "١٢٣٤٥٦" are both the phone's code. */
export const phoneCode = (value: string) => {
  const digits = plainNumber(value).replace(/[\s-]/g, "");
  return /^\d{6}$/.test(digits) ? digits : undefined;
};
const tidyCode = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const hashCode = (userId: string, code: string) => digest(`matba3ty.recovery.v1:${userId}:${tidyCode(code)}`);

export const verifiedFactors = (user: Pick<User, "factors">) => (user.factors ?? []).filter((factor) => factor.status === "verified");
/** A password alone is not enough for an account with the second step. */
export const missingSecondStep = (user: Pick<User, "factors">, token: string) =>
  verifiedFactors(user).length > 0 && parseVerifiedStaffClaims(token)?.aal !== "aal2";

/* ---------- Devices ---------- */
export function deviceName(agent: string | null) {
  const text = agent ?? "";
  const browser = /Edg\//.test(text) ? "إيدج" : /OPR\/|Opera/.test(text) ? "أوبرا" : /SamsungBrowser/.test(text) ? "متصفح سامسونج"
    : /Firefox|FxiOS/.test(text) ? "فايرفوكس" : /Chrome|CriOS/.test(text) ? "كروم" : /Safari/.test(text) ? "سفاري" : "متصفح";
  const system = /iPhone/.test(text) ? "آيفون" : /iPad/.test(text) ? "آيباد" : /Android/.test(text) ? "أندرويد"
    : /Windows/.test(text) ? "ويندوز" : /Mac OS X|Macintosh/.test(text) ? "ماك" : /Linux/.test(text) ? "لينكس" : "جهاز مش معروف";
  return `${browser} على ${system}`;
}
export const loginId = (token: string) => {
  const session = parseVerifiedStaffClaims(token)?.session_id;
  return session ? digest(`matba3ty.login.v1:${session}`) : undefined;
};
const PER_PERSON = 10;
/** Keeps the last ten for each account, and any that could still be open. */
export function addLogin(logins: Login[] | undefined, next: Login, now = new Date().toISOString()) {
  const all = [next, ...(logins ?? []).filter((item) => item.id !== next.id)];
  let mine = 0;
  return all.filter((item) => item.userId !== next.userId || ++mine <= PER_PERSON || item.until > now).slice(0, 300);
}
/** Best effort: a full or busy database must not keep someone out. */
export async function recordLogin(userId: string, token: string, seconds: number, agent: string | null) {
  const id = loginId(token);
  if (!id) return;
  const now = new Date();
  const login: Login = { id, userId, name: deviceName(agent), at: now.toISOString(), until: new Date(now.getTime() + seconds * 1000).toISOString() };
  await mutate((state) => { state.logins = addLogin(state.logins, login); }).catch(() => console.error("[login list] not saved"));
}
export const loginEnded = (state: Pick<State, "logins">, token: string) => {
  const id = loginId(token);
  return !!id && !!state.logins?.some((item) => item.id === id && item.ended);
};
export function devicesOf(state: Pick<State, "logins">, userId: string, token: string | null, now = new Date().toISOString()) {
  const current = token ? loginId(token) : undefined;
  return (state.logins ?? []).filter((item) => item.userId === userId).map((item) => ({
    id: item.id, name: item.name, at: item.at, current: item.id === current, open: !item.ended && item.until > now,
  }));
}
export type Device = ReturnType<typeof devicesOf>[number];

/* ---------- The second step ---------- */
export type SignedIn = { client: ReturnType<typeof supabase>; token: string; seconds: number; user: User };
const wrongPassword = "كلمة المرور مش صح.";
export const wrongCode = "الكود مش صح أو وقته عدّى. افتح التطبيق واكتب الكود اللي ظاهر دلوقتي.";
export const leaveQuietly = (token: string) => supabase().auth.admin.signOut(token, "local").catch(() => undefined);

/** Checks the password again before anything about the account changes. The
 * caller must end this extra session. */
export async function confirmPassword(user: User, password: string): Promise<SignedIn> {
  if (!user.email) throw new HttpError(401, wrongPassword);
  const client = supabase();
  const { data, error } = await client.auth.signInWithPassword({ email: user.email, password });
  if (error || !data.session || data.user?.id !== user.id) throw new HttpError(401, wrongPassword);
  return { client, token: data.session.access_token, seconds: data.session.expires_in, user: data.user };
}

/** Turns a password session into one that also passed the phone's code. */
export async function passCode(signedIn: SignedIn, factorId: string, code: string): Promise<SignedIn> {
  await rateLimit("login-code", 10, 900, signedIn.user.id);
  const { data, error } = await signedIn.client.auth.mfa.challengeAndVerify({ factorId, code });
  if (error || !data?.access_token) throw new HttpError(401, wrongCode);
  const checked = await supabase().auth.getUser(data.access_token);
  const user = checked.data.user;
  if (checked.error || !user || user.id !== signedIn.user.id || !sameCredentialVersion(user.app_metadata, signedIn.user.app_metadata) ||
      !verifiedStaffTokenMatches(data.access_token, user) || missingSecondStep(user, data.access_token))
    throw new HttpError(401, wrongCode);
  return { ...signedIn, token: data.access_token, seconds: data.expires_in, user };
}

export async function removeFactors(userId: string, factors: { id: string }[]) {
  for (const factor of factors) {
    const { error } = await supabase().auth.admin.mfa.deleteFactor({ id: factor.id, userId });
    if (error) throw new HttpError(503, "ماقدرناش نغيّر التحقق دلوقتي. جرّب تاني بعد شوية.");
  }
}

/** The way back in without the phone: one saved code switches the second step
 * off, and the password then opens the account as before. */
export async function recover(signedIn: SignedIn, state: Pick<State, "recoveryCodes">, code: string): Promise<SignedIn> {
  const { user } = signedIn;
  // Counted apart from the phone codes, so somebody guessing those cannot
  // also close the way back in.
  await rateLimit("login-recovery", 10, 900, user.id);
  const hash = hashCode(user.id, code);
  if (!state.recoveryCodes?.some((item) => item.userId === user.id && item.hashes.includes(hash))) throw new HttpError(401, "كود الاستعادة مش صح أو اتستخدم قبل كده.");
  // The factor goes first. If the answer is lost, the same code still works.
  await removeFactors(user.id, verifiedFactors(user));
  const checked = await supabase().auth.getUser(signedIn.token);
  if (checked.error || !checked.data.user || checked.data.user.id !== user.id || verifiedFactors(checked.data.user).length)
    throw new HttpError(503, "ماقدرناش نكمّل الاستعادة. جرّب نفس الكود تاني.");
  await mutate((now) => {
    now.recoveryCodes = now.recoveryCodes?.filter((item) => item.userId !== user.id);
    audit(now, now.staff.find((person) => person.id === user.id)?.name ?? user.id, "account.second-step.recovered", user.id);
  });
  return { ...signedIn, user: checked.data.user };
}

export function keepCodes(state: Pick<State, "recoveryCodes">, userId: string, codes: string[], on: boolean) {
  state.recoveryCodes = [...(state.recoveryCodes ?? []).filter((item) => item.userId !== userId),
    { userId, hashes: codes.map((code) => hashCode(userId, code)), ...(on && { on: true as const }) }];
}
