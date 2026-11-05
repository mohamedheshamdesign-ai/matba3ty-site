/**
 * Origin policy for state-changing HTTP requests.
 *
 * Next.js already protects Server Actions by comparing `Origin` with `Host`
 * (or `X-Forwarded-Host`). Route Handlers do NOT get that check, so every
 * mutating API route calls the guard in `lib/api-origin-guard.ts`, which uses
 * this module.
 *
 * Design rules:
 * - Only POST/PUT/PATCH/DELETE are checked; reads are unaffected.
 * - In production, the allowlist is explicit (`TRUSTED_ORIGINS` and
 *   `NEXT_PUBLIC_SITE_URL`). Request headers such as `Host` and
 *   `X-Forwarded-Host` are never used to decide trust.
 * - In development, loopback origins are additionally allowed so the app
 *   works on `localhost` without configuration.
 * - If `Origin` is missing, `Referer` is used as a fallback. If both are
 *   missing, the request is rejected: modern browsers always send at least one
 *   on a cross-origin POST, and non-browser clients have no CSRF risk to rely
 *   on, so failing closed is safer than guessing.
 * - `Origin: null` (sandboxed frames, `file://`) is always rejected.
 *
 * Kept pure and dependency-free so it can be unit-tested for production and
 * development configurations without starting a server.
 */

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export type OriginSource = "origin" | "referer" | "none";

export type OriginDecision =
  | { ok: true; source: OriginSource; origin: string | null }
  | { ok: false; reason: "missing" | "invalid" | "untrusted" };

/** Normalizes an absolute http(s) URL (or plain origin) to scheme://host[:port]. */
export function normalizeOrigin(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === "null") return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function isLoopbackOrigin(origin: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(origin).hostname);
  } catch {
    return false;
  }
}

/**
 * Reads the explicit allowlist from the environment.
 * Accepts comma- or whitespace-separated values; `NEXT_PUBLIC_SITE_URL` is
 * included because it is the canonical public origin required in production.
 */
export function trustedOriginsFromEnv(
  env: Record<string, string | undefined>,
): string[] {
  return [env.TRUSTED_ORIGINS, env.NEXT_PUBLIC_SITE_URL]
    .flatMap((value) => (value ?? "").split(/[\s,]+/))
    .map((value) => value.trim())
    .filter(Boolean);
}

export function evaluateStateChangeOrigin(input: {
  method: string;
  origin: string | null;
  referer: string | null;
  nodeEnv: string | undefined;
  trustedOrigins: readonly string[];
}): OriginDecision {
  if (!STATE_CHANGING_METHODS.has(input.method.toUpperCase())) {
    return { ok: true, source: "none", origin: null };
  }

  const trusted = new Set(
    input.trustedOrigins
      .map((value) => normalizeOrigin(value))
      .filter((value): value is string => Boolean(value)),
  );
  const allowLoopback = input.nodeEnv !== "production";
  const isTrusted = (origin: string): boolean =>
    trusted.has(origin) || (allowLoopback && isLoopbackOrigin(origin));

  const originHeader = input.origin?.trim();
  if (originHeader) {
    const origin = normalizeOrigin(originHeader);
    if (!origin) return { ok: false, reason: "invalid" };
    if (!isTrusted(origin)) return { ok: false, reason: "untrusted" };
    return { ok: true, source: "origin", origin };
  }

  const refererHeader = input.referer?.trim();
  if (refererHeader) {
    const origin = normalizeOrigin(refererHeader);
    if (!origin) return { ok: false, reason: "invalid" };
    if (!isTrusted(origin)) return { ok: false, reason: "untrusted" };
    return { ok: true, source: "referer", origin };
  }

  return { ok: false, reason: "missing" };
}
