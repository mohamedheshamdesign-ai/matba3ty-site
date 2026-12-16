#!/usr/bin/env node
'use strict';
/**
 * Print Calc Pro — server/backup-now.js (v3.0.0)
 * =================================================
 * Standalone backup / restore helper for the NSIS installer:
 * the pre-upgrade backup and the rollback restore. Runs on the
 * BUNDLED node.exe (node:sqlite is built in); it never starts the
 * server. The server MUST be stopped before this runs — the
 * installer stops it first (PID-file stop), so the database is quiet.
 *
 *   node backup-now.js --data-dir <dir> backup <out-file>
 *       VACUUM INTO <out-file> (never a raw copy of the live WAL
 *       database), then integrity_check the copy. Prints the file
 *       name on success. Exit 0 on success, non-zero on failure.
 *
 *   node backup-now.js --data-dir <dir> backup-auto <dir> <prefix>
 *       Same, but the file name is generated here:
 *       <dir>/<prefix>-<stamp>.sqlite (the NSIS installer has no
 *       easy timestamp). Prints the full path on success.
 *
 *   node backup-now.js --data-dir <dir> restore <backup-file>
 *       Validates the backup first (integrity_check + schema version
 *       + core tables — same checks as db.js checkSqliteFile). The
 *       current live file, if any, is preserved as
 *       print-calc-pro.sqlite.pre-rollback-<stamp> before the swap;
 *       the swap itself is copy-to-temp + rename, and stale -wal/-shm
 *       sidecars are removed. Exit 0 on success, non-zero on failure.
 *
 * No licence key, password, or secret is read, printed, or copied.
 */
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { resolveDataDir, dbFilePath, checkSqliteFile, todayStr } = require('./db');

function usage() {
  console.log('Usage: node backup-now.js [--data-dir <dir>] backup <out-file>');
  console.log('       node backup-now.js [--data-dir <dir>] backup-auto <dir> <prefix>');
  console.log('       node backup-now.js [--data-dir <dir>] restore <backup-file>');
}

function stamp() {
  const now = new Date();
  return todayStr() + '-' + now.toTimeString().slice(0, 8).replace(/:/g, '') +
    '-' + String(now.getMilliseconds()).padStart(3, '0');
}

function doBackup(dataDir, outFile) {
  const live = dbFilePath(dataDir);
  if (!fs.existsSync(live)) {
    console.error('backup-now: no live database at ' + live);
    return 1;
  }
  const out = path.resolve(outFile);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  if (fs.existsSync(out)) {
    console.error('backup-now: output file already exists: ' + out);
    return 1;
  }
  let raw;
  try {
    raw = new DatabaseSync(live, { readOnly: true });
    raw.exec("VACUUM INTO '" + out.replace(/'/g, "''") + "'");
  } catch (e) {
    console.error('backup-now: VACUUM INTO failed: ' + e.message);
    return 1;
  } finally {
    if (raw) { try { raw.close(); } catch { /* ignore */ } }
  }
  const check = checkSqliteFile(out);
  if (!check.ok) {
    try { fs.unlinkSync(out); } catch { /* ignore */ }
    console.error('backup-now: backup integrity check failed: ' + check.error);
    return 1;
  }
  console.log(out);
  return 0;
}

function doRestore(dataDir, backupFile) {
  const backup = path.resolve(backupFile);
  if (!fs.existsSync(backup)) {
    console.error('backup-now: backup file not found: ' + backup);
    return 1;
  }
  const check = checkSqliteFile(backup);
  if (!check.ok) {
    console.error('backup-now: backup failed validation: ' + check.error);
    return 1;
  }
  const live = dbFilePath(dataDir);
  if (fs.existsSync(live)) {
    const preserved = path.join(dataDir, 'print-calc-pro.sqlite.pre-rollback-' + stamp());
    try { fs.renameSync(live, preserved); } catch (e) {
      console.error('backup-now: could not preserve current database: ' + e.message);
      return 1;
    }
    console.log('backup-now: current database preserved as ' + path.basename(preserved));
  }
  try { fs.unlinkSync(live + '-wal'); } catch { /* ignore */ }
  try { fs.unlinkSync(live + '-shm'); } catch { /* ignore */ }
  const tmp = live + '.restore-tmp-' + process.pid;
  try {
    fs.copyFileSync(backup, tmp);
    fs.renameSync(tmp, live);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    console.error('backup-now: restore swap failed: ' + e.message);
    return 1;
  }
  const verify = checkSqliteFile(live);
  if (!verify.ok) {
    console.error('backup-now: restored database failed validation: ' + verify.error);
    return 1;
  }
  console.log('backup-now: restored ' + backup + ' as the live database');
  return 0;
}

function main() {
  const argv = process.argv.slice(2);
  let dataDir = null;
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--data-dir' && argv[i + 1]) { dataDir = path.resolve(argv[i + 1]); i++; }
    else if (argv[i].startsWith('--data-dir=')) { dataDir = path.resolve(argv[i].slice(11)); }
    else rest.push(argv[i]);
  }
  if (rest.length !== 2 && rest.length !== 3) {
    usage();
    return 2;
  }
  const dir = dataDir || resolveDataDir();
  if (rest[0] === 'backup' && rest.length === 2) return doBackup(dir, rest[1]);
  if (rest[0] === 'backup-auto' && rest.length === 3) {
    const outDir = path.resolve(rest[1]);
    const outFile = path.join(outDir, rest[2] + '-' + stamp() + '.sqlite');
    const code = doBackup(dir, outFile);
    if (code === 0) {
      // Record the exact path for the installer's rollback step (its
      // stdout may carry a trailing newline; this file is the truth).
      try {
        const marker = path.join(dir, 'pre-upgrade-latest.txt');
        const tmp = marker + '.tmp-' + process.pid;
        fs.writeFileSync(tmp, outFile, 'utf8');
        fs.renameSync(tmp, marker);
      } catch { /* the printed path is still the fallback */ }
    }
    return code;
  }
  if (rest[0] === 'restore' && rest.length === 2) return doRestore(dir, rest[1]);
  usage();
  return 2;
}

if (require.main === module) process.exit(main());
module.exports = { doBackup, doRestore };
