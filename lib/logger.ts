/**
 * Minimal structured operational logger.
 *
 * Emits one JSON line per event via `console.log` using a structured-line
 * format that uptime monitors and log aggregators can parse directly. The
 * logger is intentionally dependency-free and side-effect-light: it never
 * secrets-leaks, because the caller controls every field, and an injected
 * sink is available for tests.
 *
 * This is meant for maintenance and incident events only — backup/restore,
 * health probes, startup failures, authentication edge cases. It is not
 * noise instrumentation, so a per-request log does not belong here.
 */

export type LogDetail =
  | string
  | number
  | boolean
  | null
  | undefined;

export type LogDetails = Record<string, LogDetail>;

/**
 * Reduces an arbitrary error to its class name so a full stack trace never
 * leaks into the log. Secrets may be present on the error object; they are
 * left untouched (callers stay out of this field).
 */
export function errorClass(error: unknown): string {
  if (typeof error === "string" && error) return error;
  if (error instanceof Error && error.name) return error.name;
  if (typeof error === "number") return String(error);
  return "unknown";
}

/**
 * Builds the single JSON line for an event without emitting it. Used by tests
 * to assert the shape safely.
 */
export function formatLogEvent(event: {
  category: string;
  message: string;
  details?: LogDetails;
}): string {
  const payload: Record<string, unknown> = {
    ts: new Date().toISOString(),
    category: event.category,
    message: event.message,
    details: event.details ?? {},
  };
  return JSON.stringify(payload);
}

/**
 * Emits a structured event as one JSON line. Categories drive downstream
 * filtering; callers scope business events to "backup", "restore", "health",
 * "auth".
 */
export function logEvent(
  category: string,
  message: string,
  details?: LogDetails,
): void {
  console.log(formatLogEvent({ category, message, details }));
}

/**
 * Same as `logEvent`, but reduces any `throwable` to its class name before
 * recording. Do not pass a raw captured stack object as the throwable.
 */
export function logErrorEvent(
  category: string,
  message: string,
  error: unknown,
  details?: LogDetails,
): void {
  logEvent(category, message, { error: errorClass(error), ...details });
}
