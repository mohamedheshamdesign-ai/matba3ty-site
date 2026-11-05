import { getDb } from "@/lib/db";
import { sha256 } from "@/lib/secrets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Test-only hooks for browser tests (Phase B). Enabled ONLY when
 * E2E_TEST_HOOKS=1 (set by scripts/browser-server.ts and the HTTP E2E
 * harness). In production this env var is never set and every request
 * returns 404. Never enable this in production.
 */
function enabled(): boolean {
  return process.env.E2E_TEST_HOOKS === "1";
}

export async function POST(request: Request) {
  if (!enabled()) return new Response("Not found", { status: 404 });
  let body: { action?: string; token?: string };
  try {
    body = (await request.json()) as { action?: string; token?: string };
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  const db = getDb();
  if (body.action === "expire-session" && body.token) {
    db.prepare("UPDATE sessions SET expires_at = ? WHERE token_hash = ?").run(
      new Date(Date.now() - 1000).toISOString(),
      sha256(body.token),
    );
    return Response.json({ ok: true });
  }
  if (body.action === "expire-login-limits") {
    db.prepare("UPDATE rate_limits SET reset_at = 0 WHERE key LIKE 'login%'").run();
    return Response.json({ ok: true });
  }
  if (body.action === "expire-rate-limits") {
    // Browser journeys create several orders/quotes across projects; reset the
    // shared IP buckets so unrelated tests do not exhaust the production
    // limits. Only available when E2E_TEST_HOOKS=1 (never in production).
    db.prepare("UPDATE rate_limits SET reset_at = 0").run();
    return Response.json({ ok: true });
  }
  if (body.action === "expire-all-sessions") {
    db.prepare("UPDATE sessions SET expires_at = ?").run(
      new Date(Date.now() - 1000).toISOString(),
    );
    return Response.json({ ok: true });
  }
  return Response.json({ ok: false }, { status: 400 });
}
