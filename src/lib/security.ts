import "server-only";
import { cookies, headers } from "next/headers";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { User } from "@supabase/supabase-js";
import { credentialVersion, hasAuthChange, parseVerifiedStaffClaims, passwordChangeRequired, verifiedStaffTokenMatches } from "./auth-policy";
import { isDemo, readState, supabase } from "./storage";
import type { Permission, Staff } from "./schema";
import { isStaging } from "./staging";
import { stagingConfig } from "./staging-server";
import { isPrelaunch } from "./prelaunch";
import { prelaunchConfig } from "./prelaunch-server";
import { loginEnded, missingSecondStep } from "./account-security";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export function sameHash(left: string, right: string) {
  const first = Buffer.from(left);
  const second = Buffer.from(right);
  return first.length === second.length && timingSafeEqual(first, second);
}
/** Any private code given for this record: the first one, or a later link. */
export function holdsCode(record: { tokenHash: string; moreTokenHashes?: string[] }, token: string) {
  const hash = digest(token);
  return [record.tokenHash, ...(record.moreTokenHashes ?? [])].some((known) => sameHash(known, hash));
}
export const staffLoginCookie = "mt_login_proof";
export function staffLoginProof(
  token: string,
  user: Pick<User, "id" | "app_metadata">,
): string {
  const claims = parseVerifiedStaffClaims(token);
  if (!claims || claims.exp <= Math.floor(Date.now() / 1000) || !verifiedStaffTokenMatches(token, user))
    throw new HttpError(401, "راجع البيانات وحاول تاني.");
  const preview = isStaging() ? stagingConfig() : isPrelaunch() ? prelaunchConfig() : undefined;
  const serviceKey = preview?.key ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) throw new HttpError(503, "راجع البيانات وحاول تاني.");
  const origin = preview?.origin ?? process.env.SITE_URL;
  if (!origin) throw new HttpError(503, "راجع البيانات وحاول تاني.");
  const key = createHmac("sha256", serviceKey)
    .update("matba3ty.staff.password-login.key.v1").digest();
  const payload = JSON.stringify([
    "matba3ty.staff.password-login.v1",
    isStaging() ? "staging" : isPrelaunch() ? "prelaunch" : "shop",
    new URL(origin).origin, user.id,
    credentialVersion(user.app_metadata), digest(token), claims.exp,
  ]);
  return createHmac("sha256", key).update(payload).digest("hex");
}
export function verifiedStaffLoginProof(
  proof: string | undefined,
  token: string,
  user: Pick<User, "id" | "app_metadata">,
): boolean {
  return !!proof && /^[a-f0-9]{64}$/.test(proof) &&
    sameHash(proof, staffLoginProof(token, user));
}
type Jar = Awaited<ReturnType<typeof cookies>>;
export function setLoginCookies(jar: Jar, token: string, user: Pick<User, "id" | "app_metadata">, seconds: number) {
  const options = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict" as const, path: "/", maxAge: seconds };
  const proof = staffLoginProof(token, user);
  jar.set("mt_access", token, options);
  jar.set(staffLoginCookie, proof, options);
}
/** `renew` starts the thirty days again, so a design uploaded today is not
 * lost with a session that began a month ago. */
export async function session(create = false, renew = false) {
  const jar = await cookies();
  let value = jar.get("mt_guest")?.value;
  if (value && !/^[a-f0-9]{64}$/.test(value)) value = undefined;
  if (create && (!value || renew)) {
    value ??= randomBytes(32).toString("hex");
    jar.set("mt_guest", value, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 86400 * 30,
    });
  }
  if (!value) throw new HttpError(401, "راجع البيانات وحاول تاني.");
  return digest(value);
}
export type StaffIdentity =
  | { demo: true; person: Staff; user: null; token: null; accountRecoveryRequired: false }
  | { demo: false; person: Staff; user: User; token: string; accountRecoveryRequired: boolean };

