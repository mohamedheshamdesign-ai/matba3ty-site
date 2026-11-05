import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  backupDatabase,
  restoreDatabase,
  verifyDatabase,
  timestampedBackupName,
} from "../lib/backup";

function makeTempDb(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "matba3ty-backup-"));
  const file = path.join(dir, "source.db");
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("CREATE TABLE items (id TEXT PRIMARY KEY, label TEXT NOT NULL);");
  db.exec("INSERT INTO items (id, label) VALUES ('a', 'first');");
  db.exec("PRAGMA user_version = 1;");
  db.close();
  return file;
}

function readLabel(file: string): string | undefined {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const row = db.prepare("SELECT label FROM items WHERE id = 'a'").get() as
      | { label: string }
      | undefined;
    return row?.label;
  } finally {
    db.close();
  }
}

test("backup creates a consistent, verified single-file snapshot", () => {
  const source = makeTempDb();
  const destDir = fs.mkdtempSync(path.join(os.tmpdir(), "matba3ty-backup-out-"));
  const destination = path.join(destDir, "snapshot.db");

  const report = backupDatabase({ sourcePath: source, destinationPath: destination });

  assert.equal(report.integrity, "ok");
  assert.equal(report.userVersion, 1);
  assert.ok(report.bytes > 0);
  assert.ok(fs.existsSync(destination));
  assert.deepEqual(verifyDatabase(destination), { integrity: "ok", userVersion: 1 });
  assert.equal(readLabel(destination), "first");
  // Snapshot is a single file: no WAL sidecars travel with it.
  assert.ok(!fs.existsSync(`${destination}-wal`));
});

test("backup captures WAL-committed data and restore recovers it to a fresh file", () => {
  const source = makeTempDb();
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "matba3ty-restore-"));
  const backupPath = path.join(workDir, "backup.db");
  backupDatabase({ sourcePath: source, destinationPath: backupPath });

  // Mutate the original after the backup; restore must not see this.
  const db = new DatabaseSync(source);
  db.exec("UPDATE items SET label = 'changed' WHERE id = 'a'");
  db.exec("INSERT INTO items (id, label) VALUES ('b', 'later');");
  db.close();
  assert.equal(readLabel(source), "changed");

  const target = path.join(workDir, "restored.db");
  const report = restoreDatabase({ backupPath, targetPath: target });
  assert.equal(report.integrity, "ok");
  assert.equal(readLabel(target), "first");
  // The original database is untouched by the restore.
  assert.equal(readLabel(source), "changed");
});

test("backup of a missing database fails instead of creating an empty file", () => {
  assert.throws(() =>
    backupDatabase({
      sourcePath: path.join(os.tmpdir(), "definitely-missing-matba3ty.db"),
      destinationPath: path.join(os.tmpdir(), "out.db"),
    }),
  );
});

test("restore refuses a corrupt backup", () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "matba3ty-corrupt-"));
  const fake = path.join(workDir, "fake.db");
  fs.writeFileSync(fake, "this is not a sqlite database");
  assert.throws(() =>
    restoreDatabase({
      backupPath: fake,
      targetPath: path.join(workDir, "target.db"),
    }),
  );
});

test("restore refuses a missing backup and does not create a target", () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "matba3ty-missing-"));
  assert.throws(() =>
    restoreDatabase({
      backupPath: path.join(workDir, "missing.db"),
      targetPath: path.join(workDir, "target.db"),
    }),
  );
  assert.equal(fs.existsSync(path.join(workDir, "target.db")), false);
});

test("failed restore of a corrupt backup leaves the existing target untouched", () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "matba3ty-restore-fail-"));
  const fake = path.join(workDir, "fake.db");
  fs.writeFileSync(fake, "this is not a sqlite database");
  const target = path.join(workDir, "target.db");
  fs.writeFileSync(target, "sentinel-content");

  assert.throws(() =>
    restoreDatabase({ backupPath: fake, targetPath: target }),
  );
  // The target must not have been replaced by the corrupt snapshot.
  assert.equal(fs.readFileSync(target, "utf8"), "sentinel-content");
});

test("restore removes stale WAL sidecars from the replaced target", () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "matba3ty-sidecars-"));
  const source = makeTempDb();
  const backupPath = path.join(workDir, "backup.db");
  backupDatabase({ sourcePath: source, destinationPath: backupPath });

  const target = path.join(workDir, "target.db");
  const report = restoreDatabase({ backupPath, targetPath: target });
  assert.equal(report.integrity, "ok");

  // Stale journal sidecars must not survive a restore onto the same target.
  fs.writeFileSync(`${target}-wal`, "stale");
  fs.writeFileSync(`${target}-shm`, "stale");
  const second = restoreDatabase({ backupPath, targetPath: target });
  assert.equal(second.integrity, "ok");
  assert.equal(fs.existsSync(`${target}-wal`), false);
  assert.equal(fs.existsSync(`${target}-shm`), false);
});

test("timestampedBackupName is filesystem safe", () => {
  const name = timestampedBackupName(new Date("2026-11-04T12:00:00.000Z"));
  assert.match(name, /^matba3ty-2026-11-04-12-00-00-000\.db$/);
  assert.ok(!name.includes(":"));
});
