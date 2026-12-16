#!/usr/bin/env node
'use strict';
/**
 * Print Calc Pro — server/diagnostics.js (v3.0.0)
 * =================================================
 * Builds the "Send diagnostics" zip: ONE file the owner sends on
 * WhatsApp to support. Allow-list ONLY — the builder reads exactly
 * the file names below and nothing else in the data dir:
 *
 *   logs/server.log (+ .1 / .2 rotations)
 *   logs/launcher.log (+ .1 / .2 rotations)
 *   health.json            (generated: version, schema, port, ...)
 *   backups.txt            (generated: LIST of backup file names only)
 *
 * NEVER included: the database (print-calc-pro.sqlite*), secret.txt,
 * any licence key, any password hash, any customer data. There is no
 * code path that can add another file: files are added by exact name
 * from the allow-list, never by scanning a directory.
 *
 * Zero dependencies: a minimal stored (no compression) ZIP writer
 * with a small CRC-32 implementation. Stored entries keep the code
 * tiny and the output deterministic; logs compress poorly in code
 * size terms and the zip is small anyway (each log is capped).
 */

// ---- CRC-32 (IEEE, as used by ZIP) ----
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c;
  }
  return table;
})();
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

// ---- minimal stored ZIP writer ----
function zipStore(files) {
  // files: [{ name (ASCII), data (Buffer) }]
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const crc = crc32(f.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); // local file header signature
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // flags: UTF-8 names
    local.writeUInt16LE(0, 8); // method: stored
    local.writeUInt16LE(0, 10); // mod time (unset — deterministic)
    local.writeUInt16LE(0x21, 12); // mod date (1980-01-01)
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(f.data.length, 18); // compressed size (= stored)
    local.writeUInt32LE(f.data.length, 22); // uncompressed size
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28); // extra length
    localParts.push(local, nameBuf, f.data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); // central directory signature
    central.writeUInt16LE(20, 4); // version made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(0x0800, 8); // flags: UTF-8 names
    central.writeUInt16LE(0, 10); // method: stored
    central.writeUInt16LE(0, 12); // mod time
    central.writeUInt16LE(0x21, 14); // mod date
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(f.data.length, 20);
    central.writeUInt32LE(f.data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30); // extra length
    central.writeUInt16LE(0, 32); // comment length
    central.writeUInt16LE(0, 34); // disk number
    central.writeUInt16LE(0, 36); // internal attributes
    central.writeUInt32LE(0, 38); // external attributes
    central.writeUInt32LE(offset, 42); // local header offset
    centralParts.push(central, nameBuf);
    offset += local.length + nameBuf.length + f.data.length;
  }
  const centralDir = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); // end of central directory
  end.writeUInt16LE(0, 4); // disk number
  end.writeUInt16LE(0, 6); // central dir start disk
  end.writeUInt16LE(files.length, 8); // entries on this disk
  end.writeUInt16LE(files.length, 10); // total entries
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16); // central dir offset
  end.writeUInt16LE(0, 20); // comment length
  return Buffer.concat([...localParts, centralDir, end]);
}

// ---- diagnostics content ----
const fs = require('fs');
const path = require('path');

// Allow-listed log files, relative to the data dir. Nothing else is
// ever read from disk by this module.
const LOG_FILES = [
  'logs/server.log', 'logs/server.log.1', 'logs/server.log.2',
  'logs/launcher.log', 'logs/launcher.log.1', 'logs/launcher.log.2',
];
const MAX_LOG_BYTES = 1024 * 1024; // last 1 MB of each log file

function readLogTail(absPath) {
  try {
    const st = fs.statSync(absPath);
    if (!st.isFile()) return null;
    const start = Math.max(0, st.size - MAX_LOG_BYTES);
    const fd = fs.openSync(absPath, 'r');
    try {
      const buf = Buffer.alloc(st.size - start);
      fs.readSync(fd, buf, 0, buf.length, start);
      return buf;
    } finally { fs.closeSync(fd); }
  } catch { return null; }
}

function listBackupNames(dataDir) {
  try {
    const dir = path.join(dataDir, 'backups');
    return fs.readdirSync(dir)
      .filter(f => /\.sqlite$/i.test(f))
      .map(f => {
        try { return { name: f, mtime: fs.statSync(path.join(dir, f)).mtime.toISOString() }; }
        catch { return { name: f, mtime: '' }; }
      })
      .sort((a, b) => (a.mtime < b.mtime ? 1 : -1));
  } catch { return []; }
}

// healthInfo: { version, schemaVersion, port, addonInstalled,
//   remoteEnabled, backupCount, installDir, dataDir, platform, osRelease }
// Returns { buffer, fileName, entries: [names] }.
function buildDiagnosticsZip(dataDir, healthInfo) {
  const files = [];
  for (const rel of LOG_FILES) {
    const data = readLogTail(path.join(dataDir, rel));
    if (data !== null) files.push({ name: rel.replace(/\\/g, '/'), data });
  }
  const info = Object.assign({}, healthInfo || {});
  files.push({
    name: 'health.json',
    data: Buffer.from(JSON.stringify(info, null, 2), 'utf8'),
  });
  const backups = listBackupNames(dataDir);
  const lines = ['Print Calc Pro — backup files present on this PC (names only, not the backups themselves):', ''];
  for (const b of backups) lines.push(b.name + (b.mtime ? '  (' + b.mtime + ')' : ''));
  if (!backups.length) lines.push('(no backups yet)');
  lines.push('', 'Total: ' + backups.length + ' backup file(s).');
  files.push({ name: 'backups.txt', data: Buffer.from(lines.join('\n'), 'utf8') });
  const now = new Date();
  const stamp = now.getFullYear() + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0') +
    '-' + String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0') + String(now.getSeconds()).padStart(2, '0');
  return {
    buffer: zipStore(files),
    fileName: 'PrintCalcPro-Diagnostics-' + stamp + '.zip',
    entries: files.map(f => f.name),
  };
}

module.exports = { crc32, zipStore, buildDiagnosticsZip, listBackupNames, LOG_FILES };
