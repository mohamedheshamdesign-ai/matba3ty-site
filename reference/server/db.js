#!/usr/bin/env node
'use strict';
/**
 * Print Calc Pro — server/db.js (v2)
 * ===================================
 * SQLite data layer (Node built-in `node:sqlite`, zero dependencies).
 *
 *  - Data dir: %APPDATA%/PrintCalcPro/data (Windows),
 *    ~/.local/share/print-calc-pro (Linux),
 *    ~/Library/Application Support/PrintCalcPro (macOS),
 *    overridable with PRINT_CALC_PRO_DATA_DIR.
 *  - First run migrates the old install dir `server/data/` (db.json,
 *    secret.txt, backups/) into the new data dir, then migrates
 *    db.json into SQLite idempotently; the JSON is kept as a
 *    pre-migration backup copy.
 *  - WAL mode, PRAGMA foreign_keys=ON, busy_timeout=5000.
 *  - Numbered migrations in server/migrations/*.sql, tracked in
 *    schema_migrations. Runs inside a transaction on startup.
 *  - One `records` table holds every collection as JSON text
 *    (collection, id, version, data) — the data-access abstraction:
 *    PostgreSQL could replace SQLite later behind these helpers.
 *  - Money is stored as TEXT (Decimal strings) inside the JSON
 *    records, exactly as the API receives it; display is whole
 *    pounds only (never piastres).
 *  - `meta` holds deviceId, trial, license, revision (sync counter).
 *  - `stock_movements` is the inventory ledger (written by
 *    server/inventory.js through the raw DatabaseSync handle).
 *
 * All timestamps are UTC ISO strings, stored as TEXT.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA_VERSION = 5; // latest migration number in server/migrations/
const TRIAL_DAYS = 30;

function nowIso() { return new Date().toISOString(); }
function todayStr(d) {
  const t = d || new Date();
  return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') +
    '-' + String(t.getDate()).padStart(2, '0');
}
function clone(obj) { return JSON.parse(JSON.stringify(obj)); }
function safeJsonParse(text) {
  try { return { ok: true, value: JSON.parse(text) }; }
  catch (e) { return { ok: false, error: e.message }; }
}

// ------------------------------------------------------- data dir ----------
function resolveDataDir() {
  const override = process.env.PRINT_CALC_PRO_DATA_DIR;
  if (override && override.trim()) return path.resolve(override.trim());
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'PrintCalcPro', 'data');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'PrintCalcPro');
  }
  const xdg = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(xdg, 'print-calc-pro');
}

// Old v1 location: server/data/ next to this file (inside the install dir).
function legacyDataDir() {
  return path.join(__dirname, 'data');
}

function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); }

function dbFilePath(dataDir) { return path.join(dataDir, 'print-calc-pro.sqlite'); }
function pidFilePath(dataDir) { return path.join(dataDir, 'print-calc-pro.pid'); }

// ------------------------------------------------- legacy dir migration ----
/**
 * Copy the old server/data/ contents (db.json, secret.txt, backups/)
 * into the new data dir on first run. Never deletes the old files.
 * Returns { migrated: bool, files: string[] }.
 */
function migrateLegacyDir(dataDir) {
  const legacy = legacyDataDir();
  const copied = [];
  if (path.resolve(legacy) === path.resolve(dataDir)) return { migrated: false, files: [] };
  if (!fs.existsSync(legacy)) return { migrated: false, files: [] };
  if (fs.existsSync(dbFilePath(dataDir))) return { migrated: false, files: [] }; // already on SQLite
  ensureDir(dataDir);
  for (const name of ['db.json', 'secret.txt']) {
    const src = path.join(legacy, name);
    const dst = path.join(dataDir, name);
    if (fs.existsSync(src) && !fs.existsSync(dst)) {
      fs.copyFileSync(src, dst);
      copied.push(name);
    }
  }
  const legacyBackups = path.join(legacy, 'backups');
  if (fs.existsSync(legacyBackups)) {
    ensureDir(path.join(dataDir, 'backups'));
    for (const f of fs.readdirSync(legacyBackups)) {
      const src = path.join(legacyBackups, f);
      const dst = path.join(dataDir, 'backups', f);
      if (fs.statSync(src).isFile() && !fs.existsSync(dst)) {
        fs.copyFileSync(src, dst);
        copied.push('backups/' + f);
      }
    }
  }
  return { migrated: copied.length > 0, files: copied };
}

// ---------------------------------------------------------- migrations -----
function runMigrations(raw) {
  raw.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)');
  const applied = new Set(
    raw.prepare('SELECT version FROM schema_migrations').all().map(r => r.version)
  );
  const migDir = path.join(__dirname, 'migrations');
  const files = fs.existsSync(migDir)
    ? fs.readdirSync(migDir).filter(f => /^\d+_.*\.sql$/.test(f)).sort()
    : [];
  const ran = [];
  for (const file of files) {
    const version = parseInt(file.split('_')[0], 10);
    if (applied.has(version)) continue;
    const sql = fs.readFileSync(path.join(migDir, file), 'utf8');
    raw.exec('BEGIN IMMEDIATE');
    try {
      raw.exec(sql);
      raw.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)')
        .run(version, nowIso());
      raw.exec('COMMIT');
    } catch (e) {
      try { raw.exec('ROLLBACK'); } catch { /* ignore */ }
      throw new Error('migration ' + file + ' failed: ' + e.message);
    }
    ran.push(version);
  }
  return ran;
}

