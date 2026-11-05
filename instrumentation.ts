/**
 * Next.js instrumentation hook. `register()` runs once when a new server
 * instance starts, before it handles requests.
 *
 * It validates the production environment and fails fast on configuration
 * errors (see `lib/env-check.ts` for the exact rules). It only runs in the
 * Node.js runtime, which is the runtime this application deploys on, and it
 * never runs during `next build`.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { runStartupEnvCheck } = await import("./lib/env-check");
  runStartupEnvCheck();
}
