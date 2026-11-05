import { getDb } from "@/lib/db";

/**
 * Persistent rate limiting (Phase B).
 *
 * Buckets live in the `rate_limits` table (migration v2), so limits survive
 * Node.js restarts and are shared by every instance using the same database
 * file — restarting the server no longer resets an attacker's budget.
 *
 * Each check is a single atomic UPSERT (`count = count + 1` ... `RETURNING`),
 * so concurrent requests cannot lose increments through read-modify-write
 * races, and an expired window is restarted inside the same statement.
 *
 * Fail-safe degradation: if the database is unavailable the limiter falls back
 * to a process-local in-memory bucket. The fallback still enforces the same
 * limit, so it never grants unlimited attempts — it only loses cross-process
 * sharing. Authentication needs the same database for the user lookup, so a
 * database failure cannot be used to bypass the limit while login still works.
 */

type Bucket = { count: number; resetAt: number };

const memoryBuckets = new Map<string, Bucket>();

function memoryRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): { ok: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const existing = memoryBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterSeconds: 0 };
  }
  existing.count += 1;
  if (existing.count > limit) {
    return {
      ok: false,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }
  return { ok: true, retryAfterSeconds: 0 };
}

// Opportunistic cleanup of expired in-memory buckets (fallback path only).
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of memoryBuckets) {
    if (bucket.resetAt <= now) memoryBuckets.delete(key);
  }
}, 60_000).unref?.();

export function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
): { ok: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  try {
    const db = getDb();
    // Single atomic statement: insert the first attempt or increment the
    // existing counter. An expired window restarts at 1 with a fresh
    // reset_at. Returning the resulting row avoids a second read.
    const row = db
      .prepare(
        `INSERT INTO rate_limits (key, count, reset_at)
         VALUES (?, 1, ?)
         ON CONFLICT(key) DO UPDATE SET
           count = CASE
             WHEN rate_limits.reset_at <= ? THEN 1
             ELSE rate_limits.count + 1
           END,
           reset_at = CASE
             WHEN rate_limits.reset_at <= ? THEN excluded.reset_at
             ELSE rate_limits.reset_at
           END
         RETURNING count, reset_at`,
      )
      .get(key, now + windowMs, now, now) as
      | { count: number; reset_at: number }
      | undefined;

    // Opportunistic housekeeping so the table cannot grow without bound.
    // NOTE: SQLite does not support `DELETE ... LIMIT`; the reset_at index
    // keeps this cheap. A failure here must not affect the decision below,
    // hence the guard.
    try {
      db.prepare("DELETE FROM rate_limits WHERE reset_at <= ?").run(now);
    } catch {
      // housekeeping is best-effort only
    }

    if (!row) return memoryRateLimit(key, limit, windowMs);

    const count = Number(row.count);
    const resetAt = Number(row.reset_at);
    if (count > limit) {
      return {
        ok: false,
        retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
      };
    }
    return { ok: true, retryAfterSeconds: 0 };
  } catch {
    return memoryRateLimit(key, limit, windowMs);
  }
}

export const LOGIN_ACCOUNT_LIMIT = 8;
export const LOGIN_IP_LIMIT = 30;
export const LOGIN_WINDOW_MS = 15 * 60_000;

/**
 * Login-specific dual bucket check.
 *
 * Every attempt increments BOTH the per-IP bucket and the per-IP+account
 * bucket, even when one of them is already blocked, so the counters stay
 * accurate. The request is denied when either bucket exceeds its limit.
 */
export function loginRateLimit(
  ip: string,
  email: string,
): { ok: boolean; retryAfterSeconds: number } {
  const ipLimit = rateLimit(`login-ip:${ip}`, LOGIN_IP_LIMIT, LOGIN_WINDOW_MS);
  const accountLimit = rateLimit(
    `login:${ip}:${email}`,
    LOGIN_ACCOUNT_LIMIT,
    LOGIN_WINDOW_MS,
  );
  if (ipLimit.ok && accountLimit.ok) {
    return { ok: true, retryAfterSeconds: 0 };
  }
  return {
    ok: false,
    retryAfterSeconds: Math.max(
      ipLimit.retryAfterSeconds,
      accountLimit.retryAfterSeconds,
    ),
  };
}

/**
 * Best-effort client IP.
 *
 * `X-Forwarded-For` / `X-Real-IP` are taken from the request headers, so they
 * are only trustworthy when a trusted reverse proxy overwrites them — the
 * production NGINX template (`deploy/nginx.conf.example`) does exactly that
 * (`X-Forwarded-For $remote_addr`, `X-Real-IP $remote_addr`). Never expose
 * the app directly without such a proxy, or clients can spoof their IP to
 * spread traffic across rate-limit buckets.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return headers.get("x-real-ip") || "unknown";
}
