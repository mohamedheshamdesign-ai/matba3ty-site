import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Login rate-limit unit tests (security batch).
 *
 * Each test uses its own isolated temporary database. Counts are read straight
 * from the `rate_limits` table, so the tests verify real persistence rather
 * than only the boolean decision.
 */

type Ctx = {
  db: typeof import("../lib/db");
  limit: typeof import("../lib/rate-limit");
  dir: string;
};

async function setup(): Promise<Ctx> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "matba3ty-loginrl-"));
  process.env.DATABASE_PATH = path.join(dir, "rate.db");
  process.env.SESSION_SECRET = "test-secret-".padEnd(48, "x");
  const db = await import("../lib/db");
  const limit = await import("../lib/rate-limit");
  db.closeDb();
  db.getDb();
  return { db, limit, dir };
}

function teardown(ctx: Ctx): void {
  ctx.db.closeDb();
  fs.rmSync(ctx.dir, { recursive: true, force: true });
}

function countFor(ctx: Ctx, key: string): number | null {
  const row = ctx.db
    .getDb()
    .prepare("SELECT count FROM rate_limits WHERE key = ?")
    .get(key) as { count: number } | undefined;
  return row ? Number(row.count) : null;
}

test("every login attempt increments both the account and the IP bucket", async () => {
  const ctx = await setup();
  try {
    const ip = "198.51.100.10";
    const email = "user@example.com";

    assert.equal(ctx.limit.loginRateLimit(ip, email).ok, true);
    assert.equal(countFor(ctx, `login-ip:${ip}`), 1);
    assert.equal(countFor(ctx, `login:${ip}:${email}`), 1);

    for (let i = 0; i < 4; i += 1) {
      assert.equal(ctx.limit.loginRateLimit(ip, email).ok, true);
    }
    assert.equal(countFor(ctx, `login-ip:${ip}`), 5);
    assert.equal(countFor(ctx, `login:${ip}:${email}`), 5);

    assert.equal(ctx.limit.loginRateLimit(ip, email).ok, true);
    assert.equal(countFor(ctx, `login:${ip}:${email}`), 6);
  } finally {
    teardown(ctx);
  }
});

test("the 8-attempt account limit allows eight attempts and blocks the ninth", async () => {
  const ctx = await setup();
  try {
    const ip = "198.51.100.11";
    const email = "limit@example.com";

    for (let i = 0; i < 8; i += 1) {
      assert.equal(ctx.limit.loginRateLimit(ip, email).ok, true, `attempt ${i + 1}`);
    }
    assert.equal(countFor(ctx, `login:${ip}:${email}`), 8);

    const ninth = ctx.limit.loginRateLimit(ip, email);
    assert.equal(ninth.ok, false);
    assert.ok(ninth.retryAfterSeconds >= 1);
    assert.equal(countFor(ctx, `login:${ip}:${email}`), 9);

    // Blocked attempts keep counting; the bucket does not reset itself.
    assert.equal(ctx.limit.loginRateLimit(ip, email).ok, false);
    assert.equal(countFor(ctx, `login:${ip}:${email}`), 10);
  } finally {
    teardown(ctx);
  }
});

test("account and IP limits are independent", async () => {
  const ctx = await setup();
  try {
    const ip = "198.51.100.12";
    const email = "blocked@example.com";

    for (let i = 0; i < 9; i += 1) ctx.limit.loginRateLimit(ip, email);
    assert.equal(ctx.limit.loginRateLimit(ip, email).ok, false);

    // Same IP, different account: fresh account bucket, IP bucket under 30.
    assert.equal(ctx.limit.loginRateLimit(ip, "other@example.com").ok, true);

    // Different IP, same account: independent buckets on the other IP.
    assert.equal(ctx.limit.loginRateLimit("198.51.100.13", email).ok, true);
  } finally {
    teardown(ctx);
  }
});

test("the IP limit blocks the 31st attempt even with a fresh account", async () => {
  const ctx = await setup();
  try {
    const ip = "198.51.100.14";
    for (let i = 0; i < 30; i += 1) {
      assert.equal(
        ctx.limit.loginRateLimit(ip, `unknown-${i}@example.com`).ok,
        true,
        `attempt ${i + 1}`,
      );
    }
    assert.equal(countFor(ctx, `login-ip:${ip}`), 30);

    // The targeted account has a fresh bucket, but the IP bucket is exhausted.
    const blocked = ctx.limit.loginRateLimit(ip, "real@example.com");
    assert.equal(blocked.ok, false);
    assert.equal(countFor(ctx, `login:${ip}:real@example.com`), 1);
  } finally {
    teardown(ctx);
  }
});

test("an expired window restarts the bucket", async () => {
  const ctx = await setup();
  try {
    const key = `window-reset-${process.pid}-${Date.now()}`;
    assert.equal(ctx.limit.rateLimit(key, 2, 60_000).ok, true);
    assert.equal(ctx.limit.rateLimit(key, 2, 60_000).ok, true);
    assert.equal(ctx.limit.rateLimit(key, 2, 60_000).ok, false);

    // Simulate the window expiring without waiting 15 minutes.
    ctx.db.run("UPDATE rate_limits SET reset_at = 0 WHERE key = ?", key);
    assert.equal(ctx.limit.rateLimit(key, 2, 60_000).ok, true);
    assert.equal(countFor(ctx, key), 1);
  } finally {
    teardown(ctx);
  }
});

test("database failures fall back safely and still enforce the limit", async () => {
  const ctx = await setup();
  try {
    // Simulate a broken/missing table: the limiter must not grant unlimited
    // attempts. The in-memory fallback must still stop after the limit.
    ctx.db.run("DROP TABLE rate_limits");
    const key = `fallback-${process.pid}-${Date.now()}`;
    assert.equal(ctx.limit.rateLimit(key, 2, 60_000).ok, true);
    assert.equal(ctx.limit.rateLimit(key, 2, 60_000).ok, true);
    assert.equal(ctx.limit.rateLimit(key, 2, 60_000).ok, false);
  } finally {
    teardown(ctx);
  }
});
