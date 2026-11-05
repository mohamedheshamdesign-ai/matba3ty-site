import {
  evaluateStateChangeOrigin,
  trustedOriginsFromEnv,
} from "@/lib/request-origin";

/**
 * Returns a 403 response when a mutating request does not come from a trusted
 * origin, or `null` when it may proceed.
 *
 * Call this at the very top of every public mutating Route Handler. It
 * intentionally ignores `Host`/`X-Forwarded-Host`: those are attacker-supplied
 * unless a trusted reverse proxy overwrites them, so the allowed origins must
 * be configured explicitly.
 */
export function rejectUntrustedOrigin(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): Response | null {
  const decision = evaluateStateChangeOrigin({
    method: request.method,
    origin: request.headers.get("origin"),
    referer: request.headers.get("referer"),
    nodeEnv: env.NODE_ENV,
    trustedOrigins: trustedOriginsFromEnv(env),
  });

  if (decision.ok) return null;

  return Response.json(
    {
      ok: false,
      error: "طلب غير موثوق المصدر.",
      code: "UNTRUSTED_ORIGIN",
    },
    {
      status: 403,
      headers: { "cache-control": "no-store" },
    },
  );
}
