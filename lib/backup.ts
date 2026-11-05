/**
 * WAL-consistent backup and restore helpers for the SQLite database.
 *
 * `DatabaseSync` in Node 24 does not expose the SQLite online-backup API
 * (`sqlite3_backup_*`), but it supports `VACUUM INTO`, which produces a
 * single-file, transactionally consistent snapshot of the database — the
 * equivalent of the backup API for this app's purposes. Unlike copying the
 * `.db` file (plus its `-wal`/`-shm` sidecars) by hand, `VACUUM INTO` never
 * produces a torn or half-checked-out file.
 *
 * All functions take explicit paths so tests can run against isolated
 * temporary databases; nothing here touches the real database unless the
 * caller passes its path.
 */

import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

export type BackupReport = {
  source: string;
  destination: string;
  bytes: number;
  integrity: "ok";
  userVersion: number;
};

export type RestoreReport = {
  backup: string;
  destination: string;
  integrity: "ok";
  userVersion: number;
};

export function quoteSqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function verifyDatabase(filePath: string): {
  integrity: "ok";
  userVersion: number;
} {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Database file does not exist: ${path.basename(filePath)}`);
  }
  const db = new DatabaseSync(filePath, { readOnly: true });
  try {
    const row = db.prepare("PRAGMA integrity_check").get() as
      | { integrity_check: string }
      | undefined;
    if (row?.integrity_check !== "ok") {
      throw new Error(
        `Database integrity check failed: ${row?.integrity_check ?? "unknown"}`,
      );
    }
    const versionRow = db.prepare("PRAGMA user_version").get() as
      | { user_version: number }
      | undefined;
    return {
      integrity: "ok",
      userVersion: Number(versionRow?.user_version ?? 0),
    };
  } finally {
    db.close();
  }
}

/**
 * Creates a consistent single-file snapshot of `sourcePath` at
 * `destinationPath` with `VACUUM INTO`, then verifies the snapshot.
 *
 * Safe to run while the app is serving traffic: SQLite takes the snapshot
 * under a read transaction, so writers are never blocked by file copying and
 * the snapshot cannot be half-written. Any existing file at the destination
 * is replaced atomically (write to a temp name, then rename).
 */
export function backupDatabase(input: {
  sourcePath: string;
  destinationPath: string;
}): BackupReport {
  const { sourcePath, destinationPath } = input;
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Source database does not exist: ${sourcePath}`);
  }
  fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
  const tempPath = `${destinationPath}.tmp-${process.pid}`;
  if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);

  const db = new DatabaseSync(sourcePath);
  try {
    db.exec(`VACUUM INTO ${quoteSqlString(tempPath)}`);
    fs.renameSync(tempPath, destinationPath);
  } catch (error) {
    // Best-effort cleanup of the abandoned temporary snapshot; the atomic
    // rename means a failure here never leaves a partial destination behind.
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // cleanup is best-effort only; the original error is what matters
    }
    throw error;
  } finally {
    db.close();
  }
  const verified = verifyDatabase(destinationPath);
  return {
    source: sourcePath,
    destination: destinationPath,
    bytes: fs.statSync(destinationPath).size,
    integrity: verified.integrity,
    userVersion: verified.userVersion,
  };
}

/**
 * Restores a backup file onto `targetPath` and verifies it.
 *
 * The application server must be STOPPED before restoring: SQLite files are
 * not hot-swappable while a connection is open, and the app's pooled
 * connection would keep writing to the old file otherwise. This function
 * replaces the target atomically and runs an integrity check before
 * reporting success.
 */
export function restoreDatabase(input: {
  backupPath: string;
  targetPath: string;
}): RestoreReport {
  const { backupPath, targetPath } = input;
  verifyDatabase(backupPath);
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tempPath = `${targetPath}.restore-${process.pid}`;
  try {
    fs.copyFileSync(backupPath, tempPath);
    fs.renameSync(tempPath, targetPath);
  } catch (error) {
    // Best-effort cleanup of the abandoned temporary restore file; the
    // atomic rename means a failed restore never damages the target.
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // cleanup is best-effort only; the original error is what matters
    }
    throw error;
  }
  // Remove any stale WAL sidecars so the restored file cannot be merged with
  // pre-restore journal content.
  for (const suffix of ["-wal", "-shm", "-journal"]) {
    const sidecar = `${targetPath}${suffix}`;
    if (fs.existsSync(sidecar)) fs.unlinkSync(sidecar);
  }
  const verified = verifyDatabase(targetPath);
  return {
    backup: backupPath,
    destination: targetPath,
    integrity: verified.integrity,
    userVersion: verified.userVersion,
  };
}

export function resolveDatabasePath(): string {
  const configured = process.env.DATABASE_PATH?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), "var", "matba3ty.db");
}

export function timestampedBackupName(now = new Date()): string {
  const stamp = now
    .toISOString()
    .replace(/[:.]/g, "-")
    .replace("T", "-")
    .replace("Z", "");
  return `matba3ty-${stamp}.db`;
}