// ------------------------------------------------------- JSON migration ----
/**
 * Migrate a v1 db.json object into SQLite. Idempotent: guarded by the
 * meta key `json_migrated` (stores the source file's sha256) and by
 * INSERT OR IGNORE on every row. The source JSON file is NOT deleted;
 * the caller keeps it as the pre-migration backup copy.
 * Returns { migrated: bool, counts: {...} }.
 */
function migrateJson(raw, jsonDb, sourceHash) {
  const prev = raw.prepare("SELECT value FROM meta WHERE key='json_migrated'").get();
  if (prev && prev.value === sourceHash) return { migrated: false, counts: {} };
  if (prev && prev.value && prev.value !== sourceHash) {
    // A different JSON was already migrated once; do not re-import blindly.
    // Only import rows that do not exist yet (INSERT OR IGNORE below).
  }
  const counts = {};
  raw.exec('BEGIN IMMEDIATE');
  try {
    const insertRecord = raw.prepare(
      'INSERT OR IGNORE INTO records (collection, id, version, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const collections = jsonDb.collections || {};
    for (const coll of Object.keys(collections)) {
      if (!Array.isArray(collections[coll])) continue;
      let n = 0;
      for (const rec of collections[coll]) {
        if (!rec || typeof rec.id !== 'string') continue;
        insertRecord.run(
          coll, rec.id, typeof rec.version === 'number' ? rec.version : 1,
          JSON.stringify(rec),
          rec.createdAt || nowIso(), rec.updatedAt || nowIso()
        );
        n += 1;
      }
      counts[coll] = n;
    }
    // Settings document -> records('settings','settings')
    if (jsonDb.settings && typeof jsonDb.settings === 'object') {
      const s = Object.assign({}, jsonDb.settings);
      if (!s.id) s.id = 'settings';
      insertRecord.run('settings', 'settings',
        typeof s.version === 'number' ? s.version : 1,
        JSON.stringify(s), s.createdAt || nowIso(), s.updatedAt || nowIso());
      counts.settings = 1;
    }
    // Accounts (scrypt hashes preserved verbatim)
    const insertAccount = raw.prepare(
      'INSERT OR IGNORE INTO accounts (id, username, display_name, role, salt, password_hash, must_change_password, disabled, created_at, updated_at, version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    let accCount = 0;
    for (const a of jsonDb.accounts || []) {
      if (!a || typeof a.username !== 'string') continue;
      // Force a password change when the account still uses the known
      // v1 default password (admin123): verify without ever logging it.
      let mustChange = 0;
      try {
        const calc = crypto.scryptSync('admin123', Buffer.from(a.salt, 'hex'), 64).toString('hex');
        const x = Buffer.from(calc, 'hex'); const y = Buffer.from(a.passwordHash, 'hex');
        if (x.length === y.length && crypto.timingSafeEqual(x, y)) mustChange = 1;
      } catch { /* unparsable hash: leave mustChange = 0 */ }
      insertAccount.run(
        a.id || crypto.randomUUID(), a.username, a.displayName || '',
        a.role || 'salesperson', a.salt || '', a.passwordHash || '',
        mustChange, 0, a.createdAt || nowIso(), a.updatedAt || nowIso(),
        typeof a.version === 'number' ? a.version : 1
      );
      accCount += 1;
    }
    counts.accounts = accCount;
    // Meta: deviceId, trial, license, revision
    const setMeta = raw.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)");
    if (jsonDb.deviceId) {
      const cur = raw.prepare("SELECT value FROM meta WHERE key='device_id'").get();
      if (!cur) setMeta.run('device_id', jsonDb.deviceId);
    }
    if (jsonDb.trial) {
      const cur = raw.prepare("SELECT value FROM meta WHERE key='trial'").get();
      if (!cur) setMeta.run('trial', JSON.stringify(jsonDb.trial));
    }
    if (jsonDb.license) {
      const cur = raw.prepare("SELECT value FROM meta WHERE key='license'").get();
      if (!cur) setMeta.run('license', JSON.stringify(jsonDb.license));
    }
    if (typeof jsonDb.revision === 'number') {
      const cur = raw.prepare("SELECT value FROM meta WHERE key='revision'").get();
      if (!cur) setMeta.run('revision', String(jsonDb.revision));
    }
    // Idempotency keys
    const insertIdem = raw.prepare(
      'INSERT OR IGNORE INTO idempotency (key, status, body, at) VALUES (?, ?, ?, ?)'
    );
    for (const [k, v] of Object.entries(jsonDb.idempotency || {})) {
      if (v && typeof v === 'object') {
        insertIdem.run(k, v.status || 200, JSON.stringify(v.body || {}), v.at || nowIso());
      }
    }
    setMeta.run('json_migrated', sourceHash);
    raw.exec('COMMIT');
  } catch (e) {
    try { raw.exec('ROLLBACK'); } catch { /* ignore */ }
    throw e;
  }
  return { migrated: true, counts };
}

// ------------------------------------------------------------------ seed ---
function hashPassword(password, saltHex) {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, Buffer.from(salt, 'hex'), 64).toString('hex');
  return { salt, hash };
}

