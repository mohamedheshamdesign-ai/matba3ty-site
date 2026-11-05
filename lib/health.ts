/**
 * Health payload builder for `GET /api/health`.
 *
 * Kept dependency-free apart from an injected database probe so the response
 * shape can be unit-tested without a live database. The route handler owns
 * the probe; this module owns the contract:
 *
 * - 200 when the database answers a trivial query.
 * - 503 when it does not, so load balancers / uptime monitors can react.
 * - The body never contains secrets, absolute paths, or the raw error.
 */

export type HealthPayload = {
  status: "ok" | "degraded";
  timestamp: string;
  version: string;
  uptimeSeconds: number;
  checks: { database: "ok" | "error" };
};

export function evaluateHealth(input: {
  databaseOk: boolean;
  version: string;
  now?: Date;
  uptimeSeconds?: number;
}): { httpStatus: 200 | 503; payload: HealthPayload } {
  const normalizedVersion =
    typeof input.version === "string" && input.version.trim()
      ? input.version.trim()
      : "unknown";
  const now = input.now ?? new Date();
  const uptimeSeconds = Math.max(
    0,
    Math.floor(
      Number.isFinite(input.uptimeSeconds) &&
        input.uptimeSeconds !== undefined
        ? input.uptimeSeconds
        : process.uptime(),
    ),
  );
  const payload: HealthPayload = {
    status: input.databaseOk ? "ok" : "degraded",
    timestamp: now.toISOString(),
    version: normalizedVersion,
    uptimeSeconds,
    checks: { database: input.databaseOk ? "ok" : "error" },
  };
  return { httpStatus: input.databaseOk ? 200 : 503, payload };
}
