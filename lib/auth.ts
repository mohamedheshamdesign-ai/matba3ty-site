import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { all, get, nowIso, run } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/secrets";

const SESSION_COOKIE = "mtb_session";
const SESSION_DAYS = 7;
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

/**
 * A valid scrypt hash for a password nobody knows. Verifying against it for
 * unknown accounts keeps the response time close to a real failed login, which
 * reduces account-enumeration by timing.
 */
const DUMMY_HASH =
  "scrypt$16384$8$1$3e8a7fc807d3c17ad7523d7c610f56f2$aaa06d967eb53ef55c610e5eea1266f57634292a26f1759f169346087c7dd0431b90a6f8db01d9268c13d18731930509e00f54a594f0b6591052b10807e59c6f";

function scryptAsync(
  password: string,
  salt: string,
  keylen: number,
  options: crypto.ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, options, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey);
    });
  });
}

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: "admin" | "staff";
};

type UserRow = {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: "admin" | "staff";
  active: number;
};

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await scryptAsync(password, salt, SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
    maxmem: 64 * 1024 * 1024,
  });
  return [
    "scrypt",
    SCRYPT.N,
    SCRYPT.r,
    SCRYPT.p,
    salt,
    derived.toString("hex"),
  ].join("$");
}

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, n, r, p, salt, expectedHex] = parts;
  const expected = Buffer.from(expectedHex, "hex");
  if (expected.length < 16 || !salt) return false;
  try {
    const derived = await scryptAsync(password, salt, expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
      maxmem: 64 * 1024 * 1024,
    });
    return (
      derived.length === expected.length &&
      crypto.timingSafeEqual(derived, expected)
    );
  } catch {
    return false;
  }
}

export async function createUser(input: {
  email: string;
  name: string;
  password: string;
  role?: "admin" | "staff";
}): Promise<{ id: string }> {
  const email = input.email.trim().toLowerCase();
  if (!email.includes("@")) throw new Error("بريد إلكتروني غير صالح");
  if (input.password.length < 10) {
    throw new Error("كلمة المرور يجب أن تكون 10 أحرف على الأقل");
  }
  const existing = get<{ id: string }>(
    "SELECT id FROM users WHERE email = ?",
    email,
  );
  if (existing) throw new Error("يوجد حساب بهذا البريد بالفعل");
  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(input.password);
  run(
    `INSERT INTO users (id, email, name, password_hash, role, active, created_at)
     VALUES (?, ?, ?, ?, ?, 1, ?)`,
    id,
    email,
    input.name.trim() || "مدير",
    passwordHash,
    input.role ?? "admin",
    nowIso(),
  );
  return { id };
}

export async function login(
  email: string,
  password: string,
): Promise<{ user: SessionUser; token: string } | { error: string }> {
  const normalized = email.trim().toLowerCase();
  const user = get<UserRow>(
    "SELECT * FROM users WHERE email = ? AND active = 1",
    normalized,
  );
  if (!user) {
    await verifyPassword(password, DUMMY_HASH);
    return { error: "بيانات الدخول غير صحيحة" };
  }
  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) return { error: "بيانات الدخول غير صحيحة" };

  const token = randomToken();
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(
    Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
  run(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    sessionId,
    user.id,
    sha256(token),
    expiresAt,
    nowIso(),
  );
  run("UPDATE users SET last_login_at = ? WHERE id = ?", nowIso(), user.id);
  return {
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
    token,
  };
}

export async function setSessionCookie(token: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const row = get<{
    id: string;
    email: string;
    name: string;
    role: "admin" | "staff";
  }>(
    `SELECT u.id, u.email, u.name, u.role
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`,
    sha256(token),
    nowIso(),
  );
  return row ?? null;
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/admin/login");
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/admin");
  return user;
}

export async function logout(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    run("DELETE FROM sessions WHERE token_hash = ?", sha256(token));
  }
  await clearSessionCookie();
}

export function purgeExpiredSessions(): void {
  run("DELETE FROM sessions WHERE expires_at <= ?", nowIso());
}

export function audit(input: {
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  details?: unknown;
}): void {
  run(
    `INSERT INTO audit_log (id, actor_id, actor_email, action, entity, entity_id, details_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    crypto.randomUUID(),
    input.actorId ?? null,
    input.actorEmail ?? null,
    input.action,
    input.entity,
    input.entityId ?? null,
    input.details ? JSON.stringify(input.details).slice(0, 8000) : null,
    nowIso(),
  );
}

export function countUsers(): number {
  const row = get<{ count: number }>("SELECT COUNT(*) AS count FROM users");
  return Number(row?.count ?? 0);
}

export function listAdminSessions(): { count: number } {
  const rows = all<{ count: number }>(
    "SELECT COUNT(*) AS count FROM sessions WHERE expires_at > ?",
    nowIso(),
  );
  return { count: Number(rows[0]?.count ?? 0) };
}