/**
 * Canonical standard machines — an EXACT copy of the app's own seed in
 * Print-Calc-Pro.html `seed()` (DB.machines, ids m1/m2/m3). No invented
 * machines, no invented specs, no invented prices: click cost, hourly
 * rate and setup cost all start EMPTY and are entered manually, exactly
 * like the paper catalog. The quote wizard needs a machine to price a
 * job, so a fresh server DB must ship with these, like the portable app.
 */
const STANDARD_MACHINES = [
  { id: 'm1', name: 'أوفست 70×100', spec: { minW: 35, minH: 25, maxW: 72, maxH: 102, printW: 70, printH: 100, gripper: 12, side: 8, tail: 8, maxColors: 4, duplex: 'turn', gsmMin: 80, gsmMax: 350, speed: 6000, setupMin: 30, setupSheets: 50, runWastePct: 3, finishingWastePct: 2 }, clickCostPerSheet: '', hourlyRate: '', setupCost: '' },
  { id: 'm2', name: 'ديجيتال A3', spec: { minW: 10, minH: 10, maxW: 33, maxH: 48, printW: 32, printH: 45, gripper: 5, side: 5, tail: 5, maxColors: 4, duplex: 'turn', gsmMin: 60, gsmMax: 300, speed: 3000, setupMin: 5, setupSheets: 2, runWastePct: 2, finishingWastePct: 1 }, clickCostPerSheet: '', hourlyRate: '', setupCost: '' },
  { id: 'm3', name: 'أوت دور (رول)', spec: { minW: 50, minH: 50, maxW: 320, maxH: 500, printW: 320, printH: 500, gripper: 0, side: 0, tail: 0, maxColors: 4, duplex: 'no', gsmMin: 0, gsmMax: 0, speed: 20, setupMin: 10, setupSheets: 0, runWastePct: 2, finishingWastePct: 0 }, clickCostPerSheet: '', hourlyRate: '', setupCost: '' },
];

/**
 * Insert the standard machines (INSERT OR IGNORE on the stable ids
 * m1/m2/m3 — never duplicates). Must be called inside the caller's
 * transaction; it starts none of its own. Returns how many rows the
 * statement attempted (the standard set size when run on an empty
 * machines collection).
 */
function seedMachines(raw) {
  const insertMachine = raw.prepare(
    'INSERT OR IGNORE INTO records (collection, id, version, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  for (const m of STANDARD_MACHINES) {
    const rec = Object.assign({}, clone(m), {
      createdAt: nowIso(), updatedAt: nowIso(), version: 1,
    });
    insertMachine.run('machines', rec.id, 1, JSON.stringify(rec), rec.createdAt, rec.updatedAt);
  }
  return STANDARD_MACHINES.length;
}

/**
 * Canonical standard finishing + sales products — an EXACT copy of the
 * app's own seed in Print-Calc-Pro.html `seed()` (DB.finishing f1..f18,
 * DB.products p-card..p-bag). No invented items, no invented prices:
 * every price/setup/min/readyPrice starts EMPTY and is entered manually,
 * exactly like the paper catalog. (Phase 1: the audit found the server
 * seeded neither — server-mode first run started with empty finishing
 * and product lists while the portable app shipped all 26.)
 */
const STANDARD_FINISHING = [
  { id: 'f1', name: 'قص', nameEn: 'Cutting', method: 'per_unit', price: '', setup: '', min: '' },
  { id: 'f2', name: 'طي', nameEn: 'Folding', method: 'per_unit', price: '', setup: '', min: '' },
  { id: 'f3', name: 'تكسير (تخديد)', nameEn: 'Creasing', method: 'per_unit', price: '', setup: '', min: '' },
  { id: 'f4', name: 'سلوفان لامع', nameEn: 'Gloss lamination', method: 'per_sheet', price: '', setup: '', min: '' },
  { id: 'f5', name: 'سلوفان مطفي', nameEn: 'Matte lamination', method: 'per_sheet', price: '', setup: '', min: '' },
  { id: 'f6', name: 'سلوفان سوفت تاتش', nameEn: 'Soft-touch lamination', method: 'per_sheet', price: '', setup: '', min: '' },
  { id: 'f7', name: 'ورنيش', nameEn: 'Varnish', method: 'per_sheet', price: '', setup: '', min: '' },
  { id: 'f8', name: 'سبوت UV', nameEn: 'Spot UV', method: 'per_sheet', price: '', setup: '', min: '' },
  { id: 'f9', name: 'فويل / تذهيب', nameEn: 'Foil', method: 'per_unit', price: '', setup: '', min: '' },
  { id: 'f10', name: 'بروز', nameEn: 'Emboss', method: 'per_unit', price: '', setup: '', min: '' },
  { id: 'f11', name: 'غائر', nameEn: 'Deboss', method: 'per_unit', price: '', setup: '', min: '' },
  { id: 'f12', name: 'قص فورمة (داي كت)', nameEn: 'Die-cut', method: 'per_unit', price: '', setup: '', min: '' },
  { id: 'f13', name: 'تخريم / شرشرة', nameEn: 'Perforation', method: 'per_unit', price: '', setup: '', min: '' },
  { id: 'f14', name: 'تجليد دبوس حصان', nameEn: 'Saddle stitch', method: 'per_unit', price: '', setup: '', min: '' },
  { id: 'f15', name: 'تجليد بشر (Perfect)', nameEn: 'Perfect binding', method: 'per_unit', price: '', setup: '', min: '' },
  { id: 'f16', name: 'تجليد خياطة', nameEn: 'Sewn binding', method: 'per_unit', price: '', setup: '', min: '' },
  { id: 'f17', name: 'تجليد سلك / حلزوني', nameEn: 'Wire-O / Spiral', method: 'per_unit', price: '', setup: '', min: '' },
  { id: 'f18', name: 'تجليد غلاف صلب', nameEn: 'Case binding', method: 'per_unit', price: '', setup: '', min: '' },
];

