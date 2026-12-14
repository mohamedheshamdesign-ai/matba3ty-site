import "server-only";
import { cookies, headers } from "next/headers";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { isDemo, readState, supabase } from "./storage";
import type { Permission, Staff } from "./schema";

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
export async function session(create = false) {
  const jar = await cookies();
  let value = jar.get("mt_guest")?.value;
  if (value && !/^[a-f0-9]{64}$/.test(value)) value = undefined;
  if (!value && create) {
    value = randomBytes(32).toString("hex");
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
export async function staff(permission?: Permission): Promise<Staff> {
  const jar = await cookies();
  if (isDemo() && jar.get("mt_demo")?.value === "owner")
    return {
      id: "00000000-0000-4000-8000-000000000001",
      name: "مالك تجريبي",
      role: "owner",
      permissions: [],
      active: true,
    };
  const token = jar.get("mt_access")?.value;
  if (!token) throw new HttpError(401, "راجع البيانات وحاول تاني.");
  const { data, error } = await supabase().auth.getUser(token);
  if (error || !data.user)
    throw new HttpError(401, "راجع البيانات وحاول تاني.");
  const person = (await readState()).staff.find(
    (item) => item.id === data.user.id && item.active,
  );
  if (!person) throw new HttpError(403, "راجع البيانات وحاول تاني.");
  authorize(person, permission);
  return person;
}
export function authorize(person: Staff, permission?: Permission) {
  if (!person.active) throw new HttpError(403, "غير مسموح.");
  const defaults: Record<Staff["role"], Permission[]> = {
    owner: ["catalog", "orders", "finance", "staff", "settings", "backup"],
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
export function currentStaff(records:Staff[], actor:Staff, permission?:Permission) {
  const current=isDemo()?actor:records.find(item=>item.id===actor.id);
  if(!current)throw new HttpError(403,"غير مسموح.");
  authorize(current,permission);
  return current;
}
export async function guardOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const expected =
    process.env.SITE_URL || (isDemo() ? new URL(request.url).origin : "");
  if (!origin || !expected || origin !== new URL(expected).origin)
    throw new HttpError(403, "راجع البيانات وحاول تاني.");
}
const buckets = new Map<string, { count: number; until: number }>();
export async function rateLimit(
  scope: string,
  limit = 60,
  seconds = 60,
  identity?: string,
) {
  const key = digest(
    `${scope}:${identity || (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"}`,
  );
  if (!isDemo()) {
    const { data, error } = await supabase().rpc("take_rate_limit", {
      bucket_key: key,
      max_requests: limit,
      window_seconds: seconds,
    });
    if (error || data !== true)
      throw new HttpError(429, "راجع البيانات وحاول تاني.");
    return;
  }
  const now = Date.now();
  if (buckets.size > 10000)
    for (const [id, bucket] of buckets)
      if (bucket.until < now) buckets.delete(id);
  const bucket = buckets.get(key);
  if (!bucket || bucket.until < now)
    buckets.set(key, { count: 1, until: now + seconds * 1000 });
  else if (++bucket.count > limit)
    throw new HttpError(429, "راجع البيانات وحاول تاني.");
}
