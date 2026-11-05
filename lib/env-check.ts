/**
 * Startup validation of environment variables.
 *
 * This module is intentionally pure and dependency-free (besides
 * `lib/request-origin.ts`) so it can be unit-tested with synthetic
 * environments. Application code never calls it directly; it runs once at
 * server startup from `instrumentation.ts` (`register()`).
 *
 * Policy:
 * - Malformed values (a secret that is set but too short, an invalid public
 *   URL, an invalid trusted origin) are configuration errors: in production
 *   they fail startup fast instead of silently changing behaviour.
 * - Missing values that have documented fallbacks (SESSION_SECRET ->
 *   `.data/session-secret`, NEXT_PUBLIC_SITE_URL -> hardcoded domain,
 *   TRUSTED_ORIGINS -> site URL alone) only produce a loud warning, because
 *   hard-failing would break legitimate existing deployments.
 * - Outside production, nothing throws; warnings are printed for visibility.
 *
 * No value is ever logged. Only variable names and human-readable problems
 * are reported, so secrets can never leak into logs.
 */

import { normalizeOrigin } from "./request-origin";

export type EnvValidation = { errors: string[]; warnings: string[] };

const MIN_SESSION_SECRET_LENGTH = 32;
const FALLBACK_SITE_URL = "https://www.matba3ty.store";
const TRUSTED_ORIGINS_VAR = "TRUSTED_ORIGINS";

/** Values look like absolute POSIX paths or Windows drives/UNC paths. */
function isAbsolutePath(value: string): boolean {
  return /^([a-zA-Z]:[\\/]|\\\\|\/)/.test(value);
}

function isHttpOrigin(value: string): boolean {
  const origin = normalizeOrigin(value);
  if (!origin) return false;
  return origin.startsWith("http://") || origin.startsWith("https://");
}

function parseAbsoluteUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/**
 * Validates the application environment. Pass `process.env` (or a plain
 * object in tests) and the current NODE_ENV.
 */
export function validateProductionEnv(
  env: Record<string, string | undefined>,
  nodeEnv: string | undefined,
): EnvValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const production = nodeEnv === "production";

  // SESSION_SECRET ---------------------------------------------------------
  const secret = env.SESSION_SECRET?.trim();
  if (secret) {
    if (secret.length < MIN_SESSION_SECRET_LENGTH) {
      errors.push(
        `SESSION_SECRET is set but shorter than ${MIN_SESSION_SECRET_LENGTH} characters; the app would silently ignore it and use the fallback file instead.`,
      );
    }
  } else if (production) {
    warnings.push(
      "SESSION_SECRET is not set; the app will generate and persist a secret in .data/session-secret. Set a fixed 32+ character secret so carts and logins survive redeploys.",
    );
  }

  // NEXT_PUBLIC_SITE_URL ---------------------------------------------------
  const siteUrl = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (siteUrl) {
    const parsed = parseAbsoluteUrl(siteUrl);
    if (!parsed) {
      errors.push(
        "NEXT_PUBLIC_SITE_URL is not a valid http(s) URL; it is used for sitemap/canonical URLs and as a trusted origin.",
      );
    } else if (production && parsed.protocol !== "https:") {
      errors.push(
        "NEXT_PUBLIC_SITE_URL must use https in production (it defines the public origin browsers use).",
      );
    }
  } else if (production) {
    warnings.push(
      `NEXT_PUBLIC_SITE_URL is not set; the hardcoded fallback ${FALLBACK_SITE_URL} is used for sitemap/canonical URLs and trusted origins. Set it to the real public domain.`,
    );
  }

  // TRUSTED_ORIGINS --------------------------------------------------------
  const trusted = env[TRUSTED_ORIGINS_VAR]?.trim();
  if (trusted) {
    const entries = trusted.split(/[\s,]+/).filter(Boolean);
    const invalid = entries.filter((entry) => !isHttpOrigin(entry));
    if (invalid.length > 0) {
      errors.push(
        `${TRUSTED_ORIGINS_VAR} contains ${invalid.length} invalid entr${invalid.length === 1 ? "y" : "ies"}; each entry must be an absolute http(s) origin such as https://shop.example.com.`,
      );
    }
  } else if (production) {
    warnings.push(
      `${TRUSTED_ORIGINS_VAR} is not set; only NEXT_PUBLIC_SITE_URL is trusted for state-changing requests.`,
    );
  }

  // MAX_UPLOAD_MB ----------------------------------------------------------
  const maxUpload = env.MAX_UPLOAD_MB?.trim();
  if (maxUpload) {
    const parsed = Number(maxUpload);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 100) {
      warnings.push(
        "MAX_UPLOAD_MB is outside the supported range (1-100); the app falls back to 15.",
      );
    }
  }

  // DATABASE_PATH / UPLOAD_DIR ---------------------------------------------
  for (const name of ["DATABASE_PATH", "UPLOAD_DIR"] as const) {
    const value = env[name]?.trim();
    if (!value) {
      if (production) {
        warnings.push(
          `${name} is not set; the default ./var/... path inside the project directory will be used. Ensure it lives on a persistent volume for production.`,
        );
      }
    } else if (production && !isAbsolutePath(value)) {
      warnings.push(
        `${name} is a relative path; it is resolved against the process working directory. Prefer an absolute path in production.`,
      );
    }
  }

  return { errors, warnings };
}

/**
 * Runs the check against `process.env` and reports problems.
 *
 * In production, configuration errors abort startup by throwing, so a
 * misconfigured server never accepts traffic. Warnings are printed to the
 * server log. Outside production this only prints and never throws, so local
 * development keeps working.
 */
export function runStartupEnvCheck(): void {
  const result = validateProductionEnv(
    process.env as Record<string, string | undefined>,
    process.env.NODE_ENV,
  );

  for (const warning of result.warnings) {
    console.warn(`[matba3ty] Environment warning: ${warning}`);
  }
  for (const error of result.errors) {
    console.error(`[matba3ty] Environment error: ${error}`);
  }

  if (result.errors.length > 0 && process.env.NODE_ENV === "production") {
    throw new Error(
      `Matba3ty: ${result.errors.length} environment configuration problem(s) found at startup. Refusing to start.`,
    );
  }
}