const STANDARD_PRODUCTS = [
  { id: 'p-card', name: 'كارت شخصي', nameEn: 'Business card', strategy: 'detailed', method: 'multiplier', factor: '2', minPrice: '', active: true, readyPrice: '' },
  { id: 'p-flyer', name: 'فلاير A5', nameEn: 'Flyer A5', strategy: 'detailed', method: 'multiplier', factor: '2', minPrice: '', active: true, readyPrice: '' },
  { id: 'p-brochure', name: 'بروشور', nameEn: 'Brochure', strategy: 'detailed', method: 'multiplier', factor: '2', minPrice: '', active: true, readyPrice: '' },
  { id: 'p-poster', name: 'بوستر', nameEn: 'Poster', strategy: 'detailed', method: 'multiplier', factor: '2', minPrice: '', active: true, readyPrice: '' },
  { id: 'p-book', name: 'كتاب', nameEn: 'Book', strategy: 'detailed', method: 'multiplier', factor: '2', minPrice: '', active: true, readyPrice: '' },
  { id: 'p-box', name: 'علبة', nameEn: 'Box', strategy: 'detailed', method: 'multiplier', factor: '2', minPrice: '', active: true, readyPrice: '' },
  { id: 'p-sticker', name: 'استيكر', nameEn: 'Sticker', strategy: 'detailed', method: 'multiplier', factor: '2', minPrice: '', active: true, readyPrice: '' },
  { id: 'p-bag', name: 'شنطة ورقية', nameEn: 'Paper bag', strategy: 'detailed', method: 'multiplier', factor: '2', minPrice: '', active: true, readyPrice: '' },
];

/**
 * Insert the standard finishing / products (INSERT OR IGNORE on the
 * stable ids — never duplicates). Same contract as seedMachines: must
 * be called inside the caller's transaction.
 */
function seedCollection(raw, collection, items) {
  const insert = raw.prepare(
    'INSERT OR IGNORE INTO records (collection, id, version, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  for (const item of items) {
    const rec = Object.assign({}, clone(item), {
      createdAt: nowIso(), updatedAt: nowIso(), version: 1,
    });
    insert.run(collection, rec.id, 1, JSON.stringify(rec), rec.createdAt, rec.updatedAt);
  }
  return items.length;
}
function seedFinishing(raw) { return seedCollection(raw, 'finishing', STANDARD_FINISHING); }
function seedProducts(raw) { return seedCollection(raw, 'products', STANDARD_PRODUCTS); }

/**
 * One-time backfill for EXISTING databases that have zero finishing /
 * products (all pre-Phase-1 server DBs shipped none): inserts the
 * standard set once and records the meta flag `finishing_seeded` /
 * `products_seeded`, so a later deliberate delete-all is NOT undone on
 * the next restart. Same pattern as ensureStandardMachines.
 * Returns { ensured: bool, count: number }.
 */
function ensureStandardCollection(raw, collection, items, flag) {
  const count = raw.prepare('SELECT COUNT(*) c FROM records WHERE collection=?').get(collection).c;
  if (count > 0) return { ensured: false, count };
  const done = raw.prepare('SELECT value FROM meta WHERE key=?').get(flag);
  if (done) return { ensured: false, count };
  raw.exec('BEGIN IMMEDIATE');
  try {
    seedCollection(raw, collection, items);
    raw.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(flag, '1');
    raw.exec('COMMIT');
    return { ensured: true, count: items.length };
  } catch (e) {
    try { raw.exec('ROLLBACK'); } catch { /* ignore */ }
    throw e;
  }
}
function ensureStandardFinishing(raw) {
  return ensureStandardCollection(raw, 'finishing', STANDARD_FINISHING, 'finishing_seeded');
}
function ensureStandardProducts(raw) {
  return ensureStandardCollection(raw, 'products', STANDARD_PRODUCTS, 'products_seeded');
}

/**
 * One-time backfill for EXISTING databases that have zero machines
 * (e.g. a v2.0.2 server DB, or a v1 JSON migration whose machines list
 * was empty): inserts the standard set once and records the meta flag
 * `machines_seeded`, so a later deliberate delete-all is NOT undone on
 * the next restart. A no-op when machines already exist or the flag is
 * set. Returns { ensured: bool, count: number }.
 */
function ensureStandardMachines(raw) {
  const count = raw.prepare("SELECT COUNT(*) c FROM records WHERE collection='machines'").get().c;
  if (count > 0) return { ensured: false, count };
  const done = raw.prepare("SELECT value FROM meta WHERE key='machines_seeded'").get();
  if (done) return { ensured: false, count };
  raw.exec('BEGIN IMMEDIATE');
  try {
    seedMachines(raw);
    raw.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('machines_seeded', ?)").run('1');
    raw.exec('COMMIT');
    return { ensured: true, count: STANDARD_MACHINES.length };
  } catch (e) {
    try { raw.exec('ROLLBACK'); } catch { /* ignore */ }
    throw e;
  }
}

