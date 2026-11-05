import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * Phase C migration v4 is additive and safe on an existing v3 database:
 * - old history rows are preserved,
 * - `internal_note` columns are added with NULL,
 * - reopening does not re-run the migration or fail.
 */
test("migration v4 adds internal_note without touching existing history", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "matba3ty-migration-v4-"));
  const dbPath = path.join(dir, "legacy.db");
  process.env.DATABASE_PATH = dbPath;
  process.env.SESSION_SECRET = "test-secret-".padEnd(48, "x");

  // Note: later phases append migrations (Phase D moved the schema to v5),
  // so a fresh migration run is expected to land there. The v4 behavior
  // asserted below (internal_note columns, preserved rows, idempotent
  // reopen) is unchanged.
  const raw = new DatabaseSync(dbPath);
  raw.exec(`
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE order_status_history (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      status TEXT NOT NULL,
      note TEXT,
      actor_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE quote_status_history (
      id TEXT PRIMARY KEY,
      quote_id TEXT NOT NULL,
      from_status TEXT,
      status TEXT NOT NULL,
      note TEXT,
      actor_id TEXT,
      created_at TEXT NOT NULL
    );
    INSERT INTO order_status_history VALUES
      ('oh-1', 'legacy-order', 'new', 'ملاحظة قديمة', NULL, '2026-01-01T00:00:00.000Z');
    INSERT INTO quote_status_history VALUES
      ('qh-1', 'legacy-quote', 'new', 'reviewing', 'ملاحظة عرض قديمة', NULL, '2026-01-01T00:00:00.000Z');
    PRAGMA user_version = 3;
  `);
  raw.close();

  const db = await import("../lib/db");
  try {
    db.getDb();
    const version = db.getDb().prepare("PRAGMA user_version").get() as {
      user_version: number;
    };
    assert.equal(version.user_version, 5);

    const orderColumns = db
      .getDb()
      .prepare("PRAGMA table_info(order_status_history)")
      .all() as { name: string }[];
    assert.ok(orderColumns.some((column) => column.name === "internal_note"));

    const quoteColumns = db
      .getDb()
      .prepare("PRAGMA table_info(quote_status_history)")
      .all() as { name: string }[];
    assert.ok(quoteColumns.some((column) => column.name === "internal_note"));

    const orderRow = db.get<{
      note: string;
      internal_note: string | null;
    }>(
      "SELECT note, internal_note FROM order_status_history WHERE id = 'oh-1'",
    );
    assert.equal(orderRow?.note, "ملاحظة قديمة");
    assert.equal(orderRow?.internal_note, null);

    const quoteRow = db.get<{
      from_status: string;
      note: string;
      internal_note: string | null;
    }>(
      "SELECT from_status, note, internal_note FROM quote_status_history WHERE id = 'qh-1'",
    );
    assert.equal(quoteRow?.from_status, "new");
    assert.equal(quoteRow?.note, "ملاحظة عرض قديمة");
    assert.equal(quoteRow?.internal_note, null);

    // Reopen: the migration must be a no-op the second time.
    db.closeDb();
    db.getDb();
    const reopened = db.getDb().prepare("PRAGMA user_version").get() as {
      user_version: number;
    };
    assert.equal(reopened.user_version, 5);
  } finally {
    db.closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
