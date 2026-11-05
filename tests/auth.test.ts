import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("admin login verifies scrypt passwords and never persists raw tokens", async () => {
  const dbPath = path.join(
    os.tmpdir(),
    `matba3ty-auth-${process.pid}-${Date.now()}.db`,
  );
  process.env.DATABASE_PATH = dbPath;
  process.env.SESSION_SECRET = "test-secret-".padEnd(48, "x");

  const db = await import("../lib/db");
  const seed = await import("../lib/seed");
  const auth = await import("../lib/auth");
  const secrets = await import("../lib/secrets");
  const rateLimit = await import("../lib/rate-limit");

  try {
    db.getDb();
    seed.seedBaseData();

    await assert.rejects(
      auth.createUser({ email: "bad", name: "x", password: "0123456789" }),
      /بريد/,
    );
    await assert.rejects(
      auth.createUser({ email: "a@b.com", name: "x", password: "short" }),
      /10/,
    );

    const created = await auth.createUser({
      email: "Owner@Example.com",
      name: "المالك",
      password: "correct horse battery staple",
      role: "admin",
    });
    assert.ok(created.id);

    await assert.rejects(
      auth.createUser({
        email: "owner@example.com",
        name: "duplicate",
        password: "another long password",
      }),
      /بالفعل/,
    );

    const token = await auth.login("owner@example.com", "correct horse battery staple");
    assert.ok("token" in token);
    if (!("token" in token)) return;
    assert.equal(token.user.role, "admin");
    assert.equal(token.user.email, "owner@example.com");

    const session = db.get<{ token_hash: string }>(
      "SELECT token_hash FROM sessions WHERE user_id = ?",
      created.id,
    );
    assert.equal(session?.token_hash, secrets.sha256(token.token));
    assert.notEqual(session?.token_hash, token.token);

    const wrong = await auth.login("owner@example.com", "wrong password");
    assert.deepEqual(wrong, { error: "بيانات الدخول غير صحيحة" });

    const unknown = await auth.login("nobody@example.com", "whatever password");
    assert.deepEqual(unknown, { error: "بيانات الدخول غير صحيحة" });

    assert.equal(await auth.verifyPassword("x", "not-a-valid-hash"), false);
    assert.equal(await auth.verifyPassword("x", "scrypt$1$2$3$zz$zz"), false);

    db.run(
      `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
       VALUES ('expired', ?, 'hash', '2000-01-01T00:00:00.000Z', ?)`,
      created.id,
      db.nowIso(),
    );
    auth.purgeExpiredSessions();
    assert.equal(
      db.get<{ count: number }>("SELECT COUNT(*) AS count FROM sessions WHERE id = 'expired'")
        ?.count,
      0,
    );

    const first = rateLimit.rateLimit("unit-test-login", 2, 60_000);
    const second = rateLimit.rateLimit("unit-test-login", 2, 60_000);
    const third = rateLimit.rateLimit("unit-test-login", 2, 60_000);
    assert.equal(first.ok, true);
    assert.equal(second.ok, true);
    assert.equal(third.ok, false);
    assert.ok(third.retryAfterSeconds >= 1);
  } finally {
    db.closeDb();
    for (const suffix of ["", "-wal", "-shm"]) {
      try {
        fs.rmSync(`${dbPath}${suffix}`, { force: true });
      } catch {
        // ignore cleanup errors
      }
    }
  }
});