/**
 * Seed a fresh database: NO accounts (Phase 3, v3.0.0). There is no
 * default password any more — the owner is created by the first-run
 * endpoint (POST /api/first-run/owner) with a password only he knows,
 * and the server returns a one-time recovery code with it. A database
 * that already has accounts (upgrades, v1 JSON migrations) is left
 * untouched: those accounts keep working, and any account that still
 * has must_change_password=1 keeps the forced-change flow.
 * The paper catalog (130 items, EMPTY prices), the standard machines,
 * finishing and sales products are still seeded here, exactly as
 * before. Returns { firstRun: bool, seededPapers: number,
 *   seededMachines: number, seededFinishing: number,
 *   seededProducts: number }.
 */
function seedIfEmpty(raw, catalogPath) {
  // Gate: seed exactly once. "Has accounts" alone is NOT the gate
  // any more (Phase 3 seeds NO accounts, so a fresh DB would re-seed
  // on every reopen and duplicate the paper catalog — papers use a
  // plain INSERT with fresh UUIDs). The gate is: no accounts AND no
  // papers AND no `seeded` meta flag. That covers a fresh DB (seeds,
  // sets the flag), an upgrade DB (has accounts — skips), and a v1
  // JSON migration that already brought papers (skips — the
  // machines/finishing/products backfills below cover the rest).
  const hasAccounts = raw.prepare('SELECT COUNT(*) c FROM accounts').get().c > 0;
  const hasPapers = raw.prepare("SELECT COUNT(*) c FROM records WHERE collection='papers'").get().c > 0;
  const seededFlag = raw.prepare("SELECT value FROM meta WHERE key='seeded'").get();
  if (hasAccounts || hasPapers || seededFlag) {
    return { firstRun: false, seededPapers: 0, seededMachines: 0, seededFinishing: 0, seededProducts: 0 };
  }
  raw.exec('BEGIN IMMEDIATE');
  try {
    let catalog = [];
    try {
      const parsed = safeJsonParse(fs.readFileSync(catalogPath, 'utf8'));
      if (parsed.ok && Array.isArray(parsed.value)) catalog = parsed.value;
    } catch { /* missing catalog: papers stay empty */ }
    const insertPaper = raw.prepare(
      'INSERT INTO records (collection, id, version, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const item of catalog) {
      const rec = {
        id: crypto.randomUUID(),
        name: item.name || '', group: item.group || '',
        gsm: item.gsm != null ? String(item.gsm) : '',
        sizeCm: '70x100', sheetsPerReam: null,
        unit: item.unit === 'ream' ? 'ream' : 'sheet',
        prices: [], // empty on purpose — prices are entered manually
        minStock: 0, onHand: 0, reserved: 0,
        createdAt: nowIso(), updatedAt: nowIso(), version: 1,
      };
      insertPaper.run('papers', rec.id, 1, JSON.stringify(rec), rec.createdAt, rec.updatedAt);
    }
    const setMeta = raw.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)");
    setMeta.run('seeded', '1');
    setMeta.run('device_id', crypto.randomUUID());
    setMeta.run('trial', JSON.stringify({ startDate: todayStr(), days: TRIAL_DAYS }));
    setMeta.run('license', JSON.stringify({ status: 'trial', key: null, payload: null, activatedAt: null, lastCheck: null }));
    setMeta.run('revision', '0');
    setMeta.run('machines_seeded', '1');
    setMeta.run('finishing_seeded', '1');
    setMeta.run('products_seeded', '1');
    const seededMachines = seedMachines(raw);
    const seededFinishing = seedFinishing(raw);
    const seededProducts = seedProducts(raw);
    raw.exec('COMMIT');
    return { firstRun: true, seededPapers: catalog.length, seededMachines, seededFinishing, seededProducts };
  } catch (e) {
    try { raw.exec('ROLLBACK'); } catch { /* ignore */ }
    throw e;
  }
}

// ------------------------------------------------------------- open/create ---
/**
 * Open (creating if needed) the SQLite database in `dataDir`.
 * Runs migrations, legacy-dir copy, JSON migration and seeding.
 * Returns the database handle object (see below).
 */