// Only auth status and password change may opt out of the password-change gate.
export async function authenticatedStaff(
  options: { allowPasswordChange?: true } = {},
): Promise<StaffIdentity> {
  const jar = await cookies();
  const demoSession = isDemo() ? jar.get("mt_demo")?.value : undefined;
  // The local demo signs in as the owner, or as a fictional limited account
  // made in the dashboard, so its access can be tried before going live.
  const demoPerson = demoSession === "owner"
    ? {
        id: "00000000-0000-4000-8000-000000000001",
        name: "مالك تجريبي",
        role: "owner" as const,
        permissions: [],
        active: true,
      }
    : demoSession ? (await readState()).staff.find((item) => item.id === demoSession && item.active) : undefined;
  if (demoPerson)
    return {
      demo: true,
      person: demoPerson,
      user: null,
      token: null,
      accountRecoveryRequired: false,
    };
  const token = jar.get("mt_access")?.value;
  if (!token) throw new HttpError(401, "راجع البيانات وحاول تاني.");
  const { data, error } = await supabase().auth.getUser(token);
  const user = data.user;
  if (error || !user || !verifiedStaffTokenMatches(token, user))
    throw new HttpError(401, "راجع البيانات وحاول تاني.");
  const proof = verifiedStaffLoginProof(jar.get(staffLoginCookie)?.value, token, user);
  if (!proof) throw new HttpError(401, "راجع البيانات وحاول تاني.");
  if (missingSecondStep(user, token)) throw new HttpError(401, "راجع البيانات وحاول تاني.");
  // Deny restricted identities before loading any privileged shop data.
  if (passwordChangeRequired(user.app_metadata) && !options.allowPasswordChange)
    throw new HttpError(428, "غيّر كلمة المرور قبل المتابعة.");
  const state = await readState();
  if (loginEnded(state, token)) throw new HttpError(401, "راجع البيانات وحاول تاني.");
  const person = state.staff.find(
    (item) => item.id === user.id && item.active,
  );
  if (!person) throw new HttpError(403, "راجع البيانات وحاول تاني.");
  const accountRecoveryRequired = hasAuthChange(state.authChanges, user.id);
  if (accountRecoveryRequired && !options.allowPasswordChange)
    throw new HttpError(428, "يلزم استعادة الحساب قبل المتابعة.");
  return { demo: false, person, user, token, accountRecoveryRequired };
}
export async function staff(permission?: Permission): Promise<Staff> {
  const { person } = await authenticatedStaff();
  authorize(person, permission);
  return person;
}
export const isOwner = (person: Staff) => person.role === "owner" && person.active;
export function authorize(person: Staff, permission?: Permission) {
  if (!person.active) throw new HttpError(403, "غير مسموح.");
  const defaults: Record<Staff["role"], Permission[]> = {
    owner: ["catalog", "orders", "leads", "finance", "staff", "settings", "marketing", "backup"],
    accountant: ["finance"],
    sales: ["orders"],
  };
  if (
    permission &&
    person.role !== "owner" &&
    !(
      person.permissions.length ? person.permissions : defaults[person.role]
    ).includes(permission)
  )
    throw new HttpError(403, "راجع البيانات وحاول تاني.");
  return true;
}
// Business mutation callers must pass state.authChanges to recheck the lock.
export function currentStaff(records:Staff[], actor:Staff, permission?:Permission, authChanges?:unknown) {
  const current=isDemo()?actor:records.find(item=>item.id===actor.id);
  if(!current)throw new HttpError(403,"غير مسموح.");
  if(!isDemo() && hasAuthChange(authChanges, actor.id))
    throw new HttpError(428,"يلزم استعادة الحساب قبل المتابعة.");
  authorize(current,permission);
  return current;
}
export async function guardOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (isStaging()) {
    const expected = stagingConfig().origin;
    if (!origin || origin !== expected || new URL(request.url).origin !== expected)
      throw new HttpError(403, "راجع البيانات وحاول تاني.");
    return;
  }
  if (isPrelaunch()) {
    const config = prelaunchConfig();
    const destination = new URL(request.url).origin;
    if ((destination !== config.origin && destination !== config.reviewOrigin) || origin !== destination)
      throw new HttpError(403, "راجع البيانات وحاول تاني.");
    return;
  }
  const expected =
    process.env.SITE_URL || (isDemo() ? new URL(request.url).origin : "");
  if (!origin || !expected || origin !== new URL(expected).origin)
    throw new HttpError(403, "راجع البيانات وحاول تاني.");
}
const tooMany = "محاولات كتير في وقت قصير. استنى شوية وجرّب تاني.";
const buckets = new Map<string, { count: number; until: number }>();
const limitKey = async (scope: string, identity?: string) => digest(
  `${scope}:${identity || (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"}`,
);
export async function rateLimit(
  scope: string,
  limit = 60,
  seconds = 60,
  identity?: string,
) {
  const key = await limitKey(scope, identity);
  if (!isDemo()) {
    const { data, error } = await supabase().rpc("take_rate_limit", {
      bucket_key: key,
      max_requests: limit,
      window_seconds: seconds,
    });
    if (error) {
      console.error("[rate limit] counter unavailable", error.code ?? "");
      throw new HttpError(503, "حصلت مشكلة عندنا. جرّب تاني بعد شوية.");
    }
    if (data !== true) throw new HttpError(429, tooMany);
    return;
  }
  const now = Date.now();
  if (buckets.size > 10000)
    for (const [id, bucket] of buckets)
      if (bucket.until < now) buckets.delete(id);
  const bucket = buckets.get(key);
  if (!bucket || bucket.until < now)
    buckets.set(key, { count: 1, until: now + seconds * 1000 });
  else if (++bucket.count > limit) throw new HttpError(429, tooMany);
}
/** Whether the limit is already used up, without using any of it. */
export async function rateLimitSpent(scope: string, limit: number): Promise<boolean> {
  const key = await limitKey(scope);
  if (isDemo()) {
    const bucket = buckets.get(key);
    return Boolean(bucket && bucket.until >= Date.now() && bucket.count >= limit);
  }
  const { data, error } = await supabase()
    .from("request_limits").select("hits,expires_at").eq("bucket_key", key).maybeSingle();
  if (error) throw new HttpError(503, "حصلت مشكلة عندنا. جرّب تاني بعد شوية.");
  return Boolean(data && Date.parse(data.expires_at) > Date.now() && data.hits >= limit);
}
