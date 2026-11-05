import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("rate limits persist in the database and survive a restart", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "matba3ty-ratelimit-"));
  const dbPath = path.join(dir, "rate.db");
  process.env.DATABASE_PATH = dbPath;
  process.env.SESSION_SECRET = "test-secret-".padEnd(48, "x");

  const db = await import("../lib/db");
  const rateLimit = await import("../lib/rate-limit");

  try {
    db.getDb();

    // Two requests within a limit of 3 are allowed, the fourth is blocked.
    assert.equal(rateLimit.rateLimit("persist-key", 3, 60_000).ok, true);
    assert.equal(rateLimit.rateLimit("persist-key", 3, 60_000).ok, true);
    assert.equal(rateLimit.rateLimit("persist-key", 3, 60_000).ok, true);
    const blocked = rateLimit.rateLimit("persist-key", 3, 60_000);
    assert.equal(blocked.ok, false);
    assert.ok(blocked.retryAfterSeconds >= 1);

    // Simulate a Node.js restart: close and reopen the database handle.
    db.closeDb();
    db.getDb();

    // The bucket survived the restart — still blocked, not reset to zero.
    assert.equal(rateLimit.rateLimit("persist-key", 3, 60_000).ok, false);

    // A different key has its own budget.
    assert.equal(rateLimit.rateLimit("other-key", 3, 60_000).ok, true);

    // The table exists (migration v2) and rows are stored as epoch millis.
    const row = db
      .getDb()
      .prepare("SELECT count, reset_at FROM rate_limits WHERE key = ?")
      .get("persist-key") as { count: number; reset_at: number } | undefined;
    assert.ok(row);
    assert.ok(row.count >= 4);
    assert.ok(row.reset_at > Date.now());
  } finally {
    db.closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a fresh key starts a new window and expires", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "matba3ty-ratelimit2-"));
  process.env.DATABASE_PATH = path.join(dir, "rate.db");
  process.env.SESSION_SECRET = "test-secret-".padEnd(48, "x");

  const db = await import("../lib/db");
  const rateLimit = await import("../lib/rate-limit");

  try {
    db.getDb();
    const first = rateLimit.rateLimit("window-key", 1, 30);
    assert.equal(first.ok, true);
    // Not expired yet.
    assert.equal(rateLimit.rateLimit("window-key", 1, 30).ok, false);
    // Wait out the 30ms window (small and bounded).
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(rateLimit.rateLimit("window-key", 1, 30).ok, true);
  } finally {
    db.closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