function openDatabase(dataDir) {
  const dir = dataDir || resolveDataDir();
  ensureDir(dir);
  ensureDir(path.join(dir, 'backups'));

  // 1) Copy old server/data/ files into the new data dir (first run only).
  const legacy = migrateLegacyDir(dir);

  const file = dbFilePath(dir);
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA journal_mode=WAL');
  raw.exec('PRAGMA foreign_keys=ON');
  raw.exec('PRAGMA busy_timeout=5000');
  raw.exec('PRAGMA synchronous=NORMAL');

  // 2) Migrations.
  const migrationsRan = runMigrations(raw);

  // 3) JSON -> SQLite migration (idempotent; JSON kept as backup copy).
  let jsonMigration = { migrated: false, counts: {} };
  const jsonPath = path.join(dir, 'db.json');
  if (fs.existsSync(jsonPath)) {
    const text = fs.readFileSync(jsonPath, 'utf8');
    const hash = crypto.createHash('sha256').update(text).digest('hex');
    const parsed = safeJsonParse(text);
    if (!parsed.ok) throw new Error('db.json is not valid JSON: ' + parsed.error);
    jsonMigration = migrateJson(raw, parsed.value, hash);
    if (jsonMigration.migrated) {
      // Keep the JSON as the pre-migration backup copy (never delete it).
      const backupName = 'db.json.pre-migration-' + todayStr() + '.json';
      const backupPath = path.join(dir, backupName);
      if (!fs.existsSync(backupPath)) fs.copyFileSync(jsonPath, backupPath);
    }
  }

  // 4) Seed if the database is brand new.
  const catalogPath = path.join(__dirname, '..', 'shared', 'paper-catalog.json');
  const seed = seedIfEmpty(raw, catalogPath);

  // 4b) One-time backfill for existing DBs that have zero machines
  // (v2.0.2 server DBs shipped none, and neither did the quote wizard
  // have a machine-creation UI). No-op on fresh DBs (already seeded)
  // and on DBs that already have machines.
  const machinesBackfill = ensureStandardMachines(raw);

  // 4c) Same backfill for finishing + sales products (Phase 1: pre-Phase-1
  // server DBs shipped neither — only the portable app seeded them).
  const finishingBackfill = ensureStandardFinishing(raw);
  const productsBackfill = ensureStandardProducts(raw);

  // 5) Make sure meta defaults exist.
  const ensureMeta = raw.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES (?, ?)");
  ensureMeta.run('device_id', crypto.randomUUID());
  ensureMeta.run('trial', JSON.stringify({ startDate: todayStr(), days: TRIAL_DAYS }));
  ensureMeta.run('license', JSON.stringify({ status: 'trial', key: null, payload: null, activatedAt: null, lastCheck: null }));
  ensureMeta.run('revision', '0');
  // Default settings document.
  const settingsRow = raw.prepare("SELECT data FROM records WHERE collection='settings' AND id='settings'").get();
  if (!settingsRow) {
    const s = {
      id: 'settings', version: 1, shopName: '', phone: '', address: '',
      currency: 'EGP', legacyPublicKeyJwk: null,
      backupIntervalHours: 24, externalBackupPath: '',
      createdAt: nowIso(), updatedAt: nowIso(),
    };
    raw.prepare('INSERT INTO records (collection, id, version, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run('settings', 'settings', 1, JSON.stringify(s), s.createdAt, s.updatedAt);
  }

  return wrap(raw, dir, { legacy, migrationsRan, jsonMigration, seed, machinesBackfill, finishingBackfill, productsBackfill });
}

// ------------------------------------------------------------------ wrap ---
function wrap(raw, dir, info) {
  const db = {
    raw, // the DatabaseSync handle (inventory.js receives this)
    dir,
    file: dbFilePath(dir),
    info,

    get(sql, ...params) { return raw.prepare(sql).get(...params); },
    all(sql, ...params) { return raw.prepare(sql).all(...params); },
    run(sql, ...params) { return raw.prepare(sql).run(...params); },
    exec(sql) { return raw.exec(sql); },
    close() { raw.close(); },

    // Run fn() inside a single writer transaction (BEGIN IMMEDIATE).
    // node:sqlite on this Node build has no db.transaction(), so we
    // manage BEGIN/COMMIT/ROLLBACK explicitly.
    transaction(fn) {
      raw.exec('BEGIN IMMEDIATE');
      try {
        const result = fn(db);
        raw.exec('COMMIT');
        return result;
      } catch (e) {
        try { raw.exec('ROLLBACK'); } catch { /* ignore */ }
        throw e;
      }
    },

    getMeta(key) {
      const row = raw.prepare('SELECT value FROM meta WHERE key=?').get(key);
      return row ? row.value : null;
    },
    setMeta(key, value) {
      raw.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)").run(key, value);
    },
    getMetaJson(key, fallback) {
      const v = db.getMeta(key);
      if (v == null) return fallback;
      const p = safeJsonParse(v);
      return p.ok ? p.value : fallback;
    },
    setMetaJson(key, value) { db.setMeta(key, JSON.stringify(value)); },

    getRevision() {
      const v = db.getMeta('revision');
      const n = parseInt(v || '0', 10);
      return Number.isNaN(n) ? 0 : n;
    },
    bumpRevision() {
      const next = db.getRevision() + 1;
      db.setMeta('revision', String(next));
      return next;
    },

    // ---- generic record helpers (collection = JSON documents) ----
    listRecords(collection) {
      return raw.prepare('SELECT data FROM records WHERE collection=? ORDER BY created_at ASC')
        .all(collection).map(r => JSON.parse(r.data));
    },
    getRecord(collection, id) {
      const row = raw.prepare('SELECT data FROM records WHERE collection=? AND id=?').get(collection, id);
      return row ? JSON.parse(row.data) : null;
    },
    insertRecord(collection, rec) {
      raw.prepare('INSERT INTO records (collection, id, version, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(collection, rec.id, rec.version || 1, JSON.stringify(rec),
          rec.createdAt || nowIso(), rec.updatedAt || nowIso());
    },
    updateRecord(collection, rec) {
      raw.prepare('UPDATE records SET version=?, data=?, updated_at=? WHERE collection=? AND id=?')
        .run(rec.version, JSON.stringify(rec), rec.updatedAt || nowIso(), collection, rec.id);
    },
    deleteRecord(collection, id) {
      raw.prepare('DELETE FROM records WHERE collection=? AND id=?').run(collection, id);
    },

    // ---- accounts ----
    getAccountByUsername(username) {
      const row = raw.prepare('SELECT * FROM accounts WHERE username=?').get(username);
      return row ? accountFromRow(row) : null;
    },
    getAccountById(id) {
      const row = raw.prepare('SELECT * FROM accounts WHERE id=?').get(id);
      return row ? accountFromRow(row) : null;
    },
    listAccounts() {
      return raw.prepare('SELECT * FROM accounts ORDER BY created_at ASC').all().map(accountFromRow);
    },

    // ---- idempotency ----
    getIdempotent(key) {
      const row = raw.prepare('SELECT status, body FROM idempotency WHERE key=?').get(key);
      if (!row) return null;
      const p = safeJsonParse(row.body);
      return { status: row.status, body: p.ok ? p.value : {} };
    },
    storeIdempotent(key, status, bodyObj) {
      raw.prepare("INSERT OR REPLACE INTO idempotency (key, status, body, at) VALUES (?, ?, ?, ?)")
        .run(key, status, JSON.stringify(bodyObj), nowIso());
      // Cap the table at 2000 rows (oldest first).
      const count = raw.prepare('SELECT COUNT(*) c FROM idempotency').get().c;
      if (count > 2000) {
        raw.prepare('DELETE FROM idempotency WHERE key IN (SELECT key FROM idempotency ORDER BY at ASC LIMIT ?)')
          .run(count - 2000);
      }
    },

    // ---- backups: NEVER copy a live WAL DB; VACUUM INTO a snapshot ----
    vacuumInto(destPath) {
      const escaped = destPath.replace(/'/g, "''");
      raw.exec("VACUUM INTO '" + escaped + "'");
    },
    integrityCheck(filePath) {
      const other = new DatabaseSync(filePath, { readOnly: true });
      try {
        const row = other.prepare('PRAGMA integrity_check').get();
        return row && row.integrity_check === 'ok';
      } finally { other.close(); }
    },
  };
  return db;
}

// ------------------------------------------- corrupt-DB auto-restore (v3) ----
// Startup health check + automatic restore of the latest good backup.
// Called BEFORE openDatabase() at server startup (server.js start()).
//
// checkSqliteFile(filePath) — read-only probe: PRAGMA integrity_check
// must be 'ok', the schema version must not exceed SCHEMA_VERSION, and
// the three core tables (accounts, records, meta) must exist.
// Returns { ok, error?, schemaVersion? }.
//
// ensureHealthyDatabase(dataDir):
//   - No DB file yet: nothing to do ({ ok: true, restored: false }).
//   - DB file passes checkSqliteFile(): nothing to do.
//   - Otherwise: the corrupt file is RENAMED to
//     print-calc-pro.sqlite.corrupt-<stamp> (never deleted — support may
//     need it), then backups are tried newest-first; the first one
//     passing checkSqliteFile() is copied in as the live database
//     (copy to temp + rename, so a reader never sees a half-written
//     file; stale -wal/-shm sidecars are removed). A db-restored.json
//     notice file is written so the app can tell the owner in plain
//     Arabic what happened and which backup date was restored.
//   - If no backup passes, the live file stays absent and the server
//     starts fresh (seeded as first run); the notice says fresh: true.
//   Never throws: on any unexpected error it returns { ok: false, error }
//   and the caller falls back to a plain openDatabase() attempt.
function checkSqliteFile(filePath) {
  let other;
  try {
    other = new DatabaseSync(filePath, { readOnly: true });
    const row = other.prepare('PRAGMA integrity_check').get();
    if (!row || row.integrity_check !== 'ok') return { ok: false, error: 'integrity-check-failed' };
    let maxVersion = 0;
    try {
      const r = other.prepare('SELECT MAX(version) v FROM schema_migrations').get();
      maxVersion = r && r.v != null ? r.v : 0;
    } catch { return { ok: false, error: 'not-a-print-calc-pro-backup' }; }
    if (maxVersion > SCHEMA_VERSION) return { ok: false, error: 'backup-schema-too-new' };
    const hasTables = other.prepare(
      "SELECT COUNT(*) c FROM sqlite_master WHERE type='table' AND name IN ('accounts','records','meta')"
    ).get().c;
    if (hasTables < 3) return { ok: false, error: 'not-a-print-calc-pro-backup' };
    // Phase 4 fix-first: how many accounts the file holds, so the
    // auto-restore can prefer a backup that still has an owner (a
    // 0-account backup predates first-run setup and would wipe the
    // owner if restored over a live DB that had one).
    let accounts = null;
    try { accounts = other.prepare('SELECT COUNT(*) c FROM accounts').get().c; } catch { accounts = null; }
    return { ok: true, schemaVersion: maxVersion, accounts };
  } catch (e) {
    return { ok: false, error: 'cannot-open: ' + e.message };
  } finally {
    if (other) { try { other.close(); } catch { /* ignore */ } }
  }
}

function dbRestoredNoticePath(dataDir) { return path.join(dataDir, 'db-restored.json'); }
function readDbRestoredNotice(dataDir) {
  try {
    const p = dbRestoredNoticePath(dataDir);
    if (!fs.existsSync(p)) return null;
    const parsed = safeJsonParse(fs.readFileSync(p, 'utf8'));
    return parsed.ok ? parsed.value : null;
  } catch { return null; }
}
function clearDbRestoredNotice(dataDir) {
  try { fs.unlinkSync(dbRestoredNoticePath(dataDir)); } catch { /* ignore */ }
}

function ensureHealthyDatabase(dataDir) {
  const dir = dataDir || resolveDataDir();
  const live = dbFilePath(dir);
  try {
    if (!fs.existsSync(live)) return { ok: true, restored: false, fresh: false };
    const check = checkSqliteFile(live);
    if (check.ok) return { ok: true, restored: false, fresh: false };
    // Corrupt live database: preserve it, never delete it.
    const now = new Date();
    const stamp = todayStr() + '-' + now.toTimeString().slice(0, 8).replace(/:/g, '') +
      '-' + String(now.getMilliseconds()).padStart(3, '0');
    const corruptName = 'print-calc-pro.sqlite.corrupt-' + stamp;
    try { fs.renameSync(live, path.join(dir, corruptName)); } catch (e) {
      return { ok: false, error: 'could-not-preserve-corrupt-db: ' + e.message };
    }
    try { fs.unlinkSync(live + '-wal'); } catch { /* ignore */ }
    try { fs.unlinkSync(live + '-shm'); } catch { /* ignore */ }
    // Newest backup first. Phase 4 fix-first: prefer the newest GOOD
    // backup that still has accounts; a 0-account (pre-owner) backup
    // is only a last resort — restoring it over a DB that had an owner
    // wipes that owner. (First pass: with accounts; second pass: any.)
    const backupDir = path.join(dir, 'backups');
    let backups = [];
    try {
      backups = fs.readdirSync(backupDir)
        .filter(f => /\.sqlite$/i.test(f))
        .map(f => { const p = path.join(backupDir, f); return { name: f, path: p, mtime: fs.statSync(p).mtimeMs }; })
        .sort((a, b) => b.mtime - a.mtime);
    } catch { backups = []; }
    const goodBackups = [];
    for (const b of backups) {
      const c = checkSqliteFile(b.path);
      if (c.ok) goodBackups.push({ b, accounts: c.accounts });
    }
    const ordered = goodBackups.filter(x => (x.accounts || 0) > 0)
      .concat(goodBackups.filter(x => (x.accounts || 0) <= 0));
    for (const { b, accounts } of ordered) {
      const tmp = live + '.restore-tmp-' + process.pid;
      try {
        fs.copyFileSync(b.path, tmp);
        fs.renameSync(tmp, live);
      } catch (e) {
        try { fs.unlinkSync(tmp); } catch { /* ignore */ }
        continue;
      }
      const notice = {
        at: nowIso(), backupName: b.name,
        backupDate: new Date(b.mtime).toISOString(),
        fresh: false, corruptName,
        preOwner: (accounts || 0) === 0,
      };
      try { fs.writeFileSync(dbRestoredNoticePath(dir), JSON.stringify(notice), 'utf8'); } catch { /* ignore */ }
      return { ok: true, restored: true, fresh: false, backupName: b.name, backupDate: notice.backupDate, corruptName, preOwner: notice.preOwner };
    }
    // No good backup: start fresh (seeded). The notice says so plainly.
    const notice = { at: nowIso(), backupName: null, backupDate: null, fresh: true, corruptName };
    try { fs.writeFileSync(dbRestoredNoticePath(dir), JSON.stringify(notice), 'utf8'); } catch { /* ignore */ }
    return { ok: true, restored: true, fresh: true, backupName: null, backupDate: null, corruptName };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function accountFromRow(row) {
  return {
    id: row.id, username: row.username, displayName: row.display_name || '',
    role: row.role, salt: row.salt, passwordHash: row.password_hash,
    mustChangePassword: row.must_change_password === 1,
    disabled: row.disabled === 1,
    createdAt: row.created_at, updatedAt: row.updated_at, version: row.version,
  };
}

function publicAccount(acc) {
  return {
    id: acc.id, username: acc.username, displayName: acc.displayName || '',
    role: acc.role, mustChangePassword: !!acc.mustChangePassword,
    disabled: !!acc.disabled,
    createdAt: acc.createdAt, updatedAt: acc.updatedAt, version: acc.version,
  };
}

module.exports = {
  resolveDataDir, legacyDataDir, dbFilePath, pidFilePath,
  migrateLegacyDir, runMigrations, migrateJson, seedIfEmpty,
  seedMachines, ensureStandardMachines, STANDARD_MACHINES,
  seedFinishing, seedProducts, ensureStandardFinishing,
  ensureStandardProducts, STANDARD_FINISHING, STANDARD_PRODUCTS,
  openDatabase, hashPassword, publicAccount, accountFromRow,
  checkSqliteFile, ensureHealthyDatabase, readDbRestoredNotice,
  clearDbRestoredNotice,
  SCHEMA_VERSION, TRIAL_DAYS, nowIso, todayStr, clone, safeJsonParse,
};
