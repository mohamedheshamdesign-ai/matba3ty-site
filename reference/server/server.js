#!/usr/bin/env node
'use strict';
/**
 * Print Calc Pro — LAN Server v2.0.0
 * ====================================
 * Zero-dependency Node.js server (built-ins only: http, fs, path, crypto,
 * os, node:sqlite). No npm install needed. Run:  node server.js
 * (or start-server.bat / .sh; --lan to bind 0.0.0.0 for other PCs).
 *
 * What it does:
 *  - Serves the portable app (../Print-Calc-Pro.html) at / and /shared assets.
 *  - JSON REST API under /api for all collections (see SPEC.md data model).
 *  - SQLite database (WAL) in the platform app-data dir — see server/db.js.
 *    First run migrates the old server/data/db.json into SQLite
 *    (idempotently; the JSON is kept as a pre-migration backup copy).
 *  - Live sync via Server-Sent Events at /api/events (revision broadcast).
 *  - Accounts with scrypt password hashes; 12-hour HMAC sessions; roles
 *    owner / salesperson / production / accountant (enforced server-side
 *    on EVERY request, with field-level redaction INCLUDING nested
 *    objects — costs/margins never leak inside quote.lines[].cost or
 *    order.costBreakdown).
 *  - Built-in remote access (v2.0.3; binary moved to a separate
 *    add-on in v3.0.0): the remote-access binary
 *    (server/runtime/cloudflared.exe) exposes the app on a public
 *    https link for the owner's phone; one-tap on/off in the app,
 *    auto-start on boot when enabled. See server/remote.js.
 *  - No default password: a fresh database seeds NO accounts — the
 *    owner is created once via POST /api/first-run/owner (Phase 3),
 *    which also returns a one-time recovery code (only its SHA-256
 *    hash is stored). The code resets a forgotten password via
 *    POST /api/auth/recover; a vendor-signed reset code
 *    (POST /api/auth/vendor-reset, public-key verify only) is the
 *    last resort. Existing accounts keep the forced password-change
 *    flow when flagged must_change_password; accounts can be
 *    disabled; login rate limiting + failed-attempt audit.
 *  - App lock (Phase 3): when enabled, the server starts locked;
 *    remembered sessions are refused until the owner unlocks with
 *    his password (POST /api/auth/unlock -> in-memory unlock token).
 *  - Optimistic locking: every record has `version`; updates send
 *    baseVersion and get 409 CONFLICT with the current record when stale.
 *  - Idempotency: X-Idempotency-Key (or clientId/mutationId) is
 *    deduplicated; a repeat returns the stored result.
 *  - Append-only: stockMovements and auditLog can only be added (405).
 *  - Backups: scheduled timer inside the server (daily by default,
 *    configurable) + manual + restore with validation. NEVER a raw copy
 *    of the live WAL database — backups use VACUUM INTO + integrity_check.
 *    v3.0.0: a corrupt live database is auto-restored from the latest
 *    good backup at startup (server/db.js ensureHealthyDatabase), with
 *    a plain-Arabic notice for the owner.
 *  - v3.0.0: binds 127.0.0.1 by default (unreachable from other
 *    devices); LAN sharing rebinds to 0.0.0.0 only when the owner
 *    switches it on. The port is auto-picked (8080, then 8081-8090,
 *    then ephemeral) and written to port.txt for the tray launcher;
 *    the owner never sees a port number.
 *  - v3.0.0: readable log file (data/logs/server.log, rotated) and a
 *    POST /api/diagnostics endpoint (owner only) that builds ONE zip
 *    (logs + health + backup names only — never the database, secret,
 *    licence key, or customer data) for WhatsApp support.
 *  - Remote access (v2.0.3) stays, but the tunnel binary now comes
 *    from the separate optional remote-access add-on: the server code
 *    (server/remote.js, /api/remote*) is unchanged; /api/remote
 *    reports addonInstalled so the app can explain the add-on states.
 *  - License check using ONLY the vendor Ed25519 PUBLIC key embedded
 *    below (verify only — no key generation, no signing anywhere here).
 *  - PID file (print-calc-pro.pid) in the data dir; stop ONLY this
 *    server with `node stop.js` or `node server.js --stop`.
 *
 * All money is Egyptian pounds (EGP) only. Never piastres.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const {
  resolveDataDir, dbFilePath, pidFilePath, openDatabase, hashPassword,
  publicAccount, SCHEMA_VERSION, TRIAL_DAYS, nowIso, todayStr, clone,
  safeJsonParse, ensureHealthyDatabase, readDbRestoredNotice,
  clearDbRestoredNotice,
} = require('./db');

const SERVER_DIR = __dirname;
const PACKAGE_DIR = path.resolve(SERVER_DIR, '..');
const DATA_DIR = resolveDataDir();
const DB_PATH = dbFilePath(DATA_DIR);
const SECRET_PATH = path.join(DATA_DIR, 'secret.txt');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const APP_PATH = path.join(PACKAGE_DIR, 'Print-Calc-Pro.html');
const SHARED_DIR = path.join(PACKAGE_DIR, 'shared');
const BRANDING_DIR = path.join(PACKAGE_DIR, 'branding');
const DOCS_DIR = path.join(PACKAGE_DIR, 'docs');
const PRICING_PATH = path.join(SHARED_DIR, 'pricing.js');
const PRICING_RULES_PATH = path.join(SHARED_DIR, 'pricing-rules.js');
const INVENTORY_PATH = path.join(SERVER_DIR, 'inventory.js');
const VENDOR_PUBLIC_KEY_PATH = path.join(SHARED_DIR, 'vendor-ed25519-public.json');
const { RemoteManager } = require('./remote');
const { buildDiagnosticsZip, listBackupNames } = require('./diagnostics');
// Phase 3 (v3.0.0): data import/export — pure functions, no HTTP inside
// (server/import-export.js); the routes below mount them.
const {
  TEMPLATE_COLUMNS, parseExcelBuffer, parseCsvText, parseLegacyJson,
  parseLegacyPcp, buildExportXlsx, buildExportCsv,
} = require('./import-export');
// Phase 1 (v3.0.0): first-run starter packs + demo shop data.
const { listStarterPacks, applyStarterPack } = require('./starter-packs');
const demoData = require('./demo-data');
// Remote-access binary for built-in remote access (v2.0.3, add-on
// since v3.0.0). The env override exists only so tests can point at
// a fake binary; the remote-access ADD-ON installs the real
// server/runtime/cloudflared.exe (the main installer does not ship it).
const CLOUDFLARED_PATH = process.env.PRINT_CALC_PRO_CLOUDFLARED_BIN
  || path.join(SERVER_DIR, 'runtime', 'cloudflared.exe');
let remote = null; // RemoteManager, created in start() after the DB opens

// ------------------------------------------------- vendor verify key --------
// Vendor Ed25519 PUBLIC key (JWK "x"), copied exactly from
// shared/vendor-ed25519-public.json. Public key only — safe to embed.
// It is used ONLY to verify PF2 license keys. Nothing else.
const VENDOR_ED25519_PUBLIC_X = 'Mtu_MMPWWubuGMqVFgFsRnKRqEFJzr6_cpqzCuNTLJ0';

// ------------------------------------------------------- editions ----------
// Phase 4 (v3.0.0): edition flags. shared/editions.json is the single
// source of truth; the hardcoded fallback below means the server never
// fails to start if the file is missing or unreadable. Trial (no stored
// license) = pro features. A stored license's payload.edition drives
// enforcement ('basic' or 'pro'); an unknown edition is treated as
// 'basic' and logged. The edition currently sold stays Pro.
const EDITIONS_FALLBACK = {
  basic: { features: ['quotes', 'customers', 'documents'] },
  pro: { features: ['quotes', 'customers', 'documents', 'orders', 'production', 'stock', 'payments', 'reports', 'multi-user'] },
};
const EDITIONS_PATH = path.join(SHARED_DIR, 'editions.json');
function loadEditions() {
  try {
    const raw = fs.readFileSync(EDITIONS_PATH, 'utf8');
    const parsed = safeJsonParse(raw);
    if (parsed.ok && parsed.value && parsed.value.editions &&
      parsed.value.editions.basic && parsed.value.editions.pro) {
      return parsed.value.editions;
    }
    console.error('[server] WARNING: shared/editions.json is malformed; using the built-in edition fallback.');
  } catch {
    console.error('[server] WARNING: shared/editions.json is missing or unreadable; using the built-in edition fallback.');
  }
  return EDITIONS_FALLBACK;
}
const EDITIONS = loadEditions();
// Phase 7 (v3.0.0) — vendor config: the support WhatsApp number.
// Single source of truth: shared/vendor.config.json (same pattern as
// editions.json above). The number ships EMPTY — Mohamed decides it.
// It is exposed on GET /api/health as supportWhatsApp (a public support
// number is not a secret) and must never contain key material.
const VENDOR_CONFIG_FALLBACK = {
  version: 1, supportWhatsApp: '', supportName: 'دعم Print Calc Pro', vendorName: '',
};
const VENDOR_CONFIG_PATH = path.join(SHARED_DIR, 'vendor.config.json');
function loadVendorConfig() {
  try {
    const raw = fs.readFileSync(VENDOR_CONFIG_PATH, 'utf8');
    const parsed = safeJsonParse(raw);
    if (parsed.ok && parsed.value && typeof parsed.value === 'object') {
      return {
        version: 1,
        supportWhatsApp: String(parsed.value.supportWhatsApp || '').replace(/\D/g, ''),
        supportName: String(parsed.value.supportName || VENDOR_CONFIG_FALLBACK.supportName),
        vendorName: String(parsed.value.vendorName || ''),
      };
    }
    console.error('[server] WARNING: shared/vendor.config.json is malformed; using the empty vendor fallback.');
  } catch {
    console.error('[server] WARNING: shared/vendor.config.json is missing or unreadable; using the empty vendor fallback.');
  }
  return Object.assign({}, VENDOR_CONFIG_FALLBACK);
}
const VENDOR_CONFIG = loadVendorConfig();
// Collections that are Pro-only. Basic covers quoting, customers and
// printable documents; everything below needs a Pro (or trial) edition.
// Backup/restore is deliberately NOT here — data safety is not a Pro
// feature. 'reports' has no dedicated endpoint (the reports view is
// computed in the client from these collections), so gating the
// collections gates the reports data too.
const PRO_COLLECTIONS = new Set([
  'orders', 'stockItems', 'stockMovements', 'treasuryEntries',
  'salaryPayments', 'suppliers', 'purchaseOrders', 'employees',
]);
// Feature name per Pro collection, for the edition-gate audit trail.
const PRO_COLLECTION_FEATURE = {
  orders: 'orders', stockItems: 'stock', stockMovements: 'stock',
  treasuryEntries: 'payments', salaryPayments: 'payments',
  suppliers: 'stock', purchaseOrders: 'stock', employees: 'multi-user',
};
const EDITION_PRO_MESSAGE_AR = 'دي ميزة في إصدار Pro — اطلب ترقية من البائع';
const EDITION_PRO_MESSAGE_EN = 'This is a Pro edition feature — ask the vendor for an upgrade.';
const EDITION_MAX_USERS_MESSAGE_AR = 'وصلت للحد الأقصى لعدد الحسابات في رخصتك — اطلب ترقية من البائع لو عايز حسابات أكتر.';
const EDITION_MAX_USERS_MESSAGE_EN = 'You have reached the account limit of your license — ask the vendor for an upgrade to add more accounts.';

const VERSION = '3.2.0';
const DEFAULT_PORT = 8080;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const REMEMBERED_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days (remembered device only, owner only)
const GRACE_DAYS = 14; // grace after a paid key expires
const MAX_BACKUPS = 30;
const MAX_BODY_BYTES = 5 * 1024 * 1024;

const COLLECTIONS = [
  'products', 'papers', 'machines', 'finishing', 'customers', 'quotes',
  'orders', 'stockItems', 'stockMovements', 'treasuryEntries', 'employees',
  'salaryPayments', 'suppliers', 'purchaseOrders', 'settings', 'auditLog',
];
const APPEND_ONLY = ['stockMovements', 'auditLog'];
const ROLES = ['owner', 'salesperson', 'production', 'accountant'];
const KANBAN_STAGES = [
  'new', 'prepress', 'waiting-materials', 'printing', 'finishing',
  'binding', 'qc', 'ready', 'delivered', 'cancelled',
];

// Read / write rights per role (SPEC.md roles). Owner: everything.
// salesperson: customers, quotes, orders (customer-visible fields only) —
//   NO supplier costs, margins, treasury, payroll, settings, license.
// production: assigned orders, stages, job sheets, stock quantities only —
//   NO prices, customer finances, profits, payroll. NOTE (Phase 3):
//   production's "orders" write in the table below covers ONLY the
//   dedicated /stage and /complete actions — the generic collection
//   POST/PUT/DELETE on orders is denied for production in the router
//   (a generic PUT could rewrite prices/totals they must never see).
// accountant: treasury, payments, reports, balances — NO admin, license,
//   user management.
const PERMS = {
  owner: { read: '*', write: '*' },
  salesperson: {
    read: ['products', 'papers', 'machines', 'finishing', 'customers', 'quotes', 'orders'],
    write: ['customers', 'quotes', 'orders'],
  },
  production: {
    read: ['orders', 'stockItems', 'stockMovements', 'papers', 'machines', 'finishing'],
    write: ['orders', 'stockMovements'],
  },
  accountant: {
    read: ['treasuryEntries', 'customers', 'quotes', 'orders', 'suppliers',
      'employees', 'salaryPayments', 'stockItems', 'stockMovements',
      'products', 'papers', 'purchaseOrders'],
    write: ['treasuryEntries', 'customers', 'suppliers', 'salaryPayments', 'purchaseOrders'],
  },
};

// Fields that are never shown to non-owner roles (costs, margins, prices
// of stock, pay). Selling prices / quote totals stay visible: a salesperson
// must see the price they sell at, just never what it costs.
// Applied RECURSIVELY (nested objects and arrays included).
const SENSITIVE_KEYS = new Set([
  'cost', 'costs', 'costPrice', 'unitCost', 'purchasePrice', 'supplierPrice',
  'supplierCost', 'supplierMarkupPct',
  'margin', 'targetMargin', 'profit', 'costBreakdown', 'salary', 'wage',
  'hourlyRate', 'prices', // dated material price history (paper / stock-item prices)
  // Machine cost fields (Phase 5 fix-first): the offset/digital engine
  // prices from the machine records (costPerImpression / plateCost /
  // clickCostPerSheet / setupCost), so those fields must never reach a
  // non-owner — otherwise the salesperson could read the very costs the
  // server-side pricing exists to hide. The owner still sees them all.
  'costPerImpression', 'plateCost', 'clickCostPerSheet', 'setupCost',
  // 'prices' is the one exception below: owner and accountant may see it
  // (the frontend's canSeeCost policy); salesperson and production must
  // not. Every other key here stays hidden from all non-owners.
]);
// Production sees NO prices at all — these are stripped in addition
// to SENSITIVE_KEYS for the production role only.
const PRODUCTION_PRICE_KEYS = new Set([
  'price', 'unitPrice', 'sellingPrice', 'total', 'totals', 'grandTotal',
  'subtotal', 'amount', 'discount', 'discountAmount', 'tax', 'taxAmount',
  'balance', 'paid', 'remaining', 'deposit',
]);

// ------------------------------------------------------------ tiny utils ----
function b64urlEncode(buf) {
  return Buffer.from(buf).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function b64urlDecode(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9_-]+$/.test(str)) return null;
  const pad = str.length % 4;
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + (pad ? '='.repeat(4 - pad) : '');
  try { return Buffer.from(b64, 'base64'); } catch { return null; }
}
function newId() { return crypto.randomUUID(); }
function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}
function daysBetween(fromDateStr, toDate) {
  const from = new Date(fromDateStr + 'T00:00:00Z');
  const to = new Date(todayStr(toDate) + 'T00:00:00Z');
  return Math.floor((to - from) / 86400000);
}

// ------------------------------------------------------------- CLI args -----
const argv = process.argv.slice(2);
let PORT = DEFAULT_PORT;
let PORT_SOURCE = 'default'; // '--port' | 'PORT env' | 'default'
let CHECK_MODE = false;
let STOP_MODE = false;
let LAN_MODE = false;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--port' && argv[i + 1]) { PORT = parseInt(argv[i + 1], 10) || DEFAULT_PORT; PORT_SOURCE = '--port'; i++; }
  else if (argv[i].startsWith('--port=')) { PORT = parseInt(argv[i].slice(7), 10) || DEFAULT_PORT; PORT_SOURCE = '--port'; }
  else if (argv[i] === '--check') { CHECK_MODE = true; }
  else if (argv[i] === '--stop') { STOP_MODE = true; }
  else if (argv[i] === '--lan') { LAN_MODE = true; }
  else if (argv[i] === '--help' || argv[i] === '-h') {
    console.log('Print Calc Pro Server v' + VERSION);
    console.log('Usage: node server.js [--port N] [--lan] [--check] [--stop]');
    console.log('  --port N   Preferred port (default 8080). If it is busy the');
    console.log('             server auto-picks the next free port (8081-8090,');
    console.log('             then an ephemeral port) and writes it to port.txt.');
    console.log('  --lan      Start with LAN sharing ON (bind 0.0.0.0 so other');
    console.log('             PCs on the network can connect). Default: bind');
    console.log('             127.0.0.1 (this PC only); sharing is switched on');
    console.log('             from the app screen "Other devices".');
    console.log('  --check    Validate the database and exit (no server start)');
    console.log('  --stop     Stop the running server via its PID file and exit');
    console.log('  PORT       Environment variable for the preferred port (1-65535).');
    console.log('             Precedence: --port wins over PORT, which wins');
    console.log('             over the default 8080. An invalid PORT value');
    console.log('             is ignored with a warning.');
    process.exit(0);
  }
}
// PORT env var: honored when no --port flag was given. Precedence:
// --port flag > PORT env > default 8080. Invalid values are ignored
// (warning on stderr) instead of crashing the server.
if (PORT_SOURCE !== '--port' && process.env.PORT !== undefined && process.env.PORT !== '') {
  const envPort = parseInt(process.env.PORT, 10);
  if (Number.isInteger(envPort) && envPort >= 1 && envPort <= 65535) {
    PORT = envPort;
    PORT_SOURCE = 'PORT env';
  } else {
    console.error('[server] WARNING: ignoring invalid PORT=' + JSON.stringify(process.env.PORT) +
      ' (must be a number from 1 to 65535); using default port ' + DEFAULT_PORT + '.');
  }
}

// ------------------------------------------------------- server secret ------
function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); }

function loadOrCreateSecret() {
  ensureDir(DATA_DIR);
  if (fs.existsSync(SECRET_PATH)) {
    const s = fs.readFileSync(SECRET_PATH, 'utf8').trim();
    if (s.length >= 32) return s;
  }
  const secret = crypto.randomBytes(64).toString('hex');
  const tmp = SECRET_PATH + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, secret + '\n', { mode: 0o600 });
  fs.renameSync(tmp, SECRET_PATH);
  try { fs.chmodSync(SECRET_PATH, 0o600); } catch { /* Windows: ignore */ }
  return secret;
}

// --check / --stop must be read-only: never create files.
let SERVER_SECRET;
if (CHECK_MODE || STOP_MODE) {
  SERVER_SECRET = fs.existsSync(SECRET_PATH)
    ? fs.readFileSync(SECRET_PATH, 'utf8').trim()
    : crypto.randomBytes(64).toString('hex');
} else {
  SERVER_SECRET = loadOrCreateSecret();
}

// ------------------------------------------------------------ database ------
// ---- readable log file (v3.0.0) ------------------------------------------
// The server writes to stdout/stderr AND to data/logs/server.log (the
// launcher captures stdout too, but the file is what support reads).
// Rotation: at 5 MB the file rolls to server.log.1 / .2 (3 generations).
// Logging must never crash the server: every failure is swallowed.
const LOG_DIR = path.join(DATA_DIR, 'logs');
const SERVER_LOG_PATH = path.join(LOG_DIR, 'server.log');
const MAX_LOG_BYTES = 5 * 1024 * 1024;
let _logStream = null;
function _rotateLogs() {
  try {
    if (_logStream) { try { _logStream.end(); } catch { /* ignore */ } _logStream = null; }
    const p1 = SERVER_LOG_PATH + '.1';
    const p2 = SERVER_LOG_PATH + '.2';
    try { fs.unlinkSync(p2); } catch { /* ignore */ }
    try { fs.renameSync(p1, p2); } catch { /* ignore */ }
    try { fs.renameSync(SERVER_LOG_PATH, p1); } catch { /* ignore */ }
    _logStream = fs.createWriteStream(SERVER_LOG_PATH, { flags: 'a', encoding: 'utf8' });
  } catch { /* ignore */ }
}
function setupFileLogging() {
  try {
    ensureDir(LOG_DIR);
    _logStream = fs.createWriteStream(SERVER_LOG_PATH, { flags: 'a', encoding: 'utf8' });
    const origLog = console.log.bind(console);
    const origErr = console.error.bind(console);
    const origWarn = console.warn.bind(console);
    const toLine = (args) => args.map(a => {
      if (typeof a === 'string') return a;
      try { return JSON.stringify(a); } catch { return String(a); }
    }).join(' ');
    const writeLine = (line) => {
      try {
        const size = fs.statSync(SERVER_LOG_PATH).size;
        if (size >= MAX_LOG_BYTES) _rotateLogs();
      } catch { /* ignore */ }
      try { if (_logStream) _logStream.write(new Date().toISOString() + ' ' + line + '\n'); } catch { /* ignore */ }
    };
    console.log = (...args) => { origLog(...args); writeLine(toLine(args)); };
    console.error = (...args) => { origErr(...args); writeLine(toLine(args)); };
    console.warn = (...args) => { origWarn(...args); writeLine(toLine(args)); };
  } catch { /* file logging is best-effort only */ }
}

// Phase 5 (v3.0.0) — commercial-rules settings defaults. A stored
// settings document from an older version lacks these keys; getSettings()
// fills them in (in memory — nothing is written until the owner saves).
const COMMERCIAL_SETTINGS_DEFAULTS = {
  minMarginPct: 0, roundingStep: 1, minJobPrice: 0, rushSurchargePct: 0,
};
let db = null; // set by openDatabase() in start(); reassigned on restore.
function getSettings() {
  const s = db ? db.getRecord('settings', 'settings') : null;
  if (!s) {
    return Object.assign({
      id: 'settings', version: 1, shopName: '', phone: '', address: '',
      currency: 'EGP', legacyPublicKeyJwk: null,
      setupDone: false, setupSkipped: false, setupStep: 0,
      backupIntervalHours: 24, externalBackupPath: '',
      createdAt: nowIso(), updatedAt: nowIso(),
    }, COMMERCIAL_SETTINGS_DEFAULTS);
  }
  for (const k of Object.keys(COMMERCIAL_SETTINGS_DEFAULTS)) {
    if (s[k] === undefined) s[k] = COMMERCIAL_SETTINGS_DEFAULTS[k];
  }
  return s;
}
function saveSettings(next) {
  next.updatedAt = nowIso();
  next.version = (next.version || 1) + 1;
  db.updateRecord('settings', next);
  return next;
}

// ------------------------------------------------------ license verify ------
// VERIFY ONLY. This file contains no key-creation code and no vendor key
// material other than the public "x" above. PF2 = Ed25519. PC1 (legacy) =
// ECDSA P-256 + SHA-256, enabled only when the vendor pastes the legacy
// P-256 PUBLIC JWK into Settings (legacyPublicKeyJwk).
function loadVendorPublicKeyX() {
  // Test-only override (never set in production): lets the test suite
  // verify a vendor reset code signed with an EPHEMERAL keypair
  // instead of the real vendor key. The real private key is never
  // used, extracted or logged anywhere in this server.
  if (process.env.PRINT_CALC_PRO_VENDOR_PUBLIC_X) {
    return process.env.PRINT_CALC_PRO_VENDOR_PUBLIC_X.trim();
  }
  try {
    const raw = fs.readFileSync(VENDOR_PUBLIC_KEY_PATH, 'utf8');
    const parsed = safeJsonParse(raw);
    if (parsed.ok && parsed.value && parsed.value.x) return parsed.value.x;
  } catch { /* fall back to the embedded constant */ }
  return VENDOR_ED25519_PUBLIC_X;
}

// ------------------------------------------------- recovery / reset codes --
// Recovery code: 12 random digits, shown grouped XXXX-XXXX-XXXX (the
// same format the Phase 1 client generated, so the stored SHA-256 hash
// mechanism matches). Only the hash is ever stored (meta
// `recovery_code_hash`); the code itself is returned ONCE, in the
// first-run creation response, and never again in any response.
function generateRecoveryCode() {
  const digits = [];
  for (let i = 0; i < 12; i++) digits.push(String(crypto.randomInt(0, 10)));
  return digits.slice(0, 4).join('') + '-' + digits.slice(4, 8).join('') + '-' + digits.slice(8, 12).join('');
}
function recoveryCodeHash(code) {
  return crypto.createHash('sha256').update(String(code || '').trim(), 'utf8').digest('hex');
}
function recoveryCodeIsSet() { return !!db.getMeta('recovery_code_hash'); }
function recoveryCodeMatches(code) {
  const stored = db.getMeta('recovery_code_hash');
  if (!stored || typeof code !== 'string') return false;
  const calc = Buffer.from(recoveryCodeHash(code), 'hex');
  const want = Buffer.from(stored, 'hex');
  return calc.length === want.length && crypto.timingSafeEqual(calc, want);
}

// ------------------------------------------------- vendor reset codes ------
// Vendor reset code format (spec: vendor-docs/VENDOR-RESET-CODE.md):
//   PR1.<base64url JSON payload>.<base64url 64-byte Ed25519 signature>
// payload: { deviceCode, exp (unix seconds), purpose: "reset" }.
// Signed by the vendor tool (Phase 4) with the vendor PRIVATE key;
// this server verifies with the PUBLIC key only — it never holds,
// copies, extracts or logs any private key. verifyVendorResetCode is
// a pure function of (resetCode, deviceCode, publicKeyX) so tests can
// run it against an ephemeral keypair; the HTTP handler passes the
// real vendor public key.
function verifyVendorResetCode(resetCode, deviceCode, publicKeyX) {
  // Returns { ok, error? } — error is one of: bad-format, bad-base64url,
  // bad-payload-json, bad-signature, wrong-device, expired, wrong-purpose.
  if (typeof resetCode !== 'string' || !resetCode) return { ok: false, error: 'bad-format' };
  const parts = resetCode.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'PR1') return { ok: false, error: 'bad-format' };
  const payloadBuf = b64urlDecode(parts[1]);
  const sigBuf = b64urlDecode(parts[2]);
  if (!payloadBuf || !sigBuf || sigBuf.length !== 64) return { ok: false, error: 'bad-base64url' };
  const parsed = safeJsonParse(payloadBuf.toString('utf8'));
  if (!parsed.ok || typeof parsed.value !== 'object' || !parsed.value) {
    return { ok: false, error: 'bad-payload-json' };
  }
  const payload = parsed.value;
  if (payload.purpose !== 'reset') return { ok: false, error: 'wrong-purpose' };
  if (payload.deviceCode !== deviceCode) return { ok: false, error: 'wrong-device' };
  const exp = Number(payload.exp);
  if (!Number.isFinite(exp) || Math.floor(Date.now() / 1000) > exp) {
    return { ok: false, error: 'expired' };
  }
  let verified = false;
  try {
    const pub = crypto.createPublicKey({
      key: { kty: 'OKP', crv: 'Ed25519', x: publicKeyX || loadVendorPublicKeyX() },
      format: 'jwk',
    });
    verified = crypto.verify(null, Buffer.from('PR1.' + parts[1], 'ascii'), pub, sigBuf);
  } catch (e) {
    return { ok: false, error: 'bad-signature' };
  }
  if (!verified) return { ok: false, error: 'bad-signature' };
  return { ok: true, payload };
}

function verifyLicenseKey(key, deviceId) {
  // Returns: { ok, status, payload, error, daysLeft, graceDaysLeft }
  // status: 'active' | 'expired-grace' | 'expired' | 'format-error' |
  //         'signature-error' | 'device-error' | 'legacy-key-missing'
  if (typeof key !== 'string' || !key) {
    return { ok: false, status: 'format-error', error: 'empty-key' };
  }
  const parts = key.trim().split('.');
  if (parts.length !== 3 || (parts[0] !== 'PF2' && parts[0] !== 'PC1')) {
    return { ok: false, status: 'format-error', error: 'bad-format' };
  }
  const prefix = parts[0];
  const payloadBuf = b64urlDecode(parts[1]);
  const sigBuf = b64urlDecode(parts[2]);
  if (!payloadBuf || !sigBuf) {
    return { ok: false, status: 'format-error', error: 'bad-base64url' };
  }
  const payloadParsed = safeJsonParse(payloadBuf.toString('utf8'));
  if (!payloadParsed.ok || typeof payloadParsed.value !== 'object' || !payloadParsed.value) {
    return { ok: false, status: 'format-error', error: 'bad-payload-json' };
  }
  const payload = payloadParsed.value;
  if ((prefix === 'PF2' && payload.v !== 2) || (prefix === 'PC1' && payload.v !== 1)) {
    return { ok: false, status: 'format-error', error: 'version-mismatch' };
  }
  const signingInput = Buffer.from(prefix + '.' + parts[1], 'ascii');
  let verified = false;
  try {
    if (prefix === 'PF2') {
      const pub = crypto.createPublicKey({
        key: { kty: 'OKP', crv: 'Ed25519', x: loadVendorPublicKeyX() },
        format: 'jwk',
      });
      verified = crypto.verify(null, signingInput, pub, sigBuf);
    } else {
      const settings = getSettings();
      const legacy = settings && settings.legacyPublicKeyJwk;
      if (!legacy || !legacy.x || !legacy.y) {
        return { ok: false, status: 'legacy-key-missing', payload, error: 'legacy-public-key-not-configured' };
      }
      const pub = crypto.createPublicKey({
        key: { kty: 'EC', crv: 'P-256', x: legacy.x, y: legacy.y },
        format: 'jwk',
      });
      verified = crypto.verify('sha256', signingInput, pub, sigBuf);
    }
  } catch (e) {
    return { ok: false, status: 'signature-error', payload, error: 'verify-failed: ' + e.message };
  }
  if (!verified) return { ok: false, status: 'signature-error', payload, error: 'bad-signature' };

  // Device binding
  if (payload.bind && payload.bind !== '' && payload.bind !== deviceId) {
    return { ok: false, status: 'device-error', payload, error: 'device-mismatch' };
  }
  // Expiry (exp:"" = lifetime)
  if (!payload.exp || payload.exp === '') {
    return { ok: true, status: 'active', payload, daysLeft: null };
  }
  const expDate = new Date(payload.exp + 'T00:00:00Z');
  const today = new Date(todayStr() + 'T00:00:00Z');
  if (today <= expDate) {
    const daysLeft = Math.floor((expDate - today) / 86400000);
    return { ok: true, status: 'active', payload, daysLeft };
  }
  const daysPast = Math.floor((today - expDate) / 86400000);
  if (daysPast <= GRACE_DAYS) {
    return { ok: true, status: 'expired-grace', payload, daysLeft: 0, graceDaysLeft: GRACE_DAYS - daysPast };
  }
  return { ok: false, status: 'expired', payload, daysLeft: 0, graceDaysLeft: 0 };
}

function trialDaysLeft() {
  const trial = db ? db.getMetaJson('trial', null) : null;
  const t = trial || { startDate: todayStr(), days: TRIAL_DAYS };
  const used = daysBetween(t.startDate, new Date());
  return Math.max(0, (t.days || TRIAL_DAYS) - used);
}

// v3.1: licensing was removed from the product. The app is always fully
// unlocked: Pro features, unlimited users, never read-only. The shape of the
// object is kept so older frontend code keeps working.
function licenseStatus() {
  const deviceId = db ? db.getMeta('device_id') : null;
  return {
    status: 'active', deviceId, edition: 'pro', maxUsers: 0,
    licenseId: null, name: null, exp: '', activatedAt: null,
    daysLeft: null, graceDaysLeft: null, trialDaysLeft: null,
    error: null, unlimited: true, readOnly: false,
  };
}

// Server-side read-only enforcement (previously frontend-only):
// writes are refused when the stored license is expired beyond the
// 14-day grace, or when the trial has ended. Writes stay allowed while
// the license is active or inside the grace period, and while the
// trial still has days left. A stored key that no longer verifies
// (bad signature, wrong device, legacy key removed) leaves the trial
// as the only remaining entitlement.
function licenseReadOnlyFromStatus(st) {
  return false; // v3.1: licensing removed
  if (st.status === 'expired') return true;
  if (st.status === 'active' || st.status === 'expired-grace') return false;
  // 'trial' or an unverifiable stored key: allowed only while the
  // trial still has days left.
  return !(st.trialDaysLeft != null && st.trialDaysLeft > 0);
}

function licenseWriteBlocked() {
  const st = licenseStatus();
  if (!licenseReadOnlyFromStatus(st)) return { blocked: false };
  return {
    blocked: true,
    reason: st.status === 'trial' ? 'trial-ended' : 'license-expired',
  };
}

function licenseReadOnlyError(res, reason) {
  if (reason === 'trial-ended') {
    sendError(res, 403, 'LICENSE_EXPIRED_READ_ONLY',
      'انتهت الفترة التجريبية. التطبيق في وضع القراءة فقط — فعّل ترخيصًا للمتابعة.',
      'The trial has ended. The app is read-only — activate a license to keep writing.');
  } else {
    sendError(res, 403, 'LICENSE_EXPIRED_READ_ONLY',
      'انتهت صلاحية الترخيص. التطبيق في وضع القراءة فقط — فعّل ترخيصًا جديدًا للمتابعة.',
      'The license has expired. The app is read-only — activate a new license to keep writing.');
  }
}

// ------------------------------------------------- edition enforcement ------
// Phase 4 (v3.0.0): the effective edition is an ADDITIONAL gate on top
// of the role checks — never a replacement. Trial = pro features.
// A stored license with no edition field is an old Pro key (default
// 'pro'); an unknown edition value is treated as 'basic' and logged.
function effectiveEdition() {
  return 'pro'; // v3.1: licensing removed — everything is unlocked
}
// Account cap from the stored license payload: maxUsers > 0 caps it;
// maxUsers 0/absent = unlimited for Pro/trial, but Basic caps at 1
// (owner only) unless the payload says otherwise.
function editionMaxUsers() {
  return 0; // v3.1: licensing removed — unlimited users
  const lic = db ? db.getMetaJson('license', null) : null;
  const payload = (lic && lic.payload) || null;
  const maxUsers = payload && Number.isInteger(payload.maxUsers) ? payload.maxUsers : 0;
  if (effectiveEdition() === 'basic') return maxUsers > 0 ? maxUsers : 1;
  return maxUsers > 0 ? maxUsers : 0; // 0 = unlimited
}
function editionDeny(res, user, feature) {
  audit(user ? user.username : 'anonymous', 'edition-denied', '', '', feature || '');
  sendError(res, 403, 'EDITION_PRO_REQUIRED', EDITION_PRO_MESSAGE_AR, EDITION_PRO_MESSAGE_EN);
}

// Plain-Arabic activation failures, keyed by verifyLicenseKey status.
// The machine-readable `status` stays in the response for tests; only
// the human message changes. (expired-grace is ok=true, so it never
// reaches this map — the grace warning is shown instead.)
const LICENSE_ERROR_AR = {
  'format-error': 'المفتاح مش مكتوب صح — اتأكد إنك نسخته كامل من أوله لآخره وحاول تاني.',
  'signature-error': 'المفتاح ده مش صحيح — اتأكد منه، ولو لسه بيترفض اطلب مفتاح جديد من البائع.',
  'device-error': 'المفتاح ده مربوط بجهاز تاني — ابعت كود الجهاز ده للبائع على واتساب وهيبعت لك مفتاح لجهازك.',
  'expired': 'المفتاح ده انتهت صلاحيته — اطلب مفتاح جديد من البائع (بياناتك محفوظة ومش هتتقفل).',
  'legacy-key-missing': 'المفتاح القديم محتاج إعداد من البائع — ابعت للبائع.',
};
const LICENSE_ERROR_EN = {
  'format-error': 'The key is not written correctly — make sure you copied it in full, then try again.',
  'signature-error': 'This key is not valid — check it, and if it is still rejected ask the vendor for a new key.',
  'device-error': 'This key is bound to another device — send this device code to the vendor on WhatsApp and they will send you a key for your device.',
  'expired': 'This key has expired — ask the vendor for a new key (your data is saved and will not be locked).',
  'legacy-key-missing': 'The old key needs setup by the vendor — contact the vendor.',
};

// ------------------------------------------- optional pricing / inventory ---
// Loaded lazily per request so the server also runs when the PRICING agent's
// files have not landed yet (endpoints then answer NOT_PRICED /
// INVENTORY_UNAVAILABLE instead of crashing). Node caches successful
// requires; a failed require is retried on the next request.
function loadPricing() {
  if (!fs.existsSync(PRICING_PATH)) return null;
  try {
    const mod = require(PRICING_PATH);
    return mod && typeof mod.calculateQuote === 'function' ? mod : null;
  } catch { return null; }
}
// Phase 5 (v3.0.0) — commercial rules (shared/pricing-rules.js): buy-out
// lines, margin guardrail, rounding, minimum job price, rush surcharge,
// delivery fee, VAT toggle. Same lazy pattern as loadPricing: the server
// runs without it, but then no commercial rule is applied (quotes save
// exactly as before) instead of crashing.
function loadPricingRules() {
  if (!fs.existsSync(PRICING_RULES_PATH)) return null;
  try {
    const mod = require(PRICING_RULES_PATH);
    return mod && typeof mod.applyCommercialRules === 'function' ? mod : null;
  } catch { return null; }
}
// Phase 6 (v3.0.0) — quote-to-cash lifecycle (shared/quote-lifecycle.js):
// simple statuses, payments, who-owes, WhatsApp text, week calendar,
// expiring quotes, the five owner reports, printable documents. Same lazy
// pattern: the server runs without it, but the Phase 6 endpoints then
// answer 503 instead of crashing.
const LIFECYCLE_PATH = path.join(SHARED_DIR, 'quote-lifecycle.js');
function loadLifecycle() {
  if (!fs.existsSync(LIFECYCLE_PATH)) return null;
  try {
    const mod = require(LIFECYCLE_PATH);
    return mod && typeof mod.computeReports === 'function' ? mod : null;
  } catch { return null; }
}
function loadInventory() {
  if (!fs.existsSync(INVENTORY_PATH)) return null;
  try { return require(INVENTORY_PATH); }
  catch { return null; }
}
// ---- /api/quote-price tables (Phase 1 fix, DEFECT-3) ----
// Engine-priced quick-quote products only (mirror of the client's
// QUOTE_PRODUCTS, digital method; manual products are priced locally
// from their ready price and never reach this endpoint).
const QUOTE_PRICE_PRODUCTS = {
  'p-card': { method: 'digital', sizeW: 90, sizeH: 50, qtys: [100, 500, 1000] },
  'p-flyer': { method: 'digital', sizeW: 148, sizeH: 210, qtys: [100, 500, 1000] },
  'p-brochure': { method: 'digital', sizeW: 148, sizeH: 210, qtys: [100, 500, 1000] },
  'p-poster': { method: 'digital', sizeW: 297, sizeH: 420, qtys: [10, 50, 100] },
  'p-sticker': { method: 'digital', sizeW: 50, sizeH: 50, qtys: [100, 500, 1000] },
};
// Finishing-key matchers — same name rules as the client's QUOTE_FINISHING.
const QUOTE_PRICE_FINISHING = {
  lam: n => n.indexOf('سلوفان') === 0,
  uv: n => n.indexOf('UV') !== -1 || n.indexOf('سبوت') !== -1,
  cut: n => n === 'قص',
  fold: n => n === 'طي',
  bind: n => n.indexOf('تجليد') === 0,
};
// Plain-Arabic warnings — same strings as the client's QUOTE_WARN_AR.
const QUOTE_PRICE_WARN_AR = {
  MISSING_PAPER_PRICE: 'الورق بلا سعر سارٍ — أدخل السعر أولًا',
  MISSING_PAPER: 'اختار الورق الأول',
  MISSING_MACHINE: 'الماكينة بلا سعر طباعة — أدخله من هنا أو من المخزن',
  MISSING_FINISHING_PRICE: 'في تشطيب بلا سعر — أدخل سعره من شاشة التشطيبات',
  MISSING_PLATE_PRICE: 'الزنكات بلا سعر — أدخل سعر الزنك للماكينة',
  LAYOUT_ZERO_UP: 'المقاس ده مش داخل على ورقة الطباعة — صغّر المقاس أو كبّر الورقة',
  UNSUPPORTED_METHOD: 'طريقة الطباعة دي مش مدعومة في العرض السريع — استخدم المعالج',
  INVALID_SPEC: 'البيانات ناقصة — راجع الكمية والمقاس والورق',
};
// Latest effective paper price on or before `today` (same rule as the
// client's paperPrice): future prices do not count yet.
function quotePriceEffectivePrice(paper, today) {
  const list = (paper.prices || []).filter(p => p && p.effectiveDate && p.effectiveDate <= today && p.pricePerUnit !== '' && p.pricePerUnit != null);
  if (!list.length) return null;
  list.sort((a, b) => (a.effectiveDate < b.effectiveDate ? 1 : -1));
  const n = Number(list[0].pricePerUnit);
  return Number.isFinite(n) ? n : null;
}
// Options every inventory call must receive (vendor-docs/INVENTORY-INTEGRATION.md):
// negative stock is blocked unless the setting is explicitly on AND the
// caller is the owner.
function inventoryOpts(user) {
  const settings = getSettings();
  return {
    allowNegativeStock: settings.allowNegativeStock === true,
    isOwner: user.role === 'owner',
  };
}

// Dated material prices, same shape as paper price history:
// [{ effectiveDate: 'YYYY-MM-DD', pricePerUnit: '12' }] (pounds only).
// normalizePrices returns { ok:true, prices } — prices is null when the
// field was not supplied at all — or { ok:false, error }.
function parsePricesColumn(value) {
  if (!value) return [];
  const p = safeJsonParse(value);
  return p.ok && Array.isArray(p.value) ? p.value : [];
}
function normalizePrices(value) {
  if (value === undefined) return { ok: true, prices: null };
  if (!Array.isArray(value)) return { ok: false, error: 'prices must be an array of { effectiveDate, pricePerUnit }' };
  const out = [];
  for (const p of value) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) {
      return { ok: false, error: 'each price must be an object { effectiveDate, pricePerUnit }' };
    }
    const effectiveDate = typeof p.effectiveDate === 'string' ? p.effectiveDate.trim() : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
      return { ok: false, error: 'each price needs an effectiveDate (YYYY-MM-DD)' };
    }
    if (p.pricePerUnit === undefined || p.pricePerUnit === null || p.pricePerUnit === '') {
      return { ok: false, error: 'each price needs a pricePerUnit' };
    }
    const n = Number(p.pricePerUnit);
    if (!Number.isFinite(n) || n < 0) {
      return { ok: false, error: 'pricePerUnit must be a non-negative number (pounds)' };
    }
    out.push({ effectiveDate, pricePerUnit: String(p.pricePerUnit) });
  }
  return { ok: true, prices: out };
}

// ---- catalogue paper -> ledger stock ------------------------------------
// A quote's frozen snapshot prices paper by its CATALOGUE id (papers
// collection), but the ledger only knows stock_items rows. On convert the
// server auto-provisions one ledger item per paper (first use only): the
// item shares the paper's id, is linked explicitly via paper_id, carries
// the paper's name, and is always stocked in SHEETS — snapshot quantities
// in reams or kg are converted with the paper's own data (sheetsPerReam,
// sheetWeightKg or gsm + sheet size), falling back to the snapshot spec's
// paper fields. The conversion mirrors shared/pricing.js sheetWeightKg.
function paperSheetWeightKg(paper, specPaper) {
  const direct = paper.sheetWeightKg;
  if (direct !== undefined && direct !== null && direct !== '' && Number.isFinite(Number(direct)) && Number(direct) > 0) {
    return Number(direct);
  }
  const gsm = Number(paper.gsm != null && paper.gsm !== '' ? paper.gsm : (specPaper && specPaper.gsm));
  const sizeCm = String(paper.sizeCm || (specPaper && specPaper.sizeCm) || '').toLowerCase();
  const parts = sizeCm.split('x');
  const w = Number(parts[0]) / 100, h = Number(parts[1]) / 100; // cm -> m
  if (!Number.isFinite(gsm) || gsm <= 0 || !(w > 0) || !(h > 0)) return null;
  return (gsm * w * h) / 1000; // kg per sheet
}
// Convert one snapshot material line for a paper into SHEETS.
// Returns the sheet count, or null when the unit cannot be converted
// (ream without sheetsPerReam, kg without a derivable sheet weight).
function paperSheetsForMaterial(material, paper, snapshot) {
  const qty = Number(material.qty);
  if (!(qty > 0)) return null;
  const specPaper = (snapshot && snapshot.spec && snapshot.spec.paper) || null;
  const unit = String(material.unit || 'sheet').toLowerCase();
  if (unit === 'sheet') return qty;
  if (unit === 'ream') {
    const perReam = Number(
      paper.sheetsPerReam != null && paper.sheetsPerReam !== ''
        ? paper.sheetsPerReam
        : (specPaper && specPaper.sheetsPerReam));
    if (!(perReam > 0)) return null;
    return qty * perReam;
  }
  if (unit === 'kg') {
    const wkg = paperSheetWeightKg(paper, specPaper);
    if (!wkg) return null;
    return qty / wkg;
  }
  return null;
}
function ensurePaperStockItem(paper) {
  const existing = db.get('SELECT id FROM stock_items WHERE id=?', paper.id);
  if (existing) return paper.id;
  db.run('INSERT INTO stock_items (id, name, unit, on_hand, reserved, min_stock, updated_at, version, paper_id, prices) VALUES (?, ?, ?, 0, 0, 0, ?, 1, ?, ?)',
    paper.id, paper.name || paper.id, 'sheet', nowIso(), paper.id, '[]');
  // Seed the ledger row from the paper's stocked quantity — the shop
  // already received this paper through the Stock UI (papers.onHand).
  // Same pattern as the stockItems POST path: the row is inserted at 0
  // and the quantity arrives through a ledger movement, never a direct
  // on_hand write, so the ledger stays traceable. Without this the row
  // was provisioned empty and every paper convert failed 409.
  const seeded = Number(paper.onHand);
  if (Number.isFinite(seeded) && seeded > 0) {
    const inventory = loadInventory();
    if (inventory) {
      inventory.adjust(db.raw, {
        itemId: paper.id, qty: seeded,
        reason: 'initial stock (seeded from paper onHand)',
        userId: null,
      });
    }
  }
  return paper.id;
}
// ---- paper stock <-> ledger sync ---------------------------------------
// DECISION (paper-stock fix, 2026-12-01): `papers.onHand` is NOT a second
// stock store. The ledger (`stock_items`, one row per paper, linked by
// paper_id and sharing the paper's id) is the single source of truth for
// quantities once a paper has been provisioned; the paper record's
// onHand/reserved are only the SEED the shop entered before the first
// convert (the Stock UI writes them through the generic papers PUT, and
// the seeded catalogue starts at 0). Keeping the paper record as a
// second writable quantity would silently diverge the moment an order
// consumes stock (consumption touches the ledger only), so instead:
//   * reads of papers overlay onHand/reserved from the linked ledger row
//     when one exists (paperWithLedgerQuantities / paperStockMap);
//   * a papers PUT that changes onHand applies the delta AGAINST THE
//     LEDGER's current on_hand (syncPaperStockDelta), not against the
//     stored paper value — the stored value goes stale by exactly the
//     consumed amount, so a delta against it would mis-apply after any
//     consumption. Because the read path shows the ledger value, both
//     the Stock UI's relative flows (purchase/issue/adjust, computed
//     from the displayed value) and an absolute set stay correct.
//   * a paper that has never been provisioned has no ledger row: its PUT
//     just stores the seed, and its next convert seeds from it (above).
function paperStockMap() {
  const map = new Map();
  for (const r of db.all('SELECT paper_id, on_hand, reserved FROM stock_items WHERE paper_id IS NOT NULL')) {
    map.set(r.paper_id, { onHand: r.on_hand, reserved: r.reserved });
  }
  return map;
}
// `priced` is a boolean ONLY — whether the paper has an effective price
// today. It carries NO price value, so it is safe to show to every role:
// a salesperson must know which papers can be quoted (the quote screen
// defaults to a priced paper, exactly like the owner), while the value
// itself stays hidden behind the sanitize strip of prices[].
// Computed from the full record BEFORE sanitizing.
function withPaperPricedFlag(paper) {
  if (!paper) return paper;
  const today = new Date().toISOString().slice(0, 10);
  return Object.assign({}, paper, { priced: quotePriceEffectivePrice(paper, today) != null });
}
function applyPaperLedgerQuantities(paper, map) {
  const linked = map.get(paper.id);
  if (!linked) return paper;
  return Object.assign({}, paper, { onHand: linked.onHand, reserved: linked.reserved });
}
function paperWithLedgerQuantities(paper) {
  if (!paper) return paper;
  const row = db.get('SELECT on_hand, reserved FROM stock_items WHERE paper_id=?', paper.id);
  if (!row) return paper;
  return Object.assign({}, paper, { onHand: row.on_hand, reserved: row.reserved });
}
// Apply a paper onHand change to the linked ledger row, as a ledger
// 'adjust' movement, in the caller's transaction (the paper record
// update and the movement commit or roll back together). No-op when the
// paper has no ledger row yet (unprovisioned: the PUT only stores the
// seed) or when the delta is zero. Throws INSUFFICIENT_STOCK when the
// new quantity would drop below what is already reserved for live
// orders — those sheets are spoken for and cannot be un-stocked.
function syncPaperStockDelta(paperId, newOnHand, user) {
  const row = db.get('SELECT id, on_hand, reserved FROM stock_items WHERE paper_id=?', paperId);
  if (!row) return;
  const delta = newOnHand - row.on_hand;
  if (delta === 0) return;
  if (newOnHand < row.reserved) {
    throw Object.assign(
      new Error('cannot reduce paper stock below reserved quantity (' + row.reserved + ' sheets reserved)'),
      { code: 'INSUFFICIENT_STOCK' });
  }
  const inventory = loadInventory();
  if (!inventory) return;
  inventory.adjust(db.raw, Object.assign({
    itemId: row.id, qty: delta,
    reason: 'paper stock update',
    userId: user ? user.accountId : null,
  }, inventoryOpts(user)));
}
// Resolve quote materials into reservable ledger lines. Stock items pass
// through untouched; catalogue-paper lines are auto-provisioned and
// converted to sheets. Anything else is left as-is so inventory.reserve
// rejects it with ITEM_NOT_FOUND, exactly as before. Must run inside the
// convert transaction: a failed convert rolls the provisioning back too.
function resolveQuoteMaterialsForReserve(materials, snapshot) {
  const out = [];
  for (const m of materials) {
    if (!m || !m.itemId) continue;
    const qty = Number(m.qty);
    if (!(qty > 0)) continue;
    const paperId = (typeof m.paperId === 'string' && m.paperId) || null;
    // A paper line is recognised by the paperId marker or by its itemId
    // matching a catalogue paper — checked FIRST: the paper's ledger item
    // (when already stocked) shares the paper's id, so a stock-row check
    // alone would pass the raw ream/kg quantity through unconverted.
    const paper = db.getRecord('papers', paperId || m.itemId);
    if (paper) {
      const sheets = paperSheetsForMaterial(m, paper, snapshot);
      if (sheets == null) {
        throw Object.assign(
          new Error('cannot convert the paper quantity to sheets for paper ' +
            (paper.name || paper.id) + ' (unit ' + (m.unit || 'sheet') +
            ': sheetsPerReam / sheet weight missing)'),
          { code: 'VALIDATION' });
      }
      ensurePaperStockItem(paper);
      out.push({ itemId: paper.id, qty: sheets, unit: 'sheet' });
      continue;
    }
    out.push({ itemId: m.itemId, qty, unit: m.unit || '' });
  }
  return out;
}
// What is still reserved for one order, per item, from the ledger
// (reserved - consumed - already released). Used to cap paper consumption
// on completion at what this order actually holds.
function remainingReservedForOrder(orderId) {
  const rows = db.all(
    `SELECT item_id,
            COALESCE(SUM(CASE WHEN kind = 'reserve' THEN qty ELSE 0 END), 0)
            - COALESCE(SUM(CASE WHEN kind = 'consume' THEN -qty ELSE 0 END), 0)
            - COALESCE(SUM(CASE WHEN kind = 'release' THEN -qty ELSE 0 END), 0) AS remaining
       FROM stock_movements WHERE order_id = ? GROUP BY item_id`,
    orderId);
  const out = new Map();
  for (const r of rows) if (r.remaining > 0) out.set(r.item_id, r.remaining);
  return out;
}
// Paper actually consumed when an order completes = the frozen snapshot's
// exact sheet quantities (press sheets already include setup + run waste),
// capped at what is still reserved for this order. Only paper lines that
// were actually reserved are included — an order created directly (never
// converted) consumes nothing. Client-sent actuals win per item (the
// caller merges them over this list).
function paperActualsForOrder(order) {
  const snapshot = order.snapshot || null;
  const materials = snapshot && Array.isArray(snapshot.materials) ? snapshot.materials : [];
  if (materials.length === 0) return [];
  const remaining = remainingReservedForOrder(order.id);
  const byPaper = new Map();
  for (const m of materials) {
    if (!m || !m.itemId) continue;
    const paperId = (typeof m.paperId === 'string' && m.paperId) || m.itemId;
    if (!remaining.has(paperId)) continue;
    const paper = db.getRecord('papers', paperId);
    if (!paper) continue;
    const sheets = paperSheetsForMaterial(m, paper, snapshot);
    if (sheets == null || !(sheets > 0)) continue;
    byPaper.set(paperId, (byPaper.get(paperId) || 0) + sheets);
  }
  const out = [];
  for (const [paperId, sheets] of byPaper) {
    out.push({ itemId: paperId, qty: Math.min(sheets, remaining.get(paperId)), unit: 'sheet' });
  }
  return out;
}

// ---- stock collections: source of truth is the inventory ledger tables
// (stock_items / stock_movements), NOT the generic records table. ----
function stockItemToRecord(row) {
  if (!row) return null;
  return {
    id: row.id, name: row.name, unit: row.unit,
    onHand: row.on_hand, reserved: row.reserved,
    minStock: row.min_stock, available: row.on_hand - row.reserved,
    prices: parsePricesColumn(row.prices),
    // paperId links a ledger item auto-provisioned for a catalogue paper
    // (the item shares the paper's id); null for ordinary stock items.
    paperId: row.paper_id || null,
    // version is the optimistic-locking counter (migration 003);
    // ledger movements change quantities but never bump it.
    version: typeof row.version === 'number' ? row.version : 1,
    createdAt: row.updated_at || null, updatedAt: row.updated_at || null,
  };
}
function movementToRecord(row) {
  if (!row) return null;
  return {
    id: row.id, kind: row.kind, itemId: row.item_id, qty: row.qty,
    unit: row.unit, orderId: row.order_id, userId: row.user_id,
    reason: row.reason, createdAt: row.created_at,
    updatedAt: row.created_at, version: 1,
  };
}
function inventoryErrorToHttp(res, e) {
  const msg = (e && e.message) || 'stock action failed';
  if ((e && e.code === 'INSUFFICIENT_STOCK') || /insufficient stock/i.test(msg)) {
    sendError(res, 409, 'INSUFFICIENT_STOCK', 'المخزون غير كافٍ.', 'Insufficient stock.');
  } else if ((e && e.code === 'ITEM_NOT_FOUND') || /not found/i.test(msg)) {
    sendError(res, 404, 'NOT_FOUND', 'صنف المخزون غير موجود.', 'Stock item not found.');
  } else if ((e && e.code === 'DUPLICATE_KEY') || /duplicate/i.test(msg)) {
    sendError(res, 409, 'CONFLICT', 'هذه العملية مسجّلة بالفعل.', 'This operation was already recorded.');
  } else {
    sendError(res, 400, 'VALIDATION', 'تعذّرت عملية المخزون: ' + msg, 'Stock action failed: ' + msg);
  }
}
async function handleStockCollection(req, res, u, coll, id, user) {
  const method = req.method;
  const inventory = loadInventory();
  if (coll === 'stockItems') {
    if (method === 'GET' && !id) {
      if (!canRead(user.role, 'stockItems')) { deny(res, user, 'read-stockItems', 'stockItems'); return; }
      let items = db.all('SELECT * FROM stock_items ORDER BY name ASC').map(stockItemToRecord);
      const q = u.searchParams.get('q');
      if (q) { const n = q.toLowerCase(); items = items.filter(it => JSON.stringify(it).toLowerCase().includes(n)); }
      const total = items.length;
      const offset = Math.max(0, parseInt(u.searchParams.get('offset') || '0', 10) || 0);
      const limit = Math.min(1000, Math.max(1, parseInt(u.searchParams.get('limit') || '200', 10) || 200));
      sendJson(res, 200, { ok: true, items: sanitizeList(user.role, 'stockItems', items.slice(offset, offset + limit)), total, revision: db.getRevision() });
      return;
    }
    if (method === 'GET' && id) {
      if (!canRead(user.role, 'stockItems')) { deny(res, user, 'read-stockItems', 'stockItems'); return; }
      const row = db.get('SELECT * FROM stock_items WHERE id=?', id);
      if (!row) { sendError(res, 404, 'NOT_FOUND', 'صنف المخزون غير موجود.', 'Stock item not found.'); return; }
      sendJson(res, 200, { ok: true, item: sanitizeRecord(user.role, 'stockItems', stockItemToRecord(row)), revision: db.getRevision() });
      return;
    }
    if (method === 'POST' && !id) {
      if (!canWrite(user.role, 'stockItems')) { deny(res, user, 'write-stockItems', 'stockItems'); return; }
      let body;
      try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name) { sendError(res, 400, 'VALIDATION', 'اسم الصنف مطلوب.', 'Stock item name is required.'); return; }
      const itemId = (typeof body.id === 'string' && body.id.trim()) ? body.id.trim() : newId();
      if (db.get('SELECT id FROM stock_items WHERE id=?', itemId)) {
        sendError(res, 409, 'CONFLICT', 'يوجد صنف بهذا المعرف بالفعل.', 'A stock item with this id already exists.');
        return;
      }
      const unit = typeof body.unit === 'string' && body.unit ? body.unit : 'piece';
      const minStock = typeof body.minStock === 'number' ? body.minStock : 0;
      const onHand = typeof body.onHand === 'number' ? body.onHand : 0;
      const pricesCheck = normalizePrices(body.prices);
      if (!pricesCheck.ok) {
        sendError(res, 400, 'VALIDATION', 'أسعار غير صحيحة: ' + pricesCheck.error, 'Invalid prices: ' + pricesCheck.error);
        return;
      }
      const pricesJson = JSON.stringify(pricesCheck.prices || []);
      // Master-data creation is the one direct INSERT into stock_items
      // (inventory.js has no createItem); on_hand/reserved are never
      // written directly afterwards — only ledger movements change them.
      db.run('INSERT INTO stock_items (id, name, unit, on_hand, reserved, min_stock, updated_at, version, prices) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)',
        itemId, name, unit, 0, 0, minStock, nowIso(), pricesJson);
      try {
        if (onHand > 0 && inventory) {
          inventory.adjust(db.raw, Object.assign({
            itemId, qty: onHand, reason: 'initial stock',
            userId: user.accountId, idempotencyKey: 'initial-' + itemId,
          }, inventoryOpts(user)));
        }
      } catch (e) {
        // Item exists; the initial-stock movement failed (e.g. negative
        // rules) — report it instead of leaving a half-created item.
        db.run('DELETE FROM stock_items WHERE id=?', itemId);
        inventoryErrorToHttp(res, e);
        return;
      }
      audit(user.username, 'create', 'stockItems', itemId, name);
      mutationApplied();
      sendJson(res, 201, { ok: true, item: sanitizeRecord(user.role, 'stockItems', stockItemToRecord(db.get('SELECT * FROM stock_items WHERE id=?', itemId))), revision: db.getRevision() });
      return;
    }
    if (method === 'PUT' && id) {
      if (!canWrite(user.role, 'stockItems')) { deny(res, user, 'write-stockItems', 'stockItems'); return; }
      let body;
      try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
      const row = db.get('SELECT * FROM stock_items WHERE id=?', id);
      if (!row) { sendError(res, 404, 'NOT_FOUND', 'صنف المخزون غير موجود.', 'Stock item not found.'); return; }
      // Quantities (onHand/reserved) are ledger-derived and never edited
      // here. Optimistic locking on `version` (migration 003): a stale
      // baseVersion gets 409 CONFLICT with the current record, exactly
      // like the generic collections' PUT.
      if (typeof body.baseVersion !== 'number') {
        sendError(res, 400, 'BASE_VERSION_REQUIRED', 'baseVersion مطلوب للتعديل.', 'baseVersion is required for updates.');
        return;
      }
      const storedVersion = typeof row.version === 'number' ? row.version : 1;
      if (body.baseVersion !== storedVersion) {
        sendJson(res, 409, {
          ok: false,
          error: { code: 'CONFLICT', messageAr: 'تغيّر السجل من شخص آخر. أعد التحميل وحاول مجدداً.', messageEn: 'Record changed by someone else. Reload and try again.', message: 'Record changed by someone else. Reload and try again.' },
          current: sanitizeRecord(user.role, 'stockItems', stockItemToRecord(row)),
        });
        return;
      }
      const sets = [];
      const vals = [];
      if (typeof body.name === 'string' && body.name.trim()) { sets.push('name=?'); vals.push(body.name.trim()); }
      if (typeof body.unit === 'string' && body.unit) { sets.push('unit=?'); vals.push(body.unit); }
      if (typeof body.minStock === 'number') { sets.push('min_stock=?'); vals.push(body.minStock); }
      if (body.prices !== undefined) {
        const pricesCheck = normalizePrices(body.prices);
        if (!pricesCheck.ok) {
          sendError(res, 400, 'VALIDATION', 'أسعار غير صحيحة: ' + pricesCheck.error, 'Invalid prices: ' + pricesCheck.error);
          return;
        }
        sets.push('prices=?'); vals.push(JSON.stringify(pricesCheck.prices));
      }
      // A successful PUT always bumps the version (even a no-field
      // update), matching the generic collections' PUT.
      sets.push('updated_at=?'); vals.push(nowIso());
      sets.push('version=version+1');
      db.run('UPDATE stock_items SET ' + sets.join(', ') + ' WHERE id=?', ...vals, id);
      audit(user.username, 'update', 'stockItems', id, '');
      mutationApplied();
      sendJson(res, 200, { ok: true, item: sanitizeRecord(user.role, 'stockItems', stockItemToRecord(db.get('SELECT * FROM stock_items WHERE id=?', id))), revision: db.getRevision() });
      return;
    }
    if (method === 'DELETE' && id) {
      if (!canWrite(user.role, 'stockItems')) { deny(res, user, 'write-stockItems', 'stockItems'); return; }
      const row = db.get('SELECT * FROM stock_items WHERE id=?', id);
      if (!row) { sendError(res, 404, 'NOT_FOUND', 'صنف المخزون غير موجود.', 'Stock item not found.'); return; }
      const moves = db.get('SELECT COUNT(*) c FROM stock_movements WHERE item_id=?', id).c;
      if (moves > 0) {
        sendError(res, 400, 'VALIDATION', 'لا يمكن حذف صنف له حركات مخزون.', 'Cannot delete a stock item that has ledger movements.');
        return;
      }
      db.run('DELETE FROM stock_items WHERE id=?', id);
      audit(user.username, 'delete', 'stockItems', id, '');
      mutationApplied();
      sendJson(res, 200, { ok: true, revision: db.getRevision() });
      return;
    }
    sendError(res, 405, 'METHOD_NOT_ALLOWED', 'طريقة غير مسموحة.', 'Method not allowed.');
    return;
  }
  // ---- stockMovements: append-only ledger reads + kind-routed writes ----
  if (coll === 'stockMovements') {
    if (method === 'GET' && !id) {
      if (!canRead(user.role, 'stockMovements')) { deny(res, user, 'read-stockMovements', 'stockMovements'); return; }
      const itemId = u.searchParams.get('itemId');
      const orderId = u.searchParams.get('orderId');
      let rows = [];
      if (inventory && typeof inventory.listMovements === 'function') {
        rows = inventory.listMovements(db.raw, { itemId: itemId || undefined, orderId: orderId || undefined, limit: 1000 });
      } else {
        rows = db.all('SELECT * FROM stock_movements ORDER BY created_at DESC LIMIT 1000');
      }
      let items = rows.map(movementToRecord);
      const q = u.searchParams.get('q');
      if (q) { const n = q.toLowerCase(); items = items.filter(it => JSON.stringify(it).toLowerCase().includes(n)); }
      const total = items.length;
      const offset = Math.max(0, parseInt(u.searchParams.get('offset') || '0', 10) || 0);
      const limit = Math.min(1000, Math.max(1, parseInt(u.searchParams.get('limit') || '200', 10) || 200));
      sendJson(res, 200, { ok: true, items: sanitizeList(user.role, 'stockMovements', items.slice(offset, offset + limit)), total, revision: db.getRevision() });
      return;
    }
    if (method === 'GET' && id) {
      if (!canRead(user.role, 'stockMovements')) { deny(res, user, 'read-stockMovements', 'stockMovements'); return; }
      const row = db.get('SELECT * FROM stock_movements WHERE id=?', id);
      if (!row) { sendError(res, 404, 'NOT_FOUND', 'حركة المخزون غير موجودة.', 'Stock movement not found.'); return; }
      sendJson(res, 200, { ok: true, item: sanitizeRecord(user.role, 'stockMovements', movementToRecord(row)), revision: db.getRevision() });
      return;
    }
    if (method === 'POST' && !id) {
      if (!canWrite(user.role, 'stockMovements')) { deny(res, user, 'write-stockMovements', 'stockMovements'); return; }
      if (!inventory) {
        sendError(res, 503, 'INVENTORY_UNAVAILABLE', 'وحدة المخزون غير مثبّتة بعد على الخادم.', 'Inventory module is not installed on the server yet.');
        return;
      }
      let body;
      try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
      const kind = typeof body.kind === 'string' ? body.kind : '';
      const key = idempotencyKey(req, body);
      const base = Object.assign({ userId: user.accountId, idempotencyKey: key || ('movement-' + newId()) }, inventoryOpts(user));
      // Manual adjustments / receipts are owner-only (inventory doc).
      if ((kind === 'adjust' || kind === 'receive' || kind === 'return') && user.role !== 'owner') {
        deny(res, user, 'stock-' + kind, 'stockMovements'); return;
      }
      try {
        let result;
        if (kind === 'adjust') {
          if (!body.reason) { sendError(res, 400, 'VALIDATION', 'سبب التعديل مطلوب.', 'A reason is required for adjustments.'); return; }
          result = inventory.adjust(db.raw, Object.assign({ itemId: body.itemId, qty: body.qty, reason: body.reason }, base));
        } else if (kind === 'receive') {
          result = inventory.receivePurchase(db.raw, Object.assign({ purchaseOrderId: body.purchaseOrderId || body.orderId, items: body.items || [] }, base));
        } else if (kind === 'return') {
          result = inventory.receivePurchase(db.raw, Object.assign({ purchaseOrderId: body.orderId || body.purchaseOrderId, items: body.items || [] }, base));
        } else if (kind === 'reserve') {
          result = inventory.reserve(db.raw, Object.assign({ orderId: body.orderId, items: body.items || [] }, base));
        } else if (kind === 'consume') {
          result = inventory.consumeActuals(db.raw, Object.assign({ orderId: body.orderId, actuals: body.actuals || body.items || [] }, base));
        } else if (kind === 'release') {
          result = inventory.releaseReservation(db.raw, Object.assign({ orderId: body.orderId }, base));
        } else if (kind === 'waste') {
          result = inventory.recordWaste(db.raw, Object.assign({ orderId: body.orderId, itemId: body.itemId, qty: body.qty }, base));
        } else {
          sendError(res, 400, 'VALIDATION', 'نوع حركة غير مدعوم هنا: ' + kind, 'Unsupported movement kind here: ' + kind);
          return;
        }
        audit(user.username, 'stock-' + kind, 'stockMovements', body.orderId || body.itemId || '', '');
        mutationApplied();
        sendJson(res, 200, { ok: true, result, revision: db.getRevision() });
      } catch (e) {
        inventoryErrorToHttp(res, e);
      }
      return;
    }
    // Append-only: no PUT / DELETE on the ledger.
    sendError(res, 405, 'READ_ONLY', 'لا يمكن تعديل أو حذف حركات المخزون (سجل إلحاقي فقط).', 'Stock movements cannot be edited or deleted (append-only).');
    return;
  }
}


// ------------------------------------------------------------- sessions -----
const sessions = new Map(); // token -> { username, expiresAt, ip, userAgent, createdAt, lastSeen, remembered }

// ---- remembered-device sessions (v2.0.3) ----
// A "remember this device" login creates a 30-day token that lives in
// SQLite (not only in memory) so it survives a PC restart. Only the
// SHA-256 hash of the token is stored — the raw token is never written
// to disk, never put in a link or QR, and lives only in that phone's
// browser storage. Revoked by logout, password change, account
// disable/delete, or one device at a time from the devices list.
function rememberedTokenHash(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}
function storeRememberedSession(token, account, req) {
  const now = Date.now();
  const sess = sessions.get(token);
  const expiresAt = sess ? sess.expiresAt : now + REMEMBERED_SESSION_TTL_MS;
  db.run(
    'INSERT INTO remembered_sessions (id, token_hash, username, device_label, user_agent, ip, created_at, expires_at, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    newId(), rememberedTokenHash(token), account.username,
    deviceLabel(req ? (req.headers['user-agent'] || '') : ''),
    req ? (req.headers['user-agent'] || '') : '',
    req ? clientIp(req) : 'unknown',
    new Date(now).toISOString(), new Date(expiresAt).toISOString(), new Date(now).toISOString()
  );
}
function deleteRememberedSession(token) {
  if (!token) return;
  try { db.run('DELETE FROM remembered_sessions WHERE token_hash=?', rememberedTokenHash(token)); } catch { /* ignore */ }
}
function revokeRememberedSessionsFor(username, exceptToken) {
  const exceptHash = exceptToken ? rememberedTokenHash(exceptToken) : null;
  try {
    if (exceptHash) db.run('DELETE FROM remembered_sessions WHERE username=? AND token_hash<>?', username, exceptHash);
    else db.run('DELETE FROM remembered_sessions WHERE username=?', username);
  } catch { /* ignore */ }
}
function getRememberedSession(token) {
  try {
    return db.get(
      'SELECT * FROM remembered_sessions WHERE token_hash=?', rememberedTokenHash(token)
    ) || null;
  } catch { return null; }
}
function listRememberedSessions() {
  try { return db.all('SELECT * FROM remembered_sessions ORDER BY last_seen DESC'); }
  catch { return []; }
}

function createSession(account, req, opts) {
  opts = opts || {};
  // Remembered-device logins (owner only, see the login handler) get a
  // 30-day token; everything else keeps the 12-hour token.
  const remembered = opts.remembered === true;
  const ttl = remembered ? REMEMBERED_SESSION_TTL_MS : SESSION_TTL_MS;
  const payload = { u: account.username, r: account.role, exp: Date.now() + ttl };
  if (remembered) payload.rm = 1;
  const payloadB64 = b64urlEncode(Buffer.from(JSON.stringify(payload), 'utf8'));
  const sig = crypto.createHmac('sha256', SERVER_SECRET).update(payloadB64).digest();
  const token = payloadB64 + '.' + b64urlEncode(sig);
  sessions.set(token, {
    username: account.username, expiresAt: payload.exp,
    ip: req ? clientIp(req) : 'unknown',
    userAgent: req ? (req.headers['user-agent'] || '') : '',
    createdAt: Date.now(), lastSeen: Date.now(),
    remembered,
    // App-lock epoch at creation time (see the app-lock note above):
    // only sessions stamped with the CURRENT epoch pass the lock gate,
    // i.e. sessions created after the latest unlock.
    lockEpoch,
  });
  if (remembered) storeRememberedSession(token, account, req);
  return { token, expiresAt: payload.exp, remembered };
}

function verifySession(req, explicitToken) {
  let token = explicitToken || null;
  if (!token) {
    const auth = req.headers['authorization'] || '';
    if (auth.startsWith('Bearer ')) token = auth.slice(7).trim();
  }
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const expect = crypto.createHmac('sha256', SERVER_SECRET).update(parts[0]).digest();
  const got = b64urlDecode(parts[1]);
  if (!got || got.length !== expect.length || !crypto.timingSafeEqual(got, expect)) return null;
  let sess = sessions.get(token);
  if (!sess) {
    // Not in memory — maybe a remembered-device token after a restart.
    // It lives in SQLite; restore it into the map so later requests
    // are fast. An expired or revoked row means "not logged in".
    const row = getRememberedSession(token);
    if (!row) return null; // logged out / unknown
    if (Date.now() > new Date(row.expires_at).getTime()) {
      deleteRememberedSession(token);
      return null;
    }
    sess = {
      username: row.username, expiresAt: new Date(row.expires_at).getTime(),
      ip: row.ip || 'unknown', userAgent: row.user_agent || '',
      createdAt: new Date(row.created_at).getTime(), lastSeen: Date.now(),
      remembered: true,
      // Restored from SQLite after a restart: created before any
      // unlock of THIS run, so its epoch is 0 and the app-lock gate
      // refuses it until the owner unlocks and logs in again.
      lockEpoch: 0,
    };
    sessions.set(token, sess);
    try { db.run('UPDATE remembered_sessions SET last_seen=? WHERE token_hash=?', new Date().toISOString(), row.token_hash); } catch { /* ignore */ }
  }
  if (Date.now() > sess.expiresAt) {
    sessions.delete(token);
    if (sess.remembered) deleteRememberedSession(token);
    return null;
  }
  sess.lastSeen = Date.now(); // feeds the "connected devices" list
  // Account state is checked on every request: a disabled or deleted
  // account loses access immediately, and role changes apply at once.
  const account = db.getAccountByUsername(sess.username);
  if (!account || account.disabled) {
    sessions.delete(token);
    if (sess.remembered) deleteRememberedSession(token);
    return null;
  }
  return {
    token, username: account.username, role: account.role,
    displayName: account.displayName || account.username,
    accountId: account.id,
    mustChangePassword: !!account.mustChangePassword,
    expiresAt: sess.expiresAt,
    remembered: !!sess.remembered,
    createdAt: sess.createdAt,
    lockEpoch: typeof sess.lockEpoch === 'number' ? sess.lockEpoch : 0,
  };
}

function invalidateSessionsFor(username, exceptToken) {
  for (const [token, sess] of [...sessions]) {
    if (sess.username === username && token !== exceptToken) sessions.delete(token);
  }
  // Password change / disable / delete must also kill remembered
  // devices (a lost phone dies the moment the password changes).
  revokeRememberedSessionsFor(username, exceptToken);
}

// Login rate limit: 10 failed attempts per IP per 5 minutes.
const loginAttempts = new Map();
function loginBlocked(ip) {
  const rec = loginAttempts.get(ip);
  if (!rec) return false;
  if (Date.now() > rec.resetAt) { loginAttempts.delete(ip); return false; }
  return rec.count >= 10;
}
function loginFailed(ip) {
  const rec = loginAttempts.get(ip) || { count: 0, resetAt: Date.now() + 5 * 60 * 1000 };
  rec.count += 1;
  loginAttempts.set(ip, rec);
  return rec.count;
}

// Password-recovery rate limit: 5 failed attempts per IP per 15
// minutes (same pattern as the login limiter, separate counter so a
// recovery lockout never blocks logins and vice versa).
const recoverAttempts = new Map();
function recoverBlocked(ip) {
  const rec = recoverAttempts.get(ip);
  if (!rec) return false;
  if (Date.now() > rec.resetAt) { recoverAttempts.delete(ip); return false; }
  return rec.count >= 5;
}
function recoverFailed(ip) {
  const rec = recoverAttempts.get(ip) || { count: 0, resetAt: Date.now() + 15 * 60 * 1000 };
  rec.count += 1;
  recoverAttempts.set(ip, rec);
  return rec.count;
}

// ------------------------------------------------------------- app lock ----
// App lock (Phase 3, v3.0.0): when the owner enables it (settings key
// `app_lock_enabled`, toggling requires the owner's current password
// via POST /api/app-lock), the server starts LOCKED and stays locked
// for the whole run. While locked:
//   * /api/health reports { appLock: true }.
//   * Remembered-session auth is refused (401 APP_LOCKED) until unlock
//     — a remembered token restored from SQLite after a restart was
//     created before any unlock, so it can never pass.
//   * Data endpoints accept EITHER a session created AFTER the latest
//     unlock OR the unlock-token header (X-App-Unlock). The unlock
//     token alone also authorises (it proves the owner password was
//     entered this run); it is in-memory only and dies on restart.
//   * POST /api/auth/unlock { password } verifies an OWNER password
//     and mints the token. The lock is never lifted globally by an
//     unlock — every request still needs a post-unlock session or the
//     token — so a stolen pre-unlock session stays dead even after
//     the owner unlocks on his own device.
// Mechanics: `lockEpoch` is a monotonic in-run counter. Enabling the
// lock AND every unlock bump it; createSession() stamps the current
// epoch onto each new session. A session passes the lock gate only
// when its epoch equals the current one, which is true exactly for
// sessions created after the latest unlock (or enable). Disabling
// the lock (owner + password) clears appLocked and the gate is off.
let appLocked = false; // set from settings at startup
// Epochs start at 1 (never 0): a remembered session restored from
// SQLite after a restart always carries epoch 0, so it can never
// accidentally match the current epoch while the server is locked.
let lockEpoch = 1;
const unlockTokens = new Map(); // token -> { username, accountId }
function appLockEnabled() {
  try { return getSettings().app_lock_enabled === true; }
  catch { return false; }
}
function unlockTokenFromHeader(req) {
  const h = req.headers['x-app-unlock'];
  if (typeof h !== 'string' || !h.trim()) return null;
  return unlockTokens.get(h.trim()) || null;
}

// ----------------------------------------------------------- permissions ----
function canRead(role, coll) {
  const p = PERMS[role]; if (!p) return false;
  return p.read === '*' || p.read.includes(coll);
}
function canWrite(role, coll) {
  const p = PERMS[role]; if (!p) return false;
  return p.write === '*' || p.write.includes(coll);
}

// Deep (nested) redaction: walks objects AND arrays, deleting sensitive
// keys at every depth — costs/margins must not leak inside
// quote.lines[].cost, order.costBreakdown, etc.
function sanitizeValue(role, value) {
  if (Array.isArray(value)) return value.map(v => sanitizeValue(role, v));
  if (value && typeof value === 'object') {
    const out = {};
    for (const k of Object.keys(value)) {
      // 'prices' is dated material price history: owner and accountant may
      // see it (canSeeCost policy); salesperson and production must not.
      // Every other sensitive key stays hidden from all non-owners.
      if (SENSITIVE_KEYS.has(k) && !(k === 'prices' && role === 'accountant')) continue;
      if (role === 'production' && PRODUCTION_PRICE_KEYS.has(k)) continue;
      out[k] = sanitizeValue(role, value[k]);
    }
    return out;
  }
  return value;
}
function sanitizeRecord(role, coll, rec) {
  if (!rec) return rec;
  // Phase 6 (v3.0.0): the simple status is a derived display field for
  // EVERY role including the owner (it carries no costs). It is computed
  // from the stored status and never rewrites it.
  if (coll === 'quotes') {
    const lc0 = loadLifecycle();
    if (lc0) rec = Object.assign({}, rec, { simpleStatus: lc0.simpleStatusOf(rec.status) });
  }
  if (role === 'owner') return rec;
  const out = sanitizeValue(role, clone(rec));
  // Phase 2 fix-first (Fix 1): the frozen pricing snapshot (spec with
  // paper/machine prices, costs, margins) and any stored recalculation
  // must never reach a salesperson or production — not even inside
  // quote/order reads. The snapshot stays stored server-side for
  // convert/recalculate; these roles only ever need the selling totals
  // on the record. The accountant keeps it (existing policy: may see
  // material prices).
  if ((role === 'salesperson' || role === 'production') && (coll === 'quotes' || coll === 'orders')) {
    delete out.snapshot;
    delete out.recalculation;
    // Phase 5 fix-first (Fix 2): the per-line frozen snapshots carry
    // the same costs/margins as the single snapshot — same rule.
    delete out.lineSnapshots;
    // Phase 5 (v3.0.0): the margin guardrail verdict carries the cost
    // and the margin % — owner-only. The salesperson still sees the
    // plain boolean `needsApproval` and the approval status on the
    // record itself (those carry no numbers).
    delete out.marginCheck;
  }
  return out;
}
function sanitizeList(role, coll, items) {
  return items.map(it => sanitizeRecord(role, coll, it));
}

// ------------------------------------------------------------------- SSE ----
const sseClients = new Set();
function broadcastRevision() {
  const msg = 'data: ' + JSON.stringify({ type: 'revision', revision: db.getRevision(), at: nowIso() }) + '\n\n';
  for (const res of [...sseClients]) {
    try { res.write(msg); } catch { sseClients.delete(res); }
  }
}

// -------------------------------------------------------------- audit log ----
function audit(actor, action, collection, recordId, details) {
  try {
    const rec = {
      id: newId(), at: nowIso(), actor: actor || 'system', action,
      collection: collection || '', recordId: recordId || '',
      details: details || '',
      version: 1, createdAt: nowIso(), updatedAt: nowIso(),
    };
    db.insertRecord('auditLog', rec);
  } catch { /* audit is best-effort; never break the request */ }
}

// ------------------------------------------------------------- idempotency ---
function idempotencyKey(req, body) {
  for (const h of ['x-idempotency-key', 'x-mutation-id']) {
    const v = req.headers[h];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  if (body && typeof body === 'object') {
    for (const f of ['clientId', 'mutationId', 'idempotencyKey']) {
      if (typeof body[f] === 'string' && body[f].trim()) return body[f].trim();
    }
  }
  return null;
}

// ------------------------------------------------------------ HTTP utils ----
// Error shape (plan contract):
//   { ok:false, error:{ code, messageAr, messageEn } }
// `message` (= messageEn) is also included for v1 clients.
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Mutation-Id, X-Idempotency-Key, X-Client-Version, X-App-Unlock',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  });
  res.end(body);
}
function sendError(res, status, code, messageAr, messageEn) {
  sendJson(res, status, {
    ok: false,
    error: {
      code,
      messageAr: messageAr || messageEn || code,
      messageEn: messageEn || messageAr || code,
      message: messageEn || messageAr || code,
    },
  });
}
function deny(res, user, action, collection) {
  audit(user ? user.username : 'anonymous', 'permission-denied', collection || '', '',
    action || '');
  sendError(res, 403, 'FORBIDDEN',
    'ليس لديك صلاحية لهذا الإجراء.', 'Your role cannot perform this action.');
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) { reject(new Error('body-too-large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text.trim()) return resolve({});
      const parsed = safeJsonParse(text);
      if (!parsed.ok) return reject(new Error('invalid-json'));
      resolve(parsed.value);
    });
    req.on('error', reject);
  });
}
// ---- multipart/form-data (Phase 3 import only) -----------------------
// Minimal zero-dependency parser: returns
// { fields: { name: string }, files: { name: { filename, data: Buffer } } }.
// Only what POST /api/import needs — one text field (kind, password)
// and one file field. Rejects anything over MAX_IMPORT_BYTES or with
// no usable boundary.
const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
function readMultipart(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_IMPORT_BYTES) { reject(new Error('file-too-large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const ct = String(req.headers['content-type'] || '');
      const bm = ct.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
      if (!bm) return reject(new Error('no-boundary'));
      const boundary = Buffer.from('--' + (bm[1] || bm[2]).trim());
      const body = Buffer.concat(chunks);
      const fields = {};
      const files = {};
      let start = 0;
      for (;;) {
        const bIdx = body.indexOf(boundary, start);
        if (bIdx < 0) break;
        let p = bIdx + boundary.length;
        if (body[p] === 45 && body[p + 1] === 45) break; // closing --
        if (body[p] === 13 && body[p + 1] === 10) p += 2;
        const hEnd = body.indexOf('\r\n\r\n', p);
        if (hEnd < 0) break;
        const headers = body.toString('latin1', p, hEnd);
        const disp = headers.match(/Content-Disposition:\s*form-data;\s*name="([^"]*)"(?:;\s*filename="([^"]*)")?/i);
        if (!disp) { start = hEnd + 4; continue; }
        const valueStart = hEnd + 4;
        let valueEnd = body.indexOf(boundary, valueStart);
        if (valueEnd < 0) valueEnd = body.length;
        let data = body.subarray(valueStart, valueEnd);
        if (data.length >= 2 && data[data.length - 2] === 13 && data[data.length - 1] === 10) {
          data = data.subarray(0, data.length - 2);
        }
        if (disp[2] !== undefined) files[disp[1]] = { filename: disp[2], data: Buffer.from(data) };
        else fields[disp[1]] = data.toString('utf8');
        start = valueEnd;
      }
      resolve({ fields, files });
    });
    req.on('error', reject);
  });
}
function clientIp(req) {
  // Through the built-in remote link, every request arrives from the
  // tunnel on 127.0.0.1 — the real phone IP comes in the
  // CF-Connecting-IP header Cloudflare sets. Prefer it so the login
  // rate limit still applies per real device, exactly as on the LAN.
  // (X-Forwarded-For was already trusted the same way before.)
  const cf = req.headers['cf-connecting-ip'];
  if (typeof cf === 'string' && cf.trim()) return cf.trim();
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}
function mutationApplied() {
  db.bumpRevision();
  broadcastRevision();
}

// --------------------------------------------------------------- backups ----
function listBackupFiles() {
  ensureDir(BACKUP_DIR);
  return fs.readdirSync(BACKUP_DIR)
    .filter(f => (f.startsWith('backup-') && (f.endsWith('.sqlite') || f.endsWith('.json'))))
    .map(f => ({ name: f, path: path.join(BACKUP_DIR, f), mtime: fs.statSync(path.join(BACKUP_DIR, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
}
function pruneBackups() {
  const files = listBackupFiles();
  for (const f of files.slice(MAX_BACKUPS)) {
    try { fs.unlinkSync(f.path); } catch { /* ignore */ }
  }
}
// NEVER copy the live WAL database: VACUUM INTO writes a consistent
// snapshot, then we verify it with integrity_check before keeping it.
function doBackup(reason) {
  ensureDir(BACKUP_DIR);
  // Second-resolution stamps collide when two backups happen in the same
  // second (e.g. manual backup + pre-restore backup); VACUUM INTO refuses
  // to overwrite an existing file, so the name carries ms + randomness.
  const now = new Date();
  const stamp = todayStr() + '-' + now.toTimeString().slice(0, 8).replace(/:/g, '') +
    '-' + String(now.getMilliseconds()).padStart(3, '0') +
    '-' + crypto.randomBytes(2).toString('hex');
  const name = 'backup-' + stamp + '.sqlite';
  const file = path.join(BACKUP_DIR, name);
  db.vacuumInto(file);
  if (!db.integrityCheck(file)) {
    try { fs.unlinkSync(file); } catch { /* ignore */ }
    throw new Error('backup integrity check failed');
  }
  // Optional external destination (settings.externalBackupPath).
  const settings = getSettings();
  if (settings.externalBackupPath && settings.externalBackupPath.trim()) {
    try {
      ensureDir(settings.externalBackupPath.trim());
      fs.copyFileSync(file, path.join(settings.externalBackupPath.trim(), name));
    } catch (e) {
      console.error('[server] external backup copy failed:', e.message);
    }
  }
  pruneBackups();
  return { name, reason: reason || 'manual', at: nowIso() };
}
function backupIntervalMs() {
  const settings = getSettings();
  const hours = typeof settings.backupIntervalHours === 'number' && settings.backupIntervalHours > 0
    ? settings.backupIntervalHours : 24;
  return Math.min(168, Math.max(1, hours)) * 3600 * 1000;
}
function backupDue() {
  const files = listBackupFiles();
  if (files.length === 0) return true;
  return (Date.now() - files[0].mtime) >= backupIntervalMs();
}
function scheduledBackupIfDue(reason) {
  if (!backupDue()) return null;
  // Phase 4 fix-first: NEVER take a scheduled/startup backup while no
  // owner account exists. Such a backup holds 0 accounts, and restoring
  // it later would wipe the only owner. The timer re-checks after the
  // owner is created (backupDue() is true with no backups yet), so the
  // first real backup lands shortly after first-run setup instead.
  let accountCount = 0;
  try { accountCount = db.listAccounts().length; } catch (e) { accountCount = 0; }
  if (accountCount === 0) {
    console.log('[server] skipping scheduled backup: no owner account exists yet (first run not done)');
    return null;
  }
  const info = doBackup(reason || 'scheduled');
  audit('system', 'backup', 'settings', 'backup', info.name);
  return info;
}

// Accounts inside a backup file WITHOUT swapping it in (read-only).
// Returns the count, or null when the file cannot be read. Used to
// flag pre-owner backups (0 accounts) in the list / preview / restore.
function countAccountsInBackup(filePath) {
  const { DatabaseSync } = require('node:sqlite');
  let other;
  try {
    other = new DatabaseSync(filePath, { readOnly: true });
    return other.prepare('SELECT COUNT(*) c FROM accounts').get().c;
  } catch { return null; }
  finally {
    if (other) { try { other.close(); } catch { /* ignore */ } }
  }
}
const PRE_OWNER_BACKUP_WARNING_AR = 'النسخة دي من قبل إنشاء حساب صاحب المطبعة — استعادتها هتمسح حساب المالك';
// Phase 5 (Worker 4): restore/import NEVER strip data — Pro records
// come back as-is even in Basic. The UI must say so in plain words
// instead of silently hiding them.
const PRO_DATA_WARNING_AR = 'النسخة دي فيها شغل من إصدار Pro (أوامر إنتاج ومخزون وخزينة…) — البيانات هترجع كلها زي ما هي ومش هتتمسح، بس عشان تستخدمها لازم ترقّي لإصدار Pro.';
// Pro collections, for the restore/import notice (mirrors PRO_COLLECTIONS).
const PRO_DATA_COLLECTIONS = ['orders', 'stockItems', 'treasuryEntries', 'salaryPayments', 'suppliers', 'purchaseOrders', 'employees'];
function proDataFromCounts(counts) {
  const out = {};
  for (const c of PRO_DATA_COLLECTIONS) out[c] = (counts && typeof counts[c] === 'number') ? counts[c] : 0;
  return out;
}
function hasProData(counts) {
  return PRO_DATA_COLLECTIONS.some(c => (counts && counts[c] || 0) > 0);
}
// Counts of Pro records in the LIVE database (after a restore swap).
function countLiveProData() {
  const counts = {};
  for (const coll of PRO_DATA_COLLECTIONS) {
    if (coll === 'stockItems') {
      try { const r = db.get('SELECT COUNT(*) c FROM stock_items'); counts.stockItems = r ? r.c : 0; }
      catch { counts.stockItems = 0; }
    } else {
      try { counts[coll] = db.listRecords(coll).length; } catch { counts[coll] = 0; }
    }
  }
  return counts;
}

// ---- backup status (Phase 3): what /api/backup/status reports ----
// lastBackupAt = newest backup file's mtime (null when none yet);
// nextDueAt = lastBackupAt + interval (null when none yet — a backup
// is due right now). The USB reminder is a weekly nudge to copy a
// backup off the PC (USB / another drive): it is "due" when the owner
// has never acknowledged it, or the last ack is over 7 days old.
// The ack timestamp lives in meta `usb_reminder_ack_at`.
const USB_REMINDER_DAYS = 7;
function backupStatusInfo() {
  const settings = getSettings();
  const intervalHours = typeof settings.backupIntervalHours === 'number' && settings.backupIntervalHours > 0
    ? Math.min(168, Math.max(1, settings.backupIntervalHours)) : 24;
  const files = listBackupFiles();
  const last = files.length ? files[0] : null;
  const lastBackupAt = last ? new Date(last.mtime).toISOString() : null;
  const nextDueAt = last ? new Date(last.mtime + intervalHours * 3600 * 1000).toISOString() : null;
  const lastAckAt = db.getMeta('usb_reminder_ack_at') || null;
  const ackAgeMs = lastAckAt ? (Date.now() - new Date(lastAckAt).getTime()) : Infinity;
  return {
    ok: true,
    enabled: intervalHours > 0,
    intervalHours,
    lastBackupAt,
    nextDueAt,
    externalPath: settings.externalBackupPath || '',
    usbReminder: {
      due: ackAgeMs > USB_REMINDER_DAYS * 24 * 3600 * 1000,
      lastAckAt,
    },
    revision: db.getRevision(),
  };
}

// Restore-with-preview: read a backup file WITHOUT swapping it in and
// report what is inside — integrity_check result, schema version, and
// record counts per collection (clients = customers). Reuses
// validateSqliteBackup for the integrity/schema verdict; a file that
// fails validation still reports integrity:false / schemaVersion:null
// instead of throwing, so the owner sees WHY it cannot be restored.
function previewBackup(filePath) {
  const check = validateSqliteBackup(filePath);
  const counts = {};
  if (check.ok) {
    const { DatabaseSync } = require('node:sqlite');
    let other;
    try {
      other = new DatabaseSync(filePath, { readOnly: true });
      for (const coll of ['customers', 'quotes', 'orders', 'papers', 'machines',
        'products', 'finishing', 'suppliers', 'employees', 'treasuryEntries',
        'salaryPayments', 'purchaseOrders']) {
        try {
          counts[coll] = other.prepare(
            'SELECT COUNT(*) c FROM records WHERE collection=?').get(coll).c;
        } catch { counts[coll] = 0; }
      }
      try { counts.stockItems = other.prepare('SELECT COUNT(*) c FROM stock_items').get().c; }
      catch { counts.stockItems = 0; }
      try { counts.accounts = other.prepare('SELECT COUNT(*) c FROM accounts').get().c; }
      catch { counts.accounts = 0; }
    } finally {
      if (other) { try { other.close(); } catch { /* ignore */ } }
    }
  }
  return {
    createdAt: new Date(fs.statSync(filePath).mtimeMs).toISOString(),
    schemaVersion: check.ok ? check.schemaVersion : null,
    integrity: check.ok,
    error: check.ok ? null : check.error,
    counts,
    // Phase 4 fix-first: a backup with 0 accounts predates the owner —
    // restoring it wipes the owner's account. The UI shows this loudly
    // and restore requires an extra explicit confirmation for it.
    preOwner: check.ok && counts.accounts === 0,
    preOwnerWarningAr: (check.ok && counts.accounts === 0) ? PRE_OWNER_BACKUP_WARNING_AR : null,
    // Phase 5 (Worker 4): the backup's Pro records, flagged against
    // the CURRENT edition — restoring keeps them all, it never strips
    // them; in Basic they come back but stay unusable until an upgrade.
    proData: proDataFromCounts(counts),
    hasProData: check.ok && hasProData(counts),
    proDataWarningAr: (check.ok && effectiveEdition() === 'basic' && hasProData(counts)) ? PRO_DATA_WARNING_AR : null,
  };
}

// Restore validation: integrity_check + schema version must not exceed
// what this server understands. Returns {ok, error?}.
function validateSqliteBackup(filePath) {
  const { DatabaseSync } = require('node:sqlite');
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
    const hasAccounts = other.prepare(
      "SELECT COUNT(*) c FROM sqlite_master WHERE type='table' AND name IN ('accounts','records','meta')"
    ).get().c;
    if (hasAccounts < 3) return { ok: false, error: 'not-a-print-calc-pro-backup' };
    return { ok: true, schemaVersion: maxVersion };
  } catch (e) {
    return { ok: false, error: 'cannot-open-backup: ' + e.message };
  } finally {
    if (other) { try { other.close(); } catch { /* ignore */ } }
  }
}

// Swap the live database file for a validated SQLite file. The server
// keeps running: the old handle is closed first, the file replaced,
// then the database is reopened (migrations re-run, no-ops).
function swapDatabaseFile(validatedSqlitePath) {
  db.close();
  try { fs.unlinkSync(DB_PATH + '-wal'); } catch { /* ignore */ }
  try { fs.unlinkSync(DB_PATH + '-shm'); } catch { /* ignore */ }
  fs.copyFileSync(validatedSqlitePath, DB_PATH);
  db = openDatabase(DATA_DIR);
  db.bumpRevision();
  broadcastRevision();
}

// -------------------------------------------------------------- PID file ----
function writePidFile() {
  ensureDir(DATA_DIR);
  fs.writeFileSync(pidFilePath(DATA_DIR), String(process.pid) + '\n');
}
function removePidFile() {
  try { fs.unlinkSync(pidFilePath(DATA_DIR)); } catch { /* ignore */ }
}
function stopViaPidFile() {
  const pidFile = pidFilePath(DATA_DIR);
  if (!fs.existsSync(pidFile)) {
    console.log('Server is not running (no PID file at ' + pidFile + ').');
    return 0;
  }
  const pid = parseInt(fs.readFileSync(pidFile, 'utf8').trim(), 10);
  if (!pid || Number.isNaN(pid)) {
    console.log('PID file is unreadable; removing it.');
    try { fs.unlinkSync(pidFile); } catch { /* ignore */ }
    return 0;
  }
  let alive = true;
  try { process.kill(pid, 0); } catch { alive = false; }
  if (!alive) {
    console.log('Server (PID ' + pid + ') is not running; removing stale PID file.');
    try { fs.unlinkSync(pidFile); } catch { /* ignore */ }
    return 0;
  }
  if (pid === process.pid) {
    console.error('Refusing to stop our own process (PID ' + pid + ').');
    return 1;
  }
  try { process.kill(pid, 'SIGTERM'); } catch (e) {
    console.error('Could not stop PID ' + pid + ': ' + e.message);
    return 1;
  }
  // Wait up to 10s for the server to exit and remove its PID file.
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    let stillAlive = true;
    try { process.kill(pid, 0); } catch { stillAlive = false; }
    if (!stillAlive || !fs.existsSync(pidFile)) {
      console.log('Server stopped (PID ' + pid + ').');
      return 0;
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
  }
  console.error('Server (PID ' + pid + ') did not stop in 10s.');
  return 1;
}

// ---------------------------------------------------------------- router ----
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8', '.ico': 'image/x-icon',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

function serveFile(res, filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return false;
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
  return true;
}

function placeholderPage() {
  return '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
    '<title>Print Calc Pro</title><style>body{font-family:system-ui,sans-serif;' +
    'background:#F6F7F9;color:#0B1F3A;display:flex;align-items:center;justify-content:center;' +
    'min-height:100vh;margin:0}main{background:#fff;border:1px solid #ddd;border-radius:12px;' +
    'padding:32px;max-width:560px;text-align:center}h1{color:#2563EB}</style></head><body><main>' +
    '<h1>Print Calc Pro</h1><p>الخادم يعمل، لكن ملف التطبيق <code>Print-Calc-Pro.html</code> ' +
    'غير موجود بعد في مجلد الحزمة.</p><p>ضع ملف التطبيق بجانب مجلد <code>server</code> ' +
    'وأعد تحميل الصفحة. واجهة برمجة التطبيقات متاحة على <code>/api</code>.</p>' +
    '<p dir="ltr">Server is running, but the app file <code>Print-Calc-Pro.html</code> ' +
    'is not in the package folder yet.</p></main></body></html>';
}

function verifyPassword(account, password) {
  if (!account || !password) return false;
  try {
    const calc = crypto.scryptSync(password, Buffer.from(account.salt, 'hex'), 64).toString('hex');
    const a = Buffer.from(calc, 'hex'); const b = Buffer.from(account.passwordHash, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch { return false; }
}

async function handleRequest(req, res) {
  const u = new URL(req.url, 'http://x');
  const pathname = decodeURIComponent(u.pathname);
  const method = req.method;

  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Mutation-Id, X-Idempotency-Key, X-Client-Version, X-App-Unlock',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    });
    res.end();
    return;
  }

  // ---- static: root app + shared assets (no auth: LAN app is served here)
  if (method === 'GET' && pathname === '/') {
    if (serveFile(res, APP_PATH)) return;
    const body = placeholderPage();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
    res.end(body);
    return;
  }
  if (method === 'GET' && pathname.startsWith('/shared/')) {
    const rel = pathname.slice('/shared/'.length);
    const file = path.resolve(SHARED_DIR, rel);
    if (!file.startsWith(SHARED_DIR)) { sendError(res, 403, 'FORBIDDEN', 'ممنوع.', 'Forbidden.'); return; }
    if (serveFile(res, file)) return;
    sendError(res, 404, 'NOT_FOUND', 'الملف غير موجود.', 'File not found.');
    return;
  }
  // ---- static: brand mark + favicon (no auth: the app icon)
  if (method === 'GET' && (pathname === '/favicon.ico' || pathname.startsWith('/branding/'))) {
    const rel = pathname === '/favicon.ico' ? 'favicon.ico' : pathname.slice('/branding/'.length);
    const file = path.resolve(BRANDING_DIR, rel);
    if (!file.startsWith(BRANDING_DIR)) { sendError(res, 403, 'FORBIDDEN', 'ممنوع.', 'Forbidden.'); return; }
    if (serveFile(res, file)) return;
    sendError(res, 404, 'NOT_FOUND', 'الملف غير موجود.', 'File not found.');
    return;
  }

  // ---- static: import template (no auth: the Settings card links it
  // directly; the screen itself is owner-only). Only this one file is
  // served from docs/ — the guides stay out of the HTTP surface.
  if (method === 'GET' && pathname === '/docs/templates/import-template.xlsx') {
    const file = path.join(DOCS_DIR, 'templates', 'import-template.xlsx');
    if (!file.startsWith(DOCS_DIR)) { sendError(res, 403, 'FORBIDDEN', 'ممنوع.', 'Forbidden.'); return; }
    if (serveFile(res, file)) return;
    sendError(res, 404, 'NOT_FOUND', 'نموذج الاستيراد غير موجود.', 'Import template not found.');
    return;
  }

  // ---- health (no auth)
  if (pathname === '/api/health') {
    sendJson(res, 200, {
      ok: true, app: 'Print Calc Pro', version: VERSION,
      revision: db ? db.getRevision() : 0, db: 'sqlite',
      schemaVersion: SCHEMA_VERSION, pid: process.pid, port: PORT,
      // Phase 7: support WhatsApp number, single source of truth
      // shared/vendor.config.json (empty string until Mohamed sets it).
      supportWhatsApp: VENDOR_CONFIG.supportWhatsApp,
      // App lock (Phase 3): true while the server is locked — the
      // client shows the unlock screen instead of auto-logging in.
      appLock: appLocked,
      // Set when the server auto-restored a corrupt database at
      // startup; the app shows it to the owner (plain Arabic) until
      // he acknowledges it via POST /api/db-notice/ack.
      dbRestored: readDbRestoredNotice(DATA_DIR),
    });
    return;
  }

  // ---- first run (no auth): is this a brand-new database, and if so
  // create its owner. Phase 3: a fresh DB seeds NO accounts — there is
  // no admin/admin123 any more. The owner is created here, once, with
  // a password only he knows; the server generates a 12-digit recovery
  // code, stores ONLY its SHA-256 hash, and returns the code ONCE in
  // this response. The internal username stays `admin` so every
  // existing login flow keeps working unchanged.
  if (pathname === '/api/first-run' && method === 'GET') {
    const count = db.get('SELECT COUNT(*) c FROM accounts').c;
    sendJson(res, 200, { ok: true, firstRun: count === 0 });
    return;
  }
  if (pathname === '/api/first-run/owner' && method === 'POST') {
    const existing = db.get('SELECT COUNT(*) c FROM accounts').c;
    if (existing > 0) {
      sendError(res, 409, 'CONFLICT', 'يوجد مالك بالفعل.', 'An owner already exists.');
      return;
    }
    let body;
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    let username = typeof body.username === 'string' ? body.username.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const shopName = typeof body.shopName === 'string' ? body.shopName.trim() : '';
    const backupPath = typeof body.backupPath === 'string' ? body.backupPath.trim() : '';
    if (!displayName) {
      sendError(res, 400, 'VALIDATION', 'اسم صاحب المطبعة مطلوب.', 'displayName is required.');
      return;
    }
    if (!username) username = 'admin'; // old clients that do not send a username
    if (!/^[\p{L}\p{N}._-]{3,30}$/u.test(username)) {
      sendError(res, 400, 'VALIDATION', 'اسم المستخدم من 3 لـ 30 حرف أو رقم، من غير مسافات.', 'Username must be 3-30 letters or digits, no spaces.');
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      sendError(res, 400, 'VALIDATION', 'الإيميل مش مكتوب صح.', 'The email address is not valid.');
      return;
    }
    if (password.length < 8) {
      sendError(res, 400, 'VALIDATION', 'كلمة السر 8 أحرف على الأقل.', 'Password must be at least 8 characters.');
      return;
    }
    const recoveryCode = generateRecoveryCode();
    const pw = hashPassword(password);
    const accId = newId();
    db.run(
      'INSERT INTO accounts (id, username, display_name, role, salt, password_hash, must_change_password, disabled, created_at, updated_at, version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      accId, username, displayName.slice(0, 100), 'owner', pw.salt, pw.hash, 0, 0, nowIso(), nowIso(), 1
    );
    db.setMeta('recovery_code_hash', recoveryCodeHash(recoveryCode));
    db.setMeta('recovery_code_set_at', nowIso());
    if (email) db.setMeta('owner_email', email.toLowerCase());
    try {
      const st = clone(getSettings());
      if (shopName) st.shopName = shopName.slice(0, 120);
      if (email) st.ownerEmail = email;
      if (backupPath) {
        try {
          fs.mkdirSync(backupPath, { recursive: true });
          if (fs.statSync(backupPath).isDirectory()) st.externalBackupPath = backupPath;
        } catch (e) { /* the owner can set the folder later from Settings */ }
      }
      saveSettings(st);
    } catch (e) { /* settings are best-effort here */ }
    audit(username, 'first-run-owner-create', 'accounts', accId, displayName);
    mutationApplied();
    const ownerAccount = db.getAccountByUsername(username);
    const sess = createSession(ownerAccount, req, { remembered: false });
    sendJson(res, 201, {
      ok: true, recoveryCode, revision: db.getRevision(),
      token: sess.token, expiresAt: sess.expiresAt, edition: effectiveEdition(),
      user: { id: ownerAccount.id, username: ownerAccount.username, displayName: ownerAccount.displayName || '', role: ownerAccount.role, mustChangePassword: false },
    });
    return;
  }

  // ---- password recovery with the recovery code (no auth).
  // POST /api/auth/recover { username, recoveryCode, newPassword }.
  // A wrong code (or an unknown username, or no code set at all) all
  // return the same generic 403, so the response never reveals
  // whether the username exists. The code stays valid until the owner
  // changes it (POST /api/setup/recovery-code). Rate limit: 5 failed
  // attempts per IP per 15 minutes -> 429.
  if (pathname === '/api/auth/recover' && method === 'POST') {
    const ip = clientIp(req);
    if (recoverBlocked(ip)) {
      audit('system', 'recover-rate-limited', 'accounts', '', 'ip=' + ip);
      sendError(res, 429, 'RATE_LIMITED',
        'محاولات استعادة كثيرة. حاول بعد بضع دقائق.', 'Too many failed recovery attempts. Try again in a few minutes.');
      return;
    }
    let body;
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const recoveryCode = typeof body.recoveryCode === 'string' ? body.recoveryCode : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (newPassword.length < 8) {
      sendError(res, 400, 'VALIDATION', 'كلمة السر الجديدة 8 أحرف على الأقل.', 'New password must be at least 8 characters.');
      return;
    }
    let account = db.getAccountByUsername(username);
    if (!account && username.indexOf('@') > 0) {
      const ownerEmail = String(db.getMeta('owner_email') || '').toLowerCase();
      if (ownerEmail && ownerEmail === username.toLowerCase()) {
        account = db.get("SELECT username FROM accounts WHERE role='owner' ORDER BY created_at LIMIT 1");
        account = account ? db.getAccountByUsername(account.username) : null;
      }
    }
    if (!account || !recoveryCodeMatches(recoveryCode)) {
      recoverFailed(ip);
      audit('system', 'recover-failed', 'accounts', '', 'username=' + username);
      sendError(res, 403, 'FORBIDDEN', 'كود الاستعادة غير صحيح.', 'Recovery code is not correct.');
      return;
    }
    recoverAttempts.delete(ip);
    const pw = hashPassword(newPassword);
    db.run(
      'UPDATE accounts SET salt=?, password_hash=?, must_change_password=0, updated_at=?, version=version+1 WHERE id=?',
      pw.salt, pw.hash, nowIso(), account.id
    );
    audit(account.username, 'recover-reset-password', 'accounts', account.id, '');
    invalidateSessionsFor(account.username, null);
    mutationApplied();
    sendJson(res, 200, { ok: true, revision: db.getRevision() });
    return;
  }

  // ---- vendor reset code (no auth). POST /api/auth/vendor-reset
  // { deviceCode, resetCode, newPassword }. The resetCode is verified
  // with the vendor PUBLIC key only (see verifyVendorResetCode and
  // vendor-docs/VENDOR-RESET-CODE.md). Any failure — bad signature, wrong
  // device, expired, wrong purpose — returns the same generic 403.
  // On success the OWNER's password is reset (the 'admin' owner
  // account, or the first owner account if 'admin' was renamed away).
  if (pathname === '/api/auth/vendor-reset' && method === 'POST') {
    let body;
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
    const deviceCode = typeof body.deviceCode === 'string' ? body.deviceCode.trim() : '';
    const resetCode = typeof body.resetCode === 'string' ? body.resetCode.trim() : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (newPassword.length < 8) {
      sendError(res, 400, 'VALIDATION', 'كلمة السر الجديدة 8 أحرف على الأقل.', 'New password must be at least 8 characters.');
      return;
    }
    const check = verifyVendorResetCode(resetCode, deviceCode, loadVendorPublicKeyX());
    const deviceOk = deviceCode && deviceCode === db.getMeta('device_id');
    if (!check.ok || !deviceOk) {
      audit('system', 'vendor-reset-failed', 'accounts', '',
        'reason=' + (check.ok ? 'wrong-device' : check.error));
      sendError(res, 403, 'FORBIDDEN', 'كود إعادة التعيين غير صحيح.', 'Reset code is not correct.');
      return;
    }
    const owners = db.listAccounts().filter(a => a.role === 'owner' && !a.disabled);
    const ownerAcc = owners.find(a => a.username === 'admin') || owners[0] || null;
    if (!ownerAcc) {
      audit('system', 'vendor-reset-failed', 'accounts', '', 'reason=no-owner-account');
      sendError(res, 403, 'FORBIDDEN', 'كود إعادة التعيين غير صحيح.', 'Reset code is not correct.');
      return;
    }
    const pw = hashPassword(newPassword);
    db.run(
      'UPDATE accounts SET salt=?, password_hash=?, must_change_password=0, updated_at=?, version=version+1 WHERE id=?',
      pw.salt, pw.hash, nowIso(), ownerAcc.id
    );
    audit(ownerAcc.username, 'vendor-reset-password', 'accounts', ownerAcc.id, '');
    invalidateSessionsFor(ownerAcc.username, null);
    mutationApplied();
    sendJson(res, 200, { ok: true, revision: db.getRevision() });
    return;
  }

  // ---- app-lock unlock (no auth). POST /api/auth/unlock { password }.
  // Verifies an OWNER password and returns a server-run-scoped unlock
  // token (in-memory only, cleared on restart). The token goes in the
  // X-App-Unlock header; it does NOT lift the lock globally — see the
  // app-lock note above. 400 when the lock is not enabled at all.
  if (pathname === '/api/auth/unlock' && method === 'POST') {
    if (!appLocked) {
      sendError(res, 400, 'APP_LOCK_DISABLED', 'قفل التطبيق غير مفعّل.', 'App lock is not enabled.');
      return;
    }
    let body;
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
    const password = typeof body.password === 'string' ? body.password : '';
    const owners = db.listAccounts().filter(a => a.role === 'owner' && !a.disabled);
    const match = owners.find(a => verifyPassword(a, password));
    if (!match) {
      audit('system', 'app-unlock-failed', 'accounts', '', '');
      sendError(res, 401, 'UNAUTHORIZED', 'كلمة السر غير صحيحة.', 'Wrong password.');
      return;
    }
    const token = crypto.randomBytes(32).toString('hex');
    unlockTokens.set(token, { username: match.username, accountId: match.id });
    lockEpoch += 1; // sessions created from now on carry the new epoch
    audit(match.username, 'app-unlock', 'accounts', match.id, '');
    sendJson(res, 200, { ok: true, token, username: match.username });
    return;
  }

  if (!pathname.startsWith('/api/')) {
    sendError(res, 404, 'NOT_FOUND', 'غير موجود.', 'Not found.');
    return;
  }

  // ---- auth: login (no session yet). Both /api/login and /api/auth/login.
  if ((pathname === '/api/login' || pathname === '/api/auth/login') && method === 'POST') {
    // App lock: no fresh login while locked, unless the caller proves
    // the owner password was entered this run (X-App-Unlock header).
    // The way in is POST /api/auth/unlock first.
    if (appLocked && !unlockTokenFromHeader(req)) {
      sendError(res, 401, 'APP_LOCKED', 'التطبيق مقفل. أدخل كلمة سر المالك لفتحه.', 'The app is locked. Enter the owner password to unlock it.');
      return;
    }
    const ip = clientIp(req);
    if (loginBlocked(ip)) {
      audit('system', 'login-rate-limited', 'accounts', '', 'ip=' + ip);
      sendError(res, 429, 'RATE_LIMITED',
        'محاولات دخول كثيرة. حاول بعد بضع دقائق.', 'Too many failed login attempts. Try again in a few minutes.');
      return;
    }
    let body;
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const account = db.getAccountByUsername(username);
    const ok = account && !account.disabled && verifyPassword(account, password);
    if (!ok) {
      const attempts = loginFailed(ip);
      audit('system', 'login-failed', 'accounts', '',
        'username=' + username + ' attempts=' + attempts + (account && account.disabled ? ' disabled-account' : ''));
      sendError(res, 401, 'UNAUTHORIZED', 'اسم المستخدم أو كلمة السر غير صحيحة.', 'Wrong username or password.');
      return;
    }
    loginAttempts.delete(ip);
    // "Remember this device": a 30-day session that survives a PC
    // restart, for the owner's own phone only (staff keep 12-hour
    // sessions). The token is stored only in that device's browser —
    // never in a link or QR — and dies on logout / password change.
    const wantRemember = body.rememberMe === true;
    const remembered = wantRemember && account.role === 'owner';
    const sess = createSession(account, req, { remembered });
    audit(account.username, 'login', 'accounts', account.id, remembered ? 'remembered-device' : '');
    sendJson(res, 200, {
      ok: true, token: sess.token, expiresAt: sess.expiresAt,
      remembered: sess.remembered,
      // Phase 5 (Worker 4): edition word only, for staff menu hiding.
      edition: effectiveEdition(),
      user: {
        id: account.id, username: account.username,
        displayName: account.displayName || '', role: account.role,
        mustChangePassword: !!account.mustChangePassword,
      },
    });
    return;
  }

  // ---- everything below needs a session
  // SSE note: EventSource cannot set an Authorization header, so
  // /api/events also accepts ?token= — this one endpoint only; every
  // other endpoint requires the Bearer header.
  let sessionToken = null;
  if (pathname === '/api/events' && !(req.headers['authorization'] || '').startsWith('Bearer ')) {
    sessionToken = u.searchParams.get('token');
  }
  let user = verifySession(req, sessionToken);
  // ---- app-lock gate (Phase 3). While locked, a request passes only
  // with (a) a valid X-App-Unlock token — which alone authorises as
  // the owner who unlocked — or (b) a session created after the latest
  // unlock (its lockEpoch equals the current one). A remembered
  // session restored from SQLite always has epoch 0 and is refused.
  if (appLocked) {
    const unlock = unlockTokenFromHeader(req);
    if (unlock) {
      if (!user) {
        const acc = db.getAccountById(unlock.accountId);
        if (!acc || acc.disabled) {
          sendError(res, 401, 'UNAUTHORIZED', 'سجّل الدخول أولاً.', 'Login required.');
          return;
        }
        user = {
          token: null, username: acc.username, role: acc.role,
          displayName: acc.displayName || acc.username,
          accountId: acc.id, mustChangePassword: !!acc.mustChangePassword,
          expiresAt: Date.now() + SESSION_TTL_MS, remembered: false,
          createdAt: Date.now(), lockEpoch,
          viaUnlockToken: true,
        };
      }
    } else if (!user || user.lockEpoch !== lockEpoch) {
      sendError(res, 401, 'APP_LOCKED', 'التطبيق مقفل. أدخل كلمة سر المالك لفتحه.', 'The app is locked. Enter the owner password to unlock it.');
      return;
    }
  }
  if (!user) {
    sendError(res, 401, 'UNAUTHORIZED', 'سجّل الدخول أولاً.', 'Login required.');
    return;
  }

  // Forced password change: a user flagged mustChangePassword may only
  // call the password-change, me and logout endpoints until it is done.
  const PASSWORD_CHANGE_ALLOWLIST = new Set([
    '/api/auth/change-password', '/api/change-password',
    '/api/auth/me', '/api/me', '/api/auth/logout', '/api/logout',
  ]);
  if (user.mustChangePassword && !PASSWORD_CHANGE_ALLOWLIST.has(pathname)) {
    sendError(res, 403, 'PASSWORD_CHANGE_REQUIRED',
      'يجب تغيير كلمة السر الافتراضية أولاً.', 'You must change the default password first.');
    return;
  }

  // License read-only gate (server-side): when the stored license is
  // expired beyond the 14-day grace, or the trial has ended, ALL write
  // operations are refused with 403 LICENSE_EXPIRED_READ_ONLY. Reads
  // keep working, and so do license activation (the way out of
  // read-only), export via backup, and auth housekeeping
  // (logout / password change).
  const WRITE_METHODS = new Set(['POST', 'PUT', 'DELETE', 'PATCH']);
  const LICENSE_WRITE_ALLOWLIST = new Set([
    '/api/license/activate', // the way out of read-only — never blocked
    '/api/backup', // export must still work
    '/api/logout', '/api/auth/logout',
    '/api/change-password', '/api/auth/change-password',
    '/api/remote/stop', // killing remote access must always be possible
    '/api/remote/ack', // acknowledging a changed link is not a data write
    '/api/remote/devices/revoke', // revoking a lost phone must always be possible
  ]);
  if (WRITE_METHODS.has(method) && !LICENSE_WRITE_ALLOWLIST.has(pathname)) {
    const gate = licenseWriteBlocked();
    if (gate.blocked) {
      audit(user.username, 'license-read-only-blocked', 'settings', 'license', gate.reason);
      licenseReadOnlyError(res, gate.reason);
      return;
    }
  }

  // ---- SSE live sync (token via Authorization header; EventSource
  // clients that cannot set headers may pass ?token= — SSE only).
  if (pathname === '/api/events' && method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache', Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    res.write(': connected\n\n');
    res.write('data: ' + JSON.stringify({ type: 'hello', revision: db.getRevision(), at: nowIso() }) + '\n\n');
    sseClients.add(res);
    const hb = setInterval(() => { try { res.write(': heartbeat\n\n'); } catch { /* closed */ } }, 25000);
    req.on('close', () => { clearInterval(hb); sseClients.delete(res); });
    return;
  }

  // ---- auth helpers (both /api/* and /api/auth/* spellings)
  if ((pathname === '/api/me' || pathname === '/api/auth/me') && method === 'GET') {
    // `setup` is the role-safe first-run state (audit §8.2): every role
    // may read whether the owner's setup is done, so a salesperson's
    // client never has to guess from a 403 on /api/settings. The full
    // settings document stays owner-only.
    const s = getSettings();
    sendJson(res, 200, {
      ok: true,
      user: {
        id: user.accountId, username: user.username,
        displayName: user.displayName, role: user.role,
        mustChangePassword: user.mustChangePassword,
      },
      setup: {
        setupDone: !!s.setupDone,
        setupSkipped: !!s.setupSkipped,
        setupStep: typeof s.setupStep === 'number' ? s.setupStep : 0,
      },
      // Phase 5 (Worker 4): the edition word ONLY ('basic'/'pro') — no
      // licence details — so staff clients can hide/lock Pro screens
      // in their menus instead of showing them and hitting 403s.
      // The server stays the enforcer; this is display only.
      edition: effectiveEdition(),
      revision: db.getRevision(),
    });
    return;
  }
  // Role-safe setup status (Phase 1): readable by ALL authenticated
  // roles — the setup modal is owner-only, and non-owner clients use
  // this to learn that setup is done instead of 403ing on /api/settings.
  if (pathname === '/api/setup-status' && method === 'GET') {
    const s = getSettings();
    sendJson(res, 200, {
      ok: true,
      setupDone: !!s.setupDone,
      setupSkipped: !!s.setupSkipped,
      setupStep: typeof s.setupStep === 'number' ? s.setupStep : 0,
      // v3.2: the sales menu (names, sizes, paper/finishing ids, fixed selling prices) is
      // readable by every role; it holds no costs.
      catalog: s.catalog || null,
      // Phase 5 (Worker 4): edition word only, for staff menu hiding
      // (see /api/me above) — no licence details leave the server.
      edition: effectiveEdition(),
      revision: db.getRevision(),
    });
    return;
  }
  // Self-service profile: any logged-in user may change ONLY their own
  // display name (the name shown in the app). Role, username, password
  // and disabled state can never be changed through this endpoint.
  if ((pathname === '/api/me' || pathname === '/api/auth/me') && method === 'PUT') {
    let body;
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
    const account = db.getAccountByUsername(user.username);
    if (!account) { sendError(res, 404, 'NOT_FOUND', 'الحساب غير موجود.', 'Account not found.'); return; }
    if (typeof body.displayName !== 'string') {
      sendError(res, 400, 'VALIDATION', 'الاسم المعروض مطلوب.', 'displayName is required.');
      return;
    }
    const displayName = body.displayName.trim().slice(0, 100);
    db.run(
      'UPDATE accounts SET display_name=?, updated_at=?, version=version+1 WHERE id=?',
      displayName, nowIso(), account.id
    );
    audit(user.username, 'update-profile', 'accounts', account.id, displayName);
    mutationApplied();
    sendJson(res, 200, {
      ok: true,
      user: {
        id: account.id, username: account.username,
        displayName: displayName || account.username, role: account.role,
        mustChangePassword: !!account.mustChangePassword,
      },
      revision: db.getRevision(),
    });
    return;
  }
  if ((pathname === '/api/logout' || pathname === '/api/auth/logout') && method === 'POST') {
    if (user.token) {
      sessions.delete(user.token);
      deleteRememberedSession(user.token); // a remembered phone is forgotten too
    }
    sendJson(res, 200, { ok: true });
    return;
  }
  if ((pathname === '/api/change-password' || pathname === '/api/auth/change-password') && method === 'POST') {
    let body;
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
    const account = db.getAccountByUsername(user.username);
    if (!account) { sendError(res, 404, 'NOT_FOUND', 'الحساب غير موجود.', 'Account not found.'); return; }
    const current = typeof body.currentPassword === 'string' ? body.currentPassword
      : (typeof body.oldPassword === 'string' ? body.oldPassword : '');
    const next = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (!verifyPassword(account, current)) {
      audit(user.username, 'change-password-failed', 'accounts', account.id, 'wrong-current-password');
      sendError(res, 401, 'UNAUTHORIZED', 'كلمة السر الحالية غير صحيحة.', 'Current password is wrong.');
      return;
    }
    if (next.length < 8) {
      sendError(res, 400, 'VALIDATION', 'كلمة السر الجديدة 8 أحرف على الأقل.', 'New password must be at least 8 characters.');
      return;
    }
    const pw = hashPassword(next);
    db.run(
      'UPDATE accounts SET salt=?, password_hash=?, must_change_password=0, updated_at=?, version=version+1 WHERE id=?',
      pw.salt, pw.hash, nowIso(), account.id
    );
    audit(user.username, 'change-password', 'accounts', account.id, '');
    invalidateSessionsFor(user.username, user.token);
    mutationApplied();
    sendJson(res, 200, { ok: true, mustChangePassword: false });
    return;
  }

  // ---- accounts (owner only). /api/users is a read-only owner alias.
  if (pathname === '/api/users' && method === 'GET') {
    if (user.role !== 'owner') { deny(res, user, 'list-users', 'accounts'); return; }
    sendJson(res, 200, { ok: true, items: db.listAccounts().map(publicAccount), total: db.listAccounts().length, revision: db.getRevision() });
    return;
  }
  if (pathname === '/api/accounts') {
    if (user.role !== 'owner') { deny(res, user, method === 'GET' ? 'list-accounts' : 'create-account', 'accounts'); return; }
    if (method === 'GET') {
      const items = db.listAccounts().map(publicAccount);
      sendJson(res, 200, { ok: true, items, total: items.length, revision: db.getRevision() });
      return;
    }
    if (method === 'POST') {
      let body;
      try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
      const username = typeof body.username === 'string' ? body.username.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const role = typeof body.role === 'string' ? body.role : '';
      if (!username || password.length < 8 || !ROLES.includes(role)) {
        sendError(res, 400, 'VALIDATION',
          'اسم المستخدم وكلمة سر (8 أحرف على الأقل) ودور صحيح مطلوبون.',
          'username, password (min 8 chars) and a valid role are required.');
        return;
      }
      if (db.getAccountByUsername(username)) {
        sendError(res, 409, 'CONFLICT', 'اسم المستخدم موجود بالفعل.', 'Username already exists.');
        return;
      }
      // Phase 4 — account cap from the license: maxUsers > 0 caps the
      // total accounts (the owner counts as 1); Basic caps at 1 unless
      // the payload says otherwise. Trial / unlimited Pro: no cap.
      const userLimit = editionMaxUsers();
      if (userLimit > 0 && db.listAccounts().length >= userLimit) {
        sendError(res, 403, 'EDITION_MAX_USERS', EDITION_MAX_USERS_MESSAGE_AR, EDITION_MAX_USERS_MESSAGE_EN);
        return;
      }
      const key = idempotencyKey(req, body);
      if (key) {
        const prev = db.getIdempotent(key);
        if (prev) { sendJson(res, 200, prev.body); return; }
      }
      const pw = hashPassword(password);
      const acc = {
        id: newId(), username,
        displayName: typeof body.displayName === 'string' ? body.displayName : '',
        role, salt: pw.salt, passwordHash: pw.hash,
        mustChangePassword: body.mustChangePassword === false ? false : true,
        disabled: false, createdAt: nowIso(), updatedAt: nowIso(), version: 1,
      };
      db.run(
        'INSERT INTO accounts (id, username, display_name, role, salt, password_hash, must_change_password, disabled, created_at, updated_at, version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        acc.id, acc.username, acc.displayName, acc.role, acc.salt, acc.passwordHash,
        acc.mustChangePassword ? 1 : 0, 0, acc.createdAt, acc.updatedAt, 1
      );
      audit(user.username, 'create', 'accounts', acc.id, username + ' (' + role + ')');
      mutationApplied();
      const out = { ok: true, item: publicAccount(acc), revision: db.getRevision() };
      if (key) db.storeIdempotent(key, 201, out);
      sendJson(res, 201, out);
      return;
    }
    sendError(res, 405, 'METHOD_NOT_ALLOWED', 'طريقة غير مسموحة.', 'Method not allowed.');
    return;
  }
  const accMatch = pathname.match(/^\/api\/accounts\/([^/]+)$/);
  if (accMatch) {
    if (user.role !== 'owner') { deny(res, user, 'manage-account', 'accounts'); return; }
    const acc = db.getAccountById(accMatch[1]);
    if (!acc) { sendError(res, 404, 'NOT_FOUND', 'الحساب غير موجود.', 'Account not found.'); return; }
    if (method === 'GET') { sendJson(res, 200, { ok: true, item: publicAccount(acc), revision: db.getRevision() }); return; }
    if (method === 'PUT') {
      let body;
      try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
      if (typeof body.baseVersion !== 'number' || body.baseVersion !== acc.version) {
        sendJson(res, 409, {
          ok: false,
          error: { code: 'CONFLICT', messageAr: 'تغيّر السجل من شخص آخر. أعد التحميل وحاول مجدداً.', messageEn: 'Record changed by someone else. Reload and try again.', message: 'Record changed by someone else. Reload and try again.' },
          current: publicAccount(acc),
        });
        return;
      }
      const updates = {};
      if (typeof body.displayName === 'string') updates.display_name = body.displayName;
      if (typeof body.disabled === 'boolean') updates.disabled = body.disabled ? 1 : 0;
      if (typeof body.mustChangePassword === 'boolean') updates.must_change_password = body.mustChangePassword ? 1 : 0;
      if (typeof body.role === 'string' && ROLES.includes(body.role)) {
        if (acc.username === user.username && body.role !== 'owner') {
          sendError(res, 400, 'VALIDATION', 'لا يمكنك إزالة دور المالك عن نفسك.', 'You cannot remove your own owner role.');
          return;
        }
        if (acc.role === 'owner' && body.role !== 'owner' &&
          db.listAccounts().filter(a => a.role === 'owner').length <= 1) {
          sendError(res, 400, 'VALIDATION', 'لا يمكن تخفيض آخر حساب مالك.', 'The last owner account cannot be demoted.');
          return;
        }
        updates.role = body.role;
      }
      if (typeof body.newPassword === 'string' && body.newPassword) {
        if (body.newPassword.length < 8) {
          sendError(res, 400, 'VALIDATION', 'كلمة السر الجديدة 8 أحرف على الأقل.', 'New password must be at least 8 characters.');
          return;
        }
        const pw = hashPassword(body.newPassword);
        updates.salt = pw.salt; updates.password_hash = pw.hash;
        updates.must_change_password = 0;
      }
      if (acc.username === user.username && updates.disabled === 1) {
        sendError(res, 400, 'VALIDATION', 'لا يمكنك تعطيل حسابك.', 'You cannot disable your own account.');
        return;
      }
      const sets = Object.keys(updates).map(k => k + '=?').join(', ');
      if (sets) {
        db.run('UPDATE accounts SET ' + sets + ', updated_at=?, version=version+1 WHERE id=?',
          ...Object.values(updates), nowIso(), acc.id);
      }
      if (updates.disabled === 1) invalidateSessionsFor(acc.username, null);
      audit(user.username, 'update', 'accounts', acc.id, acc.username);
      mutationApplied();
      sendJson(res, 200, { ok: true, item: publicAccount(db.getAccountById(acc.id)), revision: db.getRevision() });
      return;
    }
    if (method === 'DELETE') {
      if (acc.username === user.username) {
        sendError(res, 400, 'VALIDATION', 'لا يمكنك حذف حسابك.', 'You cannot delete your own account.');
        return;
      }
      if (acc.role === 'owner' && db.listAccounts().filter(a => a.role === 'owner').length <= 1) {
        sendError(res, 400, 'VALIDATION', 'لا يمكن حذف آخر حساب مالك.', 'The last owner account cannot be deleted.');
        return;
      }
      db.run('DELETE FROM accounts WHERE id=?', acc.id);
      invalidateSessionsFor(acc.username, null);
      audit(user.username, 'delete', 'accounts', acc.id, acc.username);
      mutationApplied();
      sendJson(res, 200, { ok: true, revision: db.getRevision() });
      return;
    }
    sendError(res, 405, 'METHOD_NOT_ALLOWED', 'طريقة غير مسموحة.', 'Method not allowed.');
    return;
  }

  // ---- LAN sharing (owner only): "run on other devices" screen.
  // GET /api/lan: sharing state, this PC's network address + QR target,
  // and the devices currently connected. POST /api/lan/start|stop flips
  // sharing with one click (v3.0.0: a true rebind — 127.0.0.1 while
  // sharing is off, 0.0.0.0 while it is on). Other PCs need nothing
  // installed — they open the address in a browser.
  if (pathname === '/api/lan' && method === 'GET') {
    if (user.role !== 'owner') { deny(res, user, 'read-lan', 'settings'); return; }
    sendJson(res, 200, lanInfo(user.token));
    return;
  }
  if ((pathname === '/api/lan/start' || pathname === '/api/lan/stop') && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'manage-lan', 'settings'); return; }
    const want = pathname === '/api/lan/start';
    audit(user.username, want ? 'lan-start' : 'lan-stop', 'settings', 'lan', '');
    setLanSharing(want);
    sendJson(res, 200, lanInfo(user.token));
    return;
  }

  // ---- remote access from outside the shop (v2.0.3, owner only).
  // Built-in: the server spawns the tunnel binary, which prints a
  // public https link; the app shows it + a QR on the "run on other
  // devices" screen. The link/QR NEVER carries a login or token —
  // the phone still logs in with the owner's account, and may be
  // remembered on that phone for 30 days (see login).
  // v3.0.0: the binary ships in the separate remote-access add-on,
  // so the status also reports addonInstalled (file-existence check;
  // the binary is never executed for detection).
  if (pathname === '/api/remote' && method === 'GET') {
    if (user.role !== 'owner') { deny(res, user, 'read-remote', 'settings'); return; }
    const st = remote ? remote.status() : { enabled: false, running: false, url: null, urlChanged: false, error: null, startedAt: null };
    sendJson(res, 200, Object.assign({ ok: true }, st, { addonInstalled: fs.existsSync(CLOUDFLARED_PATH), devices: listDevices(user.token) }));
    return;
  }
  if (pathname === '/api/remote/start' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'manage-remote', 'settings'); return; }
    audit(user.username, 'remote-start', 'settings', 'remote', '');
    const st = remote ? await remote.enable() : { enabled: false, running: false, url: null, urlChanged: false, error: 'unavailable', startedAt: null };
    sendJson(res, 200, Object.assign({ ok: true }, st, { devices: listDevices(user.token) }));
    return;
  }
  if (pathname === '/api/remote/stop' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'manage-remote', 'settings'); return; }
    audit(user.username, 'remote-stop', 'settings', 'remote', '');
    const st = remote ? await remote.disable() : { enabled: false, running: false, url: null, urlChanged: false, error: null, startedAt: null };
    sendJson(res, 200, Object.assign({ ok: true }, st, { devices: listDevices(user.token) }));
    return;
  }
  // The owner saw the current link (e.g. opened the remote screen
  // after it changed) — stop showing the "link changed" notice.
  if (pathname === '/api/remote/ack' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'manage-remote', 'settings'); return; }
    const st = remote ? remote.acknowledgeUrl() : { enabled: false, running: false, url: null, urlChanged: false, error: null, startedAt: null };
    sendJson(res, 200, Object.assign({ ok: true }, st));
    return;
  }
  // Revoke ONE remembered device (e.g. a lost phone) without changing
  // the password. Body: { id } — the remembered_sessions row id.
  if (pathname === '/api/remote/devices/revoke' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'revoke-device', 'settings'); return; }
    let body;
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
    const id = typeof body.id === 'string' ? body.id : '';
    if (!id) { sendError(res, 400, 'VALIDATION', 'معرّف الجهاز مطلوب.', 'Device id is required.'); return; }
    const row = db.get('SELECT * FROM remembered_sessions WHERE id=?', id);
    if (!row) { sendError(res, 404, 'NOT_FOUND', 'الجهاز غير موجود.', 'Device not found.'); return; }
    db.run('DELETE FROM remembered_sessions WHERE id=?', id);
    // Drop the live session too, if that device is connected right now.
    for (const [token, sess] of [...sessions]) {
      if (sess.remembered && sess.username === row.username) {
        // Only the token whose hash matches is this device's session;
        // other remembered sessions of the same user stay alive.
        if (rememberedTokenHash(token) === row.token_hash) sessions.delete(token);
      }
    }
    audit(user.username, 'revoke-device', 'settings', 'remote', row.username + ' (' + (row.device_label || 'device') + ')');
    sendJson(res, 200, { ok: true, devices: listDevices(user.token) });
    return;
  }

  // ---- license (owner only)
  if (pathname === '/api/license' && method === 'GET') {
    if (user.role !== 'owner') { deny(res, user, 'read-license', 'settings'); return; }
    sendJson(res, 200, Object.assign({ ok: true }, licenseStatus(), { revision: db.getRevision() }));
    return;
  }
  if (pathname === '/api/license/activate' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'activate-license', 'settings'); return; }
    let body;
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
    const key = typeof body.key === 'string' ? body.key.trim() : '';
    const check = verifyLicenseKey(key, db.getMeta('device_id'));
    if (!check.ok) {
      audit(user.username, 'license-activate-failed', 'settings', 'license', check.status);
      sendJson(res, 400, {
        ok: false,
        error: { code: 'LICENSE', messageAr: LICENSE_ERROR_AR[check.status] || 'المفتاح مش مكتوب صح — اتأكد إنك نسخته كامل من أوله لآخره وحاول تاني.', messageEn: LICENSE_ERROR_EN[check.status] || 'License key invalid.', message: LICENSE_ERROR_EN[check.status] || 'License key invalid.' },
        status: check.status,
      });
      return;
    }
    db.setMetaJson('license', { status: check.status, key, payload: check.payload, activatedAt: nowIso(), lastCheck: nowIso() });
    audit(user.username, 'license-activate', 'settings', 'license', check.payload.id || '');
    mutationApplied();
    sendJson(res, 200, Object.assign({ ok: true }, licenseStatus(), { revision: db.getRevision() }));
    return;
  }
  if (pathname === '/api/license/remove' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'remove-license', 'settings'); return; }
    db.setMetaJson('license', { status: 'trial', key: null, payload: null, activatedAt: null, lastCheck: nowIso() });
    audit(user.username, 'license-remove', 'settings', 'license', '');
    mutationApplied();
    sendJson(res, 200, Object.assign({ ok: true }, licenseStatus(), { revision: db.getRevision() }));
    return;
  }

  // ---- app lock toggle (owner only, Phase 3). POST /api/app-lock
  // { enabled, password }: enabling/disabling requires the OWNER's
  // current password in the body. Enabling locks the server at once
  // (in-memory sessions created before this moment stop passing the
  // gate); disabling clears the lock. The setting itself is stored in
  // the settings document (app_lock_enabled) so the server starts
  // locked on the next boot. It is deliberately NOT part of the
  // generic settings PUT allowlist — that endpoint takes no password.
  if (pathname === '/api/app-lock' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'manage-app-lock', 'settings'); return; }
    let body;
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
    const enabled = body.enabled;
    if (typeof enabled !== 'boolean') {
      sendError(res, 400, 'VALIDATION', 'enabled مطلوب (true أو false).', 'enabled (boolean) is required.');
      return;
    }
    const password = typeof body.password === 'string' ? body.password : '';
    const account = db.getAccountByUsername(user.username);
    if (!account || !verifyPassword(account, password)) {
      audit(user.username, 'app-lock-failed', 'settings', 'app-lock', 'wrong-password');
      sendError(res, 401, 'UNAUTHORIZED', 'كلمة السر الحالية غير صحيحة.', 'Current password is wrong.');
      return;
    }
    const settings = getSettings();
    settings.app_lock_enabled = enabled;
    saveSettings(settings);
    if (enabled) {
      appLocked = true;
      lockEpoch += 1; // pre-existing sessions stop passing the gate
    } else {
      appLocked = false;
    }
    audit(user.username, enabled ? 'app-lock-enable' : 'app-lock-disable', 'settings', 'app-lock', '');
    mutationApplied();
    sendJson(res, 200, { ok: true, enabled, appLock: appLocked, revision: db.getRevision() });
    return;
  }

  // ---- backup / restore (owner only)
  if (pathname === '/api/backup' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'backup', 'settings'); return; }
    let info;
    try { info = doBackup('manual'); }
    catch (e) { sendError(res, 500, 'INTERNAL', 'فشل إنشاء النسخة الاحتياطية.', 'Backup failed: ' + e.message); return; }
    audit(user.username, 'backup', 'settings', 'backup', info.name);
    sendJson(res, 200, { ok: true, backup: info, revision: db.getRevision() });
    return;
  }
  if (pathname === '/api/backups' && method === 'GET') {
    if (user.role !== 'owner') { deny(res, user, 'list-backups', 'settings'); return; }
    sendJson(res, 200, {
      ok: true,
      // Phase 4 fix-first: flag pre-owner backups (0 accounts) so the
      // restore list can warn loudly instead of offering them silently.
      items: listBackupFiles().map(f => {
        const accounts = countAccountsInBackup(f.path);
        return { name: f.name, at: new Date(f.mtime).toISOString(), accounts, preOwner: accounts === 0 };
      }),
      revision: db.getRevision(),
    });
    return;
  }
  // ---- backup status / settings / USB reminder / preview (owner only)
  if (pathname === '/api/backup/status' && method === 'GET') {
    if (user.role !== 'owner') { deny(res, user, 'read-backup-status', 'settings'); return; }
    sendJson(res, 200, backupStatusInfo());
    return;
  }
  if (pathname === '/api/backup/settings' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'backup-settings', 'settings'); return; }
    let body;
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
    const settings = getSettings();
    if (body.intervalHours !== undefined) {
      const h = Number(body.intervalHours);
      if (!Number.isFinite(h) || h < 1 || h > 168) {
        sendError(res, 400, 'VALIDATION', 'فترة النسخ الاحتياطي بين 1 و 168 ساعة.', 'intervalHours must be between 1 and 168.');
        return;
      }
      settings.backupIntervalHours = h;
    }
    if (body.externalPath !== undefined) {
      if (typeof body.externalPath !== 'string') {
        sendError(res, 400, 'VALIDATION', 'مسار النسخة الخارجية غير صحيح.', 'externalPath must be a string.');
        return;
      }
      settings.externalBackupPath = body.externalPath.trim();
    }
    saveSettings(settings);
    audit(user.username, 'backup-settings', 'settings', 'backup',
      'intervalHours=' + settings.backupIntervalHours + ' externalPath=' + (settings.externalBackupPath || ''));
    mutationApplied();
    sendJson(res, 200, {
      ok: true, intervalHours: settings.backupIntervalHours,
      externalPath: settings.externalBackupPath || '', revision: db.getRevision(),
    });
    return;
  }
  // The owner copied a backup to a USB / another drive — record the
  // ack so the weekly reminder stops nagging for 7 days.
  if (pathname === '/api/backup/usb-reminder/ack' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'ack-usb-reminder', 'settings'); return; }
    const ackAt = nowIso();
    db.setMeta('usb_reminder_ack_at', ackAt);
    audit(user.username, 'usb-reminder-ack', 'settings', 'backup', ackAt);
    sendJson(res, 200, { ok: true, ackAt, revision: db.getRevision() });
    return;
  }
  // Restore-with-preview: show what is inside a backup before the
  // owner confirms the restore. The existing restore endpoint (with
  // its pre-restore backup) is unchanged.
  if (pathname === '/api/backup/preview' && method === 'GET') {
    if (user.role !== 'owner') { deny(res, user, 'preview-backup', 'settings'); return; }
    const name = u.searchParams.get('file') || '';
    if (!/^backup-[0-9A-Za-z_-]+[.]sqlite$/.test(name)) {
      sendError(res, 400, 'VALIDATION', 'اسم ملف النسخة الاحتياطية غير صحيح.', 'A valid backup file name is required.');
      return;
    }
    const file = path.join(BACKUP_DIR, name);
    if (!file.startsWith(BACKUP_DIR) || !fs.existsSync(file)) {
      sendError(res, 404, 'NOT_FOUND', 'ملف النسخة الاحتياطية غير موجود.', 'Backup file not found.');
      return;
    }
    const preview = previewBackup(file);
    sendJson(res, 200, Object.assign({ ok: true, file: name }, preview, { revision: db.getRevision() }));
    return;
  }
  if (pathname === '/api/restore' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'restore', 'settings'); return; }
    let body;
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
    const name = typeof body.name === 'string' ? body.name
      : (typeof body.file === 'string' ? body.file : '');
    if (!/^backup-[0-9A-Za-z_-]+[.](sqlite|json)$/.test(name)) {
      sendError(res, 400, 'VALIDATION', 'اسم ملف النسخة الاحتياطية مطلوب.', 'A backup file name is required.');
      return;
    }
    if (body.confirm !== true) {
      sendError(res, 400, 'VALIDATION',
        'الاستعادة تستبدل قاعدة البيانات الحالية. أرسل confirm:true للتأكيد.',
        'Restore replaces the current database. Send confirm:true to confirm.');
      return;
    }
    const file = path.join(BACKUP_DIR, name);
    if (!file.startsWith(BACKUP_DIR) || !fs.existsSync(file)) {
      sendError(res, 404, 'NOT_FOUND', 'ملف النسخة الاحتياطية غير موجود.', 'Backup file not found.');
      return;
    }
    // Phase 4 fix-first: a pre-owner backup (0 accounts) wipes the
    // owner's account on restore. When the live DB HAS accounts, such
    // a restore needs an extra explicit confirmation
    // (confirmPreOwner:true) — a plain confirm:true is refused so the
    // owner cannot wipe his own account by accident. (When the live DB
    // itself has no accounts yet, there is nothing to lose.)
    if (name.endsWith('.sqlite') && body.confirmPreOwner !== true) {
      const backupAccounts = countAccountsInBackup(file);
      let liveAccounts = 0;
      try { liveAccounts = db.listAccounts().length; } catch { liveAccounts = 0; }
      if (backupAccounts === 0 && liveAccounts > 0) {
        sendError(res, 400, 'PRE_OWNER_BACKUP', PRE_OWNER_BACKUP_WARNING_AR + ' — للتأكيد أرسل confirmPreOwner:true مع confirm:true.',
          'Pre-owner backup (0 accounts); restoring it wipes the owner account. Send confirmPreOwner:true to confirm.');
        return;
      }
    }
    // Safety: back up the current DB before replacing it.
    let preRestore;
    try { preRestore = doBackup('pre-restore'); } catch (e) {
      sendError(res, 500, 'INTERNAL', 'فشل النسخ الاحتياطي قبل الاستعادة.', 'Pre-restore backup failed: ' + e.message);
      return;
    }
    try {
      if (name.endsWith('.sqlite')) {
        const check = validateSqliteBackup(file);
        if (!check.ok) {
          sendError(res, 400, 'VALIDATION', 'ملف النسخة الاحتياطية غير صالح: ' + check.error, 'Backup file is not valid: ' + check.error);
          return;
        }
        swapDatabaseFile(file);
      } else {
        // Legacy v1 JSON backup: migrate it into a temporary SQLite DB,
        // validate that, then swap it in.
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pcp-restore-'));
        try {
          fs.copyFileSync(file, path.join(tmpDir, 'db.json'));
          const tmpDb = openDatabase(tmpDir);
          const tmpSqlite = path.join(tmpDir, 'print-calc-pro.sqlite');
          const check = validateSqliteBackup(tmpSqlite);
          tmpDb.close();
          if (!check.ok) {
            sendError(res, 400, 'VALIDATION', 'ملف النسخة الاحتياطية غير صالح: ' + check.error, 'Backup file is not valid: ' + check.error);
            return;
          }
          swapDatabaseFile(tmpSqlite);
        } finally {
          try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
        }
      }
    } catch (e) {
      sendError(res, 500, 'INTERNAL', 'فشلت الاستعادة.', 'Restore failed: ' + e.message);
      return;
    }
    audit(user.username, 'restore', 'settings', 'backup', name + ' (pre-restore: ' + preRestore.name + ')');
    // Phase 5 (Worker 4): restore keeps EVERYTHING — Pro records are
    // never stripped or deleted, even in Basic. Report them against
    // the POST-restore edition (the restored DB's own licence) so the
    // UI can tell the owner in plain words that some restored items
    // need Pro to use.
    const restoredPro = countLiveProData();
    const restoredHasPro = hasProData(restoredPro);
    sendJson(res, 200, {
      ok: true, revision: db.getRevision(), preRestoreBackup: preRestore.name,
      proData: restoredPro, hasProData: restoredHasPro,
      proDataWarningAr: (effectiveEdition() === 'basic' && restoredHasPro) ? PRO_DATA_WARNING_AR : null,
    });
    return;
  }

  // ---- data import / export (owner only, Phase 3) ---------------------
  // POST /api/import — multipart/form-data, fields kind=excel|csv|pcp|json
  // + file (+ password for a .pcp file). Parsing lives in the pure
  // server/import-export.js module; this handler only applies the
  // parsed rows to the database. Rules, in plain words:
  //   - a row with a missing/invalid value is reported in `errors`
  //     (Arabic, sheet + row + reason) — never silently dropped,
  //     never filled in with a guessed value;
  //   - a paper/customer whose name already exists is skipped and
  //     reported (never overwritten silently);
  //   - a price row for a paper that does not exist (in the database
  //     or in the same file) is skipped and reported; a price for a
  //     date that already has a price replaces that date's price;
  //   - a price row whose unit differs from the paper's unit is
  //     skipped and reported (a ream price must never land on a
  //     sheet-priced paper);
  //   - settings, accounts, licences and quotes are NEVER imported.
  // Response: { ok, imported (number), importedByCollection
  // { papers, customers, priceLists }, skipped, errors[], revision }.
  // The client reads `imported` as a plain number and `errors` as
  // plain-Arabic strings (see ApiClient.importData).
  if (pathname === '/api/import' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'import', 'settings'); return; }
    let mp;
    try { mp = await readMultipart(req); }
    catch (e) {
      if (e && e.message === 'file-too-large') {
        sendError(res, 413, 'FILE_TOO_LARGE', 'الملف كبير جداً (الحد 10 ميجا).', 'File is too large (10 MB limit).');
      } else {
        sendError(res, 400, 'VALIDATION', 'تعذّرت قراءة الملف المرفوع.', 'Could not read the uploaded file.');
      }
      return;
    }
    const kind = (mp.fields.kind || '').trim().toLowerCase();
    if (kind !== 'excel' && kind !== 'csv' && kind !== 'pcp' && kind !== 'json') {
      sendError(res, 400, 'VALIDATION', 'نوع الاستيراد غير معروف — اختر Excel أو CSV أو PCP أو JSON.', 'Unknown import kind.');
      return;
    }
    const file = mp.files.file;
    if (!file || !file.data || file.data.length === 0) {
      sendError(res, 400, 'VALIDATION', 'اختار ملف الأول.', 'Choose a file first.');
      return;
    }
    let parsed;
    try {
      if (kind === 'excel') parsed = parseExcelBuffer(file.data);
      else if (kind === 'csv') parsed = parseCsvText(file.data.toString('utf8'));
      else if (kind === 'json') parsed = parseLegacyJson(file.data.toString('utf8'));
      else parsed = parseLegacyPcp(file.data, (mp.fields.password || '').trim());
    } catch (e) {
      sendError(res, 400, 'VALIDATION', (e && e.message) || 'تعذّرت قراءة الملف.', 'Could not read the file.');
      return;
    }
    const errors = Array.isArray(parsed.errors) ? parsed.errors.slice() : [];
    const counts = { papers: 0, customers: 0, priceLists: 0 };
    let skipped = 0;
    const normName = (s) => String(s == null ? '' : s).trim().toLowerCase();
    try {
      db.transaction(() => {
        const papersByName = new Map(db.listRecords('papers').map(p => [normName(p.name), p]));
        const customersByName = new Map(db.listRecords('customers').map(c => [normName(c.name), c]));
        for (const p of parsed.papers || []) {
          if (papersByName.has(normName(p.name))) {
            errors.push('ورق «' + p.name + '»: موجود بالفعل — متخطّي.');
            skipped++;
            continue;
          }
          const rec = {
            id: newId(), name: p.name, group: p.group || '', gsm: p.gsm || '',
            sizeCm: p.sizeCm || '',
            sheetsPerReam: (p.sheetsPerReam === null || p.sheetsPerReam === undefined) ? '' : p.sheetsPerReam,
            unit: p.unit || 'sheet', prices: [],
            version: 1, createdAt: nowIso(), updatedAt: nowIso(),
          };
          db.insertRecord('papers', rec);
          papersByName.set(normName(p.name), rec);
          counts.papers++;
        }
        for (const c of parsed.customers || []) {
          if (customersByName.has(normName(c.name))) {
            errors.push('عميل «' + c.name + '»: موجود بالفعل — متخطّي.');
            skipped++;
            continue;
          }
          const rec = {
            id: newId(), name: c.name, phone: c.phone || '', segment: c.segment || '',
            discountPct: (c.discountPct === null || c.discountPct === undefined) ? '' : String(c.discountPct),
            oldDebt: String(c.oldDebt || 0), notes: c.notes || '',
            version: 1, createdAt: nowIso(), updatedAt: nowIso(),
          };
          db.insertRecord('customers', rec);
          customersByName.set(normName(c.name), rec);
          counts.customers++;
        }
        for (const pl of parsed.priceLists || []) {
          const paper = papersByName.get(normName(pl.paperName));
          if (!paper) {
            errors.push('سعر لورق «' + pl.paperName + '» (' + pl.effectiveDate + '): الورق مش موجود — متخطّي.');
            skipped++;
            continue;
          }
          if (pl.unit && paper.unit && pl.unit !== paper.unit) {
            errors.push('سعر لورق «' + pl.paperName + '» (' + pl.effectiveDate + '): وحدة السعر مختلفة عن وحدة الورق — متخطّي.');
            skipped++;
            continue;
          }
          const prices = Array.isArray(paper.prices) ? paper.prices.slice() : [];
          const entry = { effectiveDate: pl.effectiveDate, pricePerUnit: String(pl.price) };
          const idx = prices.findIndex(x => x && x.effectiveDate === pl.effectiveDate);
          if (idx >= 0) prices[idx] = entry; else prices.push(entry);
          prices.sort((a, b) => (a.effectiveDate < b.effectiveDate ? -1 : a.effectiveDate > b.effectiveDate ? 1 : 0));
          const next = Object.assign({}, paper, {
            prices, updatedAt: nowIso(),
            version: (typeof paper.version === 'number' ? paper.version : 1) + 1,
          });
          db.updateRecord('papers', next);
          papersByName.set(normName(pl.paperName), next);
          counts.priceLists++;
        }
      });
    } catch (e) {
      sendError(res, 500, 'INTERNAL', 'فشل حفظ البيانات المستوردة.', 'Failed to save imported data: ' + e.message);
      return;
    }
    audit(user.username, 'import', 'papers', '',
      'kind=' + kind + ' papers=' + counts.papers + ' customers=' + counts.customers +
      ' prices=' + counts.priceLists + ' skipped=' + skipped + ' errors=' + errors.length);
    mutationApplied();
    sendJson(res, 200, {
      ok: true,
      imported: counts.papers + counts.customers + counts.priceLists,
      importedByCollection: counts,
      skipped, errors, revision: db.getRevision(),
    });
    return;
  }
  // GET /api/export?format=xlsx|csv — the whole shop's data: papers,
  // customers, paper prices, quotes, orders. xlsx is one workbook with
  // a sheet per collection (built by server/import-export.js, same
  // columns as the import template for the importable sheets); csv is
  // the same five tables as sections in one UTF-8+BOM file, each
  // section headed by a `# <name>` line. Read-only: a GET, so the
  // licence read-only gate never blocks it.
  if (pathname === '/api/export' && method === 'GET') {
    if (user.role !== 'owner') { deny(res, user, 'export', 'settings'); return; }
    const format = (u.searchParams.get('format') || 'xlsx').trim().toLowerCase();
    if (format !== 'xlsx' && format !== 'csv') {
      sendError(res, 400, 'VALIDATION', 'صيغة التصدير غير معروفة — اختر xlsx أو csv.', 'Unknown export format.');
      return;
    }
    const papers = db.listRecords('papers');
    const customers = db.listRecords('customers');
    const quotes = db.listRecords('quotes');
    const orders = db.listRecords('orders');
    const unitAr = (u2) => (u2 === 'ream' ? 'رزمة' : 'فرخ');
    const numOrStr = (v) => {
      const n = Number(v);
      return (v !== '' && v !== null && v !== undefined && Number.isFinite(n)) ? n : (v === null || v === undefined ? '' : String(v));
    };
    const paperRows = [TEMPLATE_COLUMNS.papers].concat(papers.map(p => [
      p.name || '', p.group || '', p.gsm || '', p.sizeCm || '',
      (p.sheetsPerReam === null || p.sheetsPerReam === undefined || p.sheetsPerReam === '') ? '' : p.sheetsPerReam,
      unitAr(p.unit),
    ]));
    const customerRows = [TEMPLATE_COLUMNS.customers].concat(customers.map(c => [
      c.name || '', c.phone || '', c.segment || '',
      (c.discountPct === null || c.discountPct === undefined || c.discountPct === '') ? '' : numOrStr(c.discountPct),
      (c.oldDebt === null || c.oldDebt === undefined || c.oldDebt === '') ? '' : numOrStr(c.oldDebt),
      c.notes || '',
    ]));
    const priceRows = [TEMPLATE_COLUMNS.priceLists];
    for (const p of papers) {
      for (const pr of (Array.isArray(p.prices) ? p.prices : [])) {
        if (!pr || !pr.effectiveDate) continue;
        priceRows.push([p.name || '', pr.effectiveDate, numOrStr(pr.pricePerUnit), unitAr(p.unit)]);
      }
    }
    const dateOnly = (v) => (typeof v === 'string' && v.length >= 10 ? v.slice(0, 10) : (v || ''));
    const quoteRows = [['رقم العرض', 'العميل', 'التاريخ', 'الإجمالي (جنيه)', 'الحالة']].concat(quotes.map(q => [
      q.number || q.id || '', q.customerName || q.customerId || '',
      dateOnly(q.createdAt), numOrStr(q.total), q.status || '',
    ]));
    const orderRows = [['رقم الأمر', 'العميل', 'التاريخ', 'المرحلة', 'الإجمالي (جنيه)']].concat(orders.map(o => [
      o.number || o.id || '', o.customerName || o.customerId || '',
      dateOnly(o.createdAt), o.stage || o.status || '', numOrStr(o.total),
    ]));
    const sheets = {
      'ورق': paperRows,
      'عملاء': customerRows,
      'أسعار': priceRows,
      'عروض أسعار': quoteRows,
      'أوامر إنتاج': orderRows,
    };
    let buffer;
    let contentType;
    let fileName;
    try {
      if (format === 'xlsx') {
        buffer = buildExportXlsx(sheets);
        contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        fileName = 'print-calc-pro-data.xlsx';
      } else {
        // One UTF-8 BOM at the very start of the file, then one
        // `# <sheet>` section per collection (BOM stripped from the
        // per-section builds so it appears exactly once).
        const sections = Object.keys(sheets).map((name) => {
          const csv = buildExportCsv(sheets[name]).slice(1);
          return '# ' + name + '\r\n' + csv;
        }).join('\r\n');
        buffer = Buffer.from('\uFEFF' + sections, 'utf8');
        contentType = 'text/csv; charset=utf-8';
        fileName = 'print-calc-pro-data.csv';
      }
    } catch (e) {
      sendError(res, 500, 'INTERNAL', 'فشل تجهيز ملف التصدير.', 'Failed to build the export file: ' + e.message);
      return;
    }
    audit(user.username, 'export', 'settings', 'export', format);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Disposition': 'attachment; filename="' + fileName + '"',
      'Content-Length': buffer.length,
      'Access-Control-Allow-Origin': '*',
    });
    res.end(buffer);
    return;
  }

  // ---- diagnostics (owner only, v3.0.0) -------------------------------
  // POST /api/diagnostics builds ONE zip for WhatsApp support:
  // logs + health.json + the LIST of backup file names. The builder
  // (server/diagnostics.js) allow-lists those files only — the
  // database, secret.txt, licence keys, password hashes and all
  // customer data can never be inside. Nothing is uploaded anywhere:
  // the zip downloads to the owner's PC and he sends it himself.
  if (pathname === '/api/diagnostics' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'diagnostics', 'settings'); return; }
    let zip;
    try {
      zip = buildDiagnosticsZip(DATA_DIR, {
        version: VERSION,
        schemaVersion: SCHEMA_VERSION,
        port: PORT,
        addonInstalled: fs.existsSync(CLOUDFLARED_PATH),
        remoteEnabled: remote ? remote.isEnabled() : false,
        backupCount: listBackupFiles().length,
        installDir: PACKAGE_DIR,
        dataDir: DATA_DIR,
        platform: process.platform,
        osRelease: os.release(),
      });
    } catch (e) {
      sendError(res, 500, 'INTERNAL', 'تعذّر تجهيز ملف التشخيص.', 'Could not build diagnostics: ' + e.message);
      return;
    }
    audit(user.username, 'diagnostics', 'settings', 'diagnostics', zip.fileName);
    res.writeHead(200, {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="' + zip.fileName + '"',
      'Content-Length': zip.buffer.length,
    });
    res.end(zip.buffer);
    return;
  }

  // ---- DB auto-restore notice (owner only, v3.0.0) --------------------
  // GET /api/health already reports dbRestored. This endpoint clears
  // the notice after the owner has seen it ("فهمت" on the banner).
  if (pathname === '/api/db-notice/ack' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'ack-db-notice', 'settings'); return; }
    clearDbRestoredNotice(DATA_DIR);
    sendJson(res, 200, { ok: true });
    return;
  }

  // ---- settings: single document (owner only)
  if (pathname === '/api/settings') {
    if (user.role !== 'owner') { deny(res, user, 'settings', 'settings'); return; }
    if (method === 'GET') {
      sendJson(res, 200, { ok: true, item: getSettings(), revision: db.getRevision() });
      return;
    }
    if (method === 'PUT') {
      let body;
      try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
      const current = getSettings();
      if (typeof body.baseVersion !== 'number' || body.baseVersion !== current.version) {
        sendJson(res, 409, {
          ok: false,
          error: { code: 'CONFLICT', messageAr: 'تغيّرت الإعدادات من شخص آخر. أعد التحميل وحاول مجدداً.', messageEn: 'Settings changed by someone else. Reload and try again.', message: 'Settings changed by someone else. Reload and try again.' },
          current,
        });
        return;
      }
      const allowed = ['shopName', 'phone', 'address', 'legacyPublicKeyJwk',
        'backupIntervalHours', 'externalBackupPath', 'allowNegativeStock',
        'setupDone', 'setupSkipped', 'setupStep',
        'defaultProfitPct', 'digits', 'logoDataUrl', 'stalePriceDays',
        // Phase 5 (Worker 3) — commercial rules (owner-set).
        'minMarginPct', 'roundingStep', 'minJobPrice', 'rushSurchargePct',
        // v3.1: owner e-mail (recovery) and the sales menu / product catalog.
        'ownerEmail', 'catalog'];
      const next = clone(current);
      for (const k of allowed) {
        if (body[k] !== undefined) next[k] = body[k];
      }
      // Phase 5 (Worker 3) — commercial-rules validation (plain Arabic errors).
      if (next.minMarginPct !== undefined &&
        (typeof next.minMarginPct !== 'number' || next.minMarginPct < 0 || next.minMarginPct >= 100)) {
        sendError(res, 400, 'VALIDATION', 'أقل ربح مسموح لازم يكون رقم من 0 لـ 99.', 'minMarginPct must be a number from 0 to 99.');
        return;
      }
      if (next.roundingStep !== undefined && ![1, 5, 10, 25].includes(next.roundingStep)) {
        sendError(res, 400, 'VALIDATION', 'تقريب السعر لازم يكون 1 أو 5 أو 10 أو 25.', 'roundingStep must be 1, 5, 10 or 25.');
        return;
      }
      if (next.minJobPrice !== undefined &&
        (typeof next.minJobPrice !== 'number' || next.minJobPrice < 0)) {
        sendError(res, 400, 'VALIDATION', 'أقل سعر للشغل لازم يكون صفر أو أكتر.', 'minJobPrice must be 0 or more.');
        return;
      }
      if (next.rushSurchargePct !== undefined &&
        (typeof next.rushSurchargePct !== 'number' || next.rushSurchargePct < 0 || next.rushSurchargePct > 100)) {
        sendError(res, 400, 'VALIDATION', 'زيادة الاستعجال لازم تكون رقم من 0 لـ 100.', 'rushSurchargePct must be a number from 0 to 100.');
        return;
      }
      if (next.backupIntervalHours !== undefined &&
        (typeof next.backupIntervalHours !== 'number' || next.backupIntervalHours < 1 || next.backupIntervalHours > 168)) {
        sendError(res, 400, 'VALIDATION', 'فترة النسخ الاحتياطي بين 1 و 168 ساعة.', 'backupIntervalHours must be between 1 and 168.');
        return;
      }
      // Phase 5 (Worker 4): after how many days a paper price counts
      // as stale (owner-set, default 30). 1..365.
      if (next.stalePriceDays !== undefined &&
        (typeof next.stalePriceDays !== 'number' || next.stalePriceDays < 1 || next.stalePriceDays > 365)) {
        sendError(res, 400, 'VALIDATION', 'عدد أيام تنبيه السعر القديم بين 1 و 365 يوم.', 'stalePriceDays must be between 1 and 365.');
        return;
      }
      saveSettings(next);
      audit(user.username, 'update', 'settings', 'settings', '');
      mutationApplied();
      sendJson(res, 200, { ok: true, item: next, revision: db.getRevision() });
      return;
    }
    sendError(res, 405, 'METHOD_NOT_ALLOWED', 'طريقة غير مسموحة.', 'Method not allowed.');
    return;
  }

  // ---- first-run setup helpers (Phase 1): starter packs + demo data ----
  // Owner only. Starter-pack prices are EXAMPLES, always flagged
  // approximate:true (see server/starter-packs.js) — never market facts.
  if (pathname === '/api/setup/starter-packs' && method === 'GET') {
    if (user.role !== 'owner') { deny(res, user, 'read-starter-packs', 'settings'); return; }
    sendJson(res, 200, { ok: true, packs: listStarterPacks(db), revision: db.getRevision() });
    return;
  }
  if (pathname === '/api/setup/starter-pack' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'apply-starter-pack', 'settings'); return; }
    let body;
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
    const pack = typeof body.pack === 'string' ? body.pack.trim() : '';
    const result = applyStarterPack(db, pack);
    if (!result.ok) {
      sendError(res, 400, 'UNKNOWN_PACK', 'باقة غير معروفة: ' + (pack || '') + '.', 'Unknown starter pack: ' + (pack || '') + '.');
      return;
    }
    audit(user.username, 'starter-pack', 'settings', pack, 'changed=' + JSON.stringify(result.changed));
    mutationApplied();
    sendJson(res, 200, Object.assign({ ok: true }, result, { revision: db.getRevision() }));
    return;
  }
  if (pathname === '/api/setup/demo/status' && method === 'GET') {
    if (user.role !== 'owner') { deny(res, user, 'read-demo-status', 'settings'); return; }
    sendJson(res, 200, Object.assign({ ok: true }, demoData.demoStatus(db), { revision: db.getRevision() }));
    return;
  }
  if (pathname === '/api/setup/demo' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'load-demo', 'settings'); return; }
    const result = demoData.loadDemo(db, {
      inventory: loadInventory(),
      ensurePaperStockItem,
      user,
    });
    if (!result.ok) { sendError(res, 500, 'DEMO_FAILED', 'تعذّر تحميل البيانات التجريبية.', 'Could not load demo data.'); return; }
    if (!result.alreadyLoaded) {
      audit(user.username, 'demo-load', 'settings', 'demo', JSON.stringify(result.created));
      mutationApplied();
    }
    sendJson(res, 200, Object.assign({ ok: true }, result, { revision: db.getRevision() }));
    return;
  }
  if (pathname === '/api/setup/demo/wipe' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'wipe-demo', 'settings'); return; }
    const result = demoData.wipeDemo(db);
    if (result.loaded) {
      audit(user.username, 'demo-wipe', 'settings', 'demo', JSON.stringify(result.deleted));
      mutationApplied();
    }
    sendJson(res, 200, Object.assign({ ok: true }, result, { revision: db.getRevision() }));
    return;
  }
  // ---- first-run recovery code (Phase 1): the client generates the code,
  // shows it once and prints it; ONLY its SHA-256 hash is stored here (meta
  // key `recovery_code_hash`, never the code itself). Using the code to
  // reset a forgotten password is Phase 3 — this endpoint only records
  // that a code was set, and when.
  if (pathname === '/api/setup/recovery-code' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'set-recovery-code', 'settings'); return; }
    let body;
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
    const hash = typeof body.hash === 'string' ? body.hash.trim().toLowerCase() : '';
    if (!/^[0-9a-f]{64}$/.test(hash)) {
      sendError(res, 400, 'VALIDATION', 'بصمة الكود غير صالحة (لازم تكون SHA-256).', 'Invalid recovery-code hash (must be SHA-256 hex).');
      return;
    }
    db.setMeta('recovery_code_hash', hash);
    const setAt = nowIso();
    db.setMeta('recovery_code_set_at', setAt);
    audit(user.username, 'recovery-code-set', 'settings', 'recovery-code', '');
    mutationApplied();
    sendJson(res, 200, { ok: true, set: true, setAt, revision: db.getRevision() });
    return;
  }
  if (pathname === '/api/setup/recovery-code/status' && method === 'GET') {
    if (user.role !== 'owner') { deny(res, user, 'read-recovery-code-status', 'settings'); return; }
    const hash = db.getMeta('recovery_code_hash');
    sendJson(res, 200, { ok: true, set: !!hash, setAt: db.getMeta('recovery_code_set_at') || null, revision: db.getRevision() });
    return;
  }

  // ---- quote pricing preview (Phase 1 fix, DEFECT-3) ----
  // A salesperson's local DB has paper prices stripped (SPEC roles: a
  // salesperson NEVER sees costs / margins / inventory prices), so the
  // one quote screen could not price anything for them locally — every
  // option read "بلا سعر". The server computes the SAME digital quote
  // with the shared engine from its own full records and returns ONLY
  // the selling totals (whole pounds) + a plain-Arabic warning code:
  // no cost, no breakdown, no paper/machine price, no margin, no
  // snapshot. The caller sends only quote inputs (product, quantities,
  // size, paper, finishing); the server OVERWRITES every price field
  // from its own DB, so a caller can never inject a price, a discount
  // or a margin: markup always comes from the shop settings, discount
  // is always zero, tax always off (the quick screen has no tax or
  // discount UI). Manual products (box/book/other) are NOT priced here
  // — the client prices those locally from their ready price.
  //
  // Phase 2 fix-first (Fix 1): the spec builder below is shared with
  // the quote SAVE path (POST /api/quotes). A salesperson's quote used
  // to be saved WITHOUT a frozen snapshot (the snapshot would expose
  // costs), so converting it fell back to reserving 1 unit per paper
  // line. Now the server builds the full snapshot itself from its own
  // records at save time — the client only ever sends quote INPUTS.
  //
  // Phase 5 fix-first: the endpoint also prices offset + books from a
  // `method` (+ explicit inputs) instead of a quick-quote product.
  // The offset/books machine prices (costPerImpression / plateCost)
  // come from the owner's machine record; empty stays empty and the
  // engine answers MISSING_MACHINE / MISSING_PLATE_PRICE — no price
  // is ever invented. Outdoor / silkscreen / laser / carton /
  // external / direct have no price source in the server records (no
  // per-m² media price, no pull price, no laser rate), so they answer
  // 400 UNSUPPORTED_METHOD. Every price field still comes from the
  // server DB; client-sent prices, discounts and margins are ignored.
  const QUOTE_PRICE_METHODS = {
    digital: { machineName: 'ديجيتال' },
    offset: { machineName: 'أوفست' },
    books: { machineName: 'أوفست' },
  };
  function buildQuickQuoteSpec(body) {
    body = body || {};
    const method = typeof body.method === 'string' ? body.method : '';
    let prod = null;
    if (!method) {
      prod = QUOTE_PRICE_PRODUCTS[body.productId];
      if (!prod) return { ok: false, status: 400, code: 'VALIDATION', messageAr: 'منتج غير معروف في العرض السريع.', messageEn: 'Unknown quick-quote product.' };
    } else if (!QUOTE_PRICE_METHODS[method]) {
      return { ok: false, status: 400, code: 'UNSUPPORTED_METHOD', messageAr: QUOTE_PRICE_WARN_AR.UNSUPPORTED_METHOD, messageEn: 'This print method is not supported by the quick price endpoint — use the quote wizard.' };
    }
    const quantities = Array.isArray(body.quantities) && body.quantities.length ? body.quantities
      : (Number.isInteger(body.qty) ? [body.qty] : (prod ? [prod.qtys[1]] : null));
    if (!quantities) {
      return { ok: false, status: 400, code: 'VALIDATION', messageAr: 'كميات غير صحيحة.', messageEn: 'Invalid quantities.' };
    }
    if (quantities.length > 5 || quantities.some(q => !Number.isInteger(q) || q < 1 || q > 100000)) {
      return { ok: false, status: 400, code: 'VALIDATION', messageAr: 'كميات غير صحيحة.', messageEn: 'Invalid quantities.' };
    }
    const sizeW = Number(body.sizeW || (prod && prod.sizeW));
    const sizeH = Number(body.sizeH || (prod && prod.sizeH));
    if (!(sizeW >= 1 && sizeW <= 2000 && sizeH >= 1 && sizeH <= 2000)) {
      return { ok: false, status: 400, code: 'VALIDATION', messageAr: 'مقاس غير صحيح.', messageEn: 'Invalid size.' };
    }
    const paper = db.getRecord('papers', body.paperId);
    if (!paper || paper.active === false) return { ok: false, status: 404, code: 'NOT_FOUND', messageAr: 'الورق غير موجود.', messageEn: 'Paper not found.' };
    const today = new Date().toISOString().slice(0, 10);
    const effPrice = quotePriceEffectivePrice(paper, today);
    const paperSpec = {
      itemId: paper.id, name: paper.name, unit: paper.unit || 'sheet',
      sheetsPerReam: Number(paper.sheetsPerReam || 0), sizeCm: paper.sizeCm || '',
      gsm: Number(paper.gsm || 0), sheetWeightKg: Number(paper.sheetWeightKg || 0),
      pricePerUnit: effPrice == null ? '' : String(effPrice),
    };
    // Books price TWO papers: the interior (paperId) and the cover.
    let coverPaperSpec = null;
    if (method === 'books') {
      const coverPaper = db.getRecord('papers', body.coverPaperId);
      if (!coverPaper || coverPaper.active === false) return { ok: false, status: 404, code: 'NOT_FOUND', messageAr: 'ورق الغلاف غير موجود.', messageEn: 'Cover paper not found.' };
      const coverEffPrice = quotePriceEffectivePrice(coverPaper, today);
      coverPaperSpec = {
        itemId: coverPaper.id, name: coverPaper.name, unit: coverPaper.unit || 'sheet',
        sheetsPerReam: Number(coverPaper.sheetsPerReam || 0), sizeCm: coverPaper.sizeCm || '',
        gsm: Number(coverPaper.gsm || 0), sheetWeightKg: Number(coverPaper.sheetWeightKg || 0),
        pricePerUnit: coverEffPrice == null ? '' : String(coverEffPrice),
      };
    }
    const machines = db.listRecords('machines');
    const wantMachine = method ? QUOTE_PRICE_METHODS[method].machineName : 'ديجيتال';
    const machine = machines.find(m => (m.name || '').includes(wantMachine)) || machines[0] || null;
    const ms = (machine && machine.spec) || {};
    const machineSpec = machine ? {
      name: machine.name,
      sheetW: Number(ms.printW || 0) * 10, sheetH: Number(ms.printH || 0) * 10,
      clickCostPerSheet: (machine.clickCostPerSheet != null && machine.clickCostPerSheet !== '' ? String(machine.clickCostPerSheet) : ''),
      // Offset/books engine fields: set by the owner on the machine
      // record (generic PUT). Empty here means "no price entered" and
      // the engine refuses with MISSING_MACHINE / MISSING_PLATE_PRICE.
      costPerImpression: (machine.costPerImpression != null && machine.costPerImpression !== '' ? String(machine.costPerImpression) : ''),
      plateCost: (machine.plateCost != null && machine.plateCost !== '' ? String(machine.plateCost) : ''),
      setupCost: machine.setupCost || '', setupSheets: Number(ms.setupSheets || 0), runWastePct: Number(ms.runWastePct || 0),
      margins: { left: Number(ms.side || 0), right: Number(ms.side || 0), top: Number(ms.gripper || 0), bottom: Number(ms.tail || 0) },
    } : null;
    const finishingRecs = db.listRecords('finishing');
    let finIds = [];
    if (Array.isArray(body.finishingIds)) {
      for (const id of body.finishingIds) {
        if (!finishingRecs.some(f => f.id === id)) return { ok: false, status: 400, code: 'VALIDATION', messageAr: 'تشطيب غير معروف.', messageEn: 'Unknown finishing.' };
        finIds.push(id);
      }
    } else if (body.finishing && typeof body.finishing === 'object') {
      for (const key of Object.keys(QUOTE_PRICE_FINISHING)) {
        if (!body.finishing[key]) continue;
        const f = finishingRecs.find(x => QUOTE_PRICE_FINISHING[key](x.name || ''));
        if (f) finIds.push(f.id);
      }
    }
    const finishingSpecs = finIds.map(id => {
      const f = finishingRecs.find(x => x.id === id);
      return {
        opId: f.id, name: f.name,
        basis: f.method === 'per_sheet' ? 'per-sheet' : f.method === 'fixed' ? 'fixed' : f.method === 'per_run' ? 'per-batch' : 'per-piece',
        price: (f.price == null || f.price === '' ? '' : String(f.price)),
        setupCost: f.setup || '', minCharge: f.min || '',
      };
    });
    const settings = getSettings();
    const markupPct = Number(settings.defaultProfitPct || 0);
    function specFor(qty) {
      const base = {
        qty: qty,
        paper: paperSpec, paperId: paper.id,
        machine: machineSpec, machineId: machine ? machine.id : '',
        finishing: finishingSpecs,
        discount: { type: 'amount', value: '', allowed: false },
        tax: { ratePct: 14, apply: false },
        pricing: { method: 'markup', markupPct: markupPct },
        overheadPct: '',
      };
      if (!method || method === 'digital') {
        return Object.assign({
          method: 'digital',
          itemW: sizeW, itemH: sizeH, widthMm: sizeW, heightMm: sizeH,
          widthM: sizeW / 1000, heightM: sizeH / 1000,
          sides: 1, colors: 4, colorsFront: 4, colorsBack: 0,
        }, base);
      }
      if (method === 'offset') {
        // Colours come from the form (0 when the field is blank — the
        // same semantics as the client's local offset math: 0 colours
        // means no plates). A typed zinc/print price from the client
        // is never read here: plates and impressions are priced from
        // the machine record above.
        const sides = Number(body.sides) === 2 ? 2 : 1;
        const colorsFront = Math.max(0, Math.floor(Number(body.colorsFront) || 0));
        const colorsBack = sides === 2 ? Math.max(0, Math.floor(Number(body.colorsBack) || 0)) : 0;
        return Object.assign({
          method: 'offset',
          itemW: sizeW, itemH: sizeH, bleed: 3, gap: 2,
          sides: sides, colorsFront: colorsFront, colorsBack: colorsBack,
        }, base);
      }
      // books: interior = paperId, cover = coverPaperId, binding via finishing.
      return Object.assign({
        method: 'books',
        pages: Math.max(0, Math.floor(Number(body.pages) || 0)),
        pageW: sizeW, pageH: sizeH, coverW: sizeW, coverH: sizeH,
        itemW: sizeW, itemH: sizeH, sides: 1, colorsFront: 4, colorsBack: 0,
        interiorPaper: paperSpec, coverPaper: coverPaperSpec,
      }, base);
    }
    return { ok: true, product: prod, method: method || 'digital', quantities, sizeW, sizeH, paper, machine, finishingSpecs, markupPct, specFor };
  }
  // Price ONE quick-quote quantity server-side and return its frozen
  // engine snapshot: { ok:true, snapshot, total } — or an error object
  // { ok:false, status, code, messageAr, messageEn }. `inputs` is the
  // client-sent quoteInputs ({productId|method, qty, sizeW, sizeH,
  // paperId, [coverPaperId, pages, colorsFront, colorsBack, sides],
  // finishingIds}) — inputs only, never prices: every price field is
  // taken from server records, exactly like /api/quote-price.
  function buildServerQuoteSnapshot(inputs) {
    const qty = Number(inputs && inputs.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100000) {
      return { ok: false, status: 400, code: 'VALIDATION', messageAr: 'كمية غير صحيحة.', messageEn: 'Invalid quantity.' };
    }
    const built = buildQuickQuoteSpec({
      method: inputs.method,
      productId: inputs.productId, quantities: [qty],
      sizeW: inputs.sizeW, sizeH: inputs.sizeH,
      paperId: inputs.paperId, coverPaperId: inputs.coverPaperId, pages: inputs.pages,
      colorsFront: inputs.colorsFront, colorsBack: inputs.colorsBack, sides: inputs.sides,
      finishingIds: inputs.finishingIds, finishing: inputs.finishing,
    });
    if (!built.ok) return built;
    const pricing = loadPricing();
    if (!pricing || typeof pricing.calculateQuote !== 'function') {
      return { ok: false, status: 503, code: 'NOT_PRICED', messageAr: 'محرك التسعير غير مثبّت بعد على الخادم.', messageEn: 'Pricing engine is not installed on the server yet.' };
    }
    let result;
    try { result = pricing.calculateQuote(built.specFor(qty)); }
    catch (e) { return { ok: false, status: 400, code: 'NOT_PRICED', messageAr: 'تعذّر التسعير: ' + e.message, messageEn: 'Pricing failed: ' + e.message }; }
    if (!result || result.ok === false) {
      const w = (result && result.warnings && result.warnings[0]) || null;
      const code = (w && w.code) || 'INVALID_SPEC';
      return { ok: false, status: 400, code: 'NOT_PRICED', messageAr: QUOTE_PRICE_WARN_AR[code] || 'لا يمكن التسعير — أكمل البيانات', messageEn: 'Cannot price this quote: ' + code };
    }
    const total = Number((result.totals || {}).price);
    if (!Number.isFinite(total)) {
      return { ok: false, status: 400, code: 'NOT_PRICED', messageAr: 'لا يمكن التسعير — أكمل البيانات', messageEn: 'Cannot price this quote.' };
    }
    return { ok: true, snapshot: result.snapshot, total };
  }

  // ---- Phase 5 fix-first: frozen snapshots for MULTI-LINE Sales Mode
  // quotes (Fix 2). A multi-line quote has no single quoteInputs (each
  // line is its own job), so the single-line builder above cannot cover
  // it — conversion fell back to reserving 1 unit per paper line. Each
  // line now gets its own frozen engine snapshot, built server-side
  // from the line's inputs only (paper/machine/finishing/markup all
  // from server records, exactly like /api/quote-price). Manual / ready
  // lines have no engine price and keep the client total.
  // Parse a Sales Mode size string to millimetres: digital sizes are
  // already mm ("148x210"); offset/book sizes are cm ("70×50 سم").
  function parseSaleSizeMm(sizeStr) {
    if (typeof sizeStr !== 'string') return null;
    const isCm = sizeStr.indexOf('سم') !== -1;
    const parts = sizeStr.replace(/سم/g, '').trim().split(/[x×]/);
    if (parts.length !== 2) return null;
    const w = Number(parts[0]), h = Number(parts[1]);
    if (!(w > 0) || !(h > 0)) return null;
    return isCm ? [w * 10, h * 10] : [w, h];
  }
  // One line -> { ok:true, kind:'engine', snapshot, total } (priced by
  // the server), { ok:true, kind:'manual' } (not engine-priceable — the
  // client total stands), or { ok:false, ... } (an engine line that
  // cannot be priced: the save is rejected, like the single-line
  // NOT_PRICED rule — never stored snapshot-less). A client-sent
  // lineSnapshots / snapshot is never trusted: only the line's INPUTS
  // (quoteInputs, or the raw form on line.snapshot) are read, and any
  // price the client typed into the form (zincPrice / printPrice /
  // pricePerSheet / pricePerBook) is ignored — the engine prices from
  // the machine/paper records.
  function buildLineSnapshot(line) {
    line = line || {};
    const jobType = line.jobType || '';
    const inputs = (line.quoteInputs && typeof line.quoteInputs === 'object' && !Array.isArray(line.quoteInputs)) ? line.quoteInputs : null;
    if (inputs && (inputs.method === 'digital' || inputs.method === 'offset' || inputs.method === 'books')) {
      const built = buildServerQuoteSnapshot(inputs);
      if (!built.ok) return built;
      return { ok: true, kind: 'engine', snapshot: built.snapshot, total: built.total };
    }
    if (inputs && inputs.method) {
      // An explicit method the server cannot engine-price (outdoor,
      // silkscreen, laser, ...): a manual/ready line, not an engine line.
      return { ok: true, kind: 'manual' };
    }
    // Legacy: the raw Sales Mode form stored on line.snapshot.
    const form = (line.snapshot && typeof line.snapshot === 'object' && !Array.isArray(line.snapshot)) ? line.snapshot : null;
    if (!form || !form.paperId || (jobType !== 'digital' && jobType !== 'offset' && jobType !== 'books')) {
      return { ok: true, kind: 'manual' };
    }
    const qty = Number(form.qty != null && form.qty !== '' ? form.qty : line.qty);
    const size = parseSaleSizeMm(form.size);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100000 || !size) {
      // Unparseable legacy form (no size/qty to price from): keep the
      // client total, exactly as before this change.
      return { ok: true, kind: 'manual' };
    }
    const legacyInputs = jobType === 'digital'
      ? { productId: 'p-flyer', qty: qty, sizeW: size[0], sizeH: size[1], paperId: form.paperId, finishingIds: [] }
      : jobType === 'offset'
        ? { method: 'offset', qty: qty, sizeW: size[0], sizeH: size[1], paperId: form.paperId,
            colorsFront: form.colorsFront, colorsBack: form.colorsBack, sides: form.sides,
            finishingIds: form.finishingId ? [form.finishingId] : [] }
        : { method: 'books', qty: qty, pages: form.pages, sizeW: size[0], sizeH: size[1], paperId: form.paperId,
            coverPaperId: form.coverPaperId, finishingIds: form.bindingId ? [form.bindingId] : [] };
    const built = buildServerQuoteSnapshot(legacyInputs);
    if (!built.ok) return built;
    return { ok: true, kind: 'engine', snapshot: built.snapshot, total: built.total };
  }
  // Recompute a multi-line quote's money from its (server-authoritative)
  // line totals: subtotal, discount (amount or % of subtotal, capped),
  // 14% VAT when enabled, total rounded once half-up to whole pounds.
  // Mirrors the client's saleTotals() exactly; the discount VALUE and
  // the VAT flag still come from the client (the salesperson's quote),
  // only the line prices are server-built.
  function recomputeMultiLineTotals(rec) {
    const sub = (rec.lines || []).reduce((s, l) => s + (Number(l.total) || 0), 0);
    let disc = 0;
    if (rec.discountType === 'pct') disc = sub * (Number(rec.discountValue) || 0) / 100;
    else if (rec.discountType === 'amount') disc = Number(rec.discountValue) || 0;
    else if (rec.discount !== undefined && rec.discount !== '' && rec.discount !== null) disc = Number(rec.discount) || 0;
    if (disc > sub) disc = sub;
    if (disc < 0) disc = 0;
    const after = sub - disc;
    const vat = rec.vat ? after * 14 / 100 : 0;
    const total = Math.round(after + vat);
    return { sub: sub, disc: Math.round(disc * 100) / 100, after: after, vat: Math.round(vat * 100) / 100, total: total };
  }
  // Exact reservable materials for a multi-line quote: every engine
  // line snapshot's materials, paper lines already converted to SHEETS
  // with that line's own spec (a ream/kg line needs its own paper
  // fields — the shared paperSheetsForMaterial fallback reads the
  // snapshot spec, which differs per line). Duplicates merge (two
  // lines on one paper reserve once, summed — the ledger's per-item
  // idempotency key would collide on two rows for one item).
  // Returns null when the quote has no per-line snapshots (the legacy
  // fallback below applies), otherwise the merged list.
  function aggregateLineSnapshotMaterials(quote) {
    const snaps = quote.lineSnapshots;
    if (!Array.isArray(snaps)) return null;
    const byId = new Map();
    for (const ls of snaps) {
      if (!ls || ls.kind !== 'engine' || !ls.snapshot || !Array.isArray(ls.snapshot.materials)) continue;
      for (const m of ls.snapshot.materials) {
        if (!m || !m.itemId) continue;
        const qty = Number(m.qty);
        if (!(qty > 0)) continue;
        const paperId = (typeof m.paperId === 'string' && m.paperId) || m.itemId;
        const paper = db.getRecord('papers', paperId);
        let itemId = m.itemId, q = qty, unit = m.unit || '';
        if (paper) {
          const sheets = paperSheetsForMaterial(m, paper, ls.snapshot);
          if (sheets == null) {
            throw Object.assign(
              new Error('cannot convert the paper quantity to sheets for paper ' +
                (paper.name || paper.id) + ' (unit ' + (m.unit || 'sheet') + ')'),
              { code: 'VALIDATION' });
          }
          itemId = paper.id; q = sheets; unit = 'sheet';
        }
        const prev = byId.get(itemId);
        if (prev) prev.qty += q; else byId.set(itemId, { itemId: itemId, qty: q, unit: unit });
      }
    }
    return [...byId.values()];
  }
  if (pathname === '/api/quote-price' && method === 'POST') {
    if (user.role !== 'owner' && user.role !== 'salesperson') { deny(res, user, 'quote-price', 'quotes'); return; }
    let body = {};
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
    const built = buildQuickQuoteSpec(body);
    if (!built.ok) { sendError(res, built.status, built.code, built.messageAr, built.messageEn); return; }
    const pricing = loadPricing();
    if (!pricing || typeof pricing.calculateQuote !== 'function') {
      sendError(res, 503, 'NOT_PRICED', 'محرك التسعير غير مثبّت بعد على الخادم.', 'Pricing engine is not installed on the server yet.');
      return;
    }
    const markupPct = built.markupPct;
    const options = [];
    for (const qty of built.quantities) {
      const spec = built.specFor(qty);
      let result;
      try { result = pricing.calculateQuote(spec); }
      catch (e) { sendError(res, 400, 'NOT_PRICED', 'تعذّر التسعير: ' + e.message, 'Pricing failed: ' + e.message); return; }
      if (!result || result.ok === false) {
        const w = (result && result.warnings && result.warnings[0]) || null;
        const code = (w && w.code) || 'INVALID_SPEC';
        options.push({ qty: qty, total: null, kind: 'missing', warn: QUOTE_PRICE_WARN_AR[code] || 'لا يمكن التسعير — أكمل البيانات', warnCode: code });
      } else {
        const total = Number((result.totals || {}).price);
        if (!Number.isFinite(total)) {
          options.push({ qty: qty, total: null, kind: 'missing', warn: 'لا يمكن التسعير — أكمل البيانات', warnCode: 'INVALID_SPEC' });
        } else {
          options.push({ qty: qty, total: total, kind: markupPct > 0 ? 'engine' : 'cost', warn: '', warnCode: '' });
        }
      }
    }
    sendJson(res, 200, { ok: true, options: options, revision: db.getRevision() });
    return;
  }

  // ---- Phase 5 (Worker 3) — commercial rules (shared/pricing-rules.js) ----
  // The engine snapshot is the single source of truth for cost and for
  // the pre-tax selling price. Buy-out lines add their selling totals
  // to the base and their supplier costs to the cost. A snapshot whose
  // spec already applied VAT (wizard with VAT on) is used tax-included
  // — the per-quote VAT toggle never taxes twice.
  function commercialQuoteFigures(rec, rules) {
    if (!rules || !rec.snapshot) return null;
    const D = rules.Decimal;
    const snap = rec.snapshot;
    const taxApplied = !!(snap.tax && snap.tax.apply === true);
    let base, cost;
    // Prefer a fresh engine run from the frozen spec: it gives the
    // exact unrounded pre-tax price and cost. (The snapshot itself
    // carries only costs/finalPrice, not totals.)
    const pricing = loadPricing();
    if (pricing && snap.spec) {
      try {
        const r = pricing.calculateQuote(snap.spec);
        if (r && r.ok && r.totals) {
          base = taxApplied ? new D(r.totals.price) : new D(r.totals.priceAfterDiscount);
          cost = new D(r.totals.cost);
        }
      } catch { /* fall through to the frozen snapshot fields */ }
    }
    if (base === undefined) {
      if (!snap.costs || snap.costs.total == null || snap.finalPrice == null) return null;
      try {
        base = taxApplied
          ? new D(snap.finalPrice).minus(new D((snap.tax && snap.tax.amount) || 0))
          : new D(snap.finalPrice);
        cost = new D(snap.costs.total);
      } catch { return null; }
    }
    const buyouts = Array.isArray(rec.lines) ? rec.lines.filter(l => l && l.kind === 'buyout') : [];
    for (const l of buyouts) {
      try {
        base = base.plus(new D(l.total || 0));
        cost = cost.plus(new D(l.supplierCost || 0).times(Number(l.qty) || 0));
      } catch { return null; }
    }
    return { base: base.toString(), cost: cost.toString(), taxApplied };
  }

  // Applies the owner's commercial rules to a quote record IN PLACE:
  // recomputes the selling total from the engine snapshot (+ buy-out
  // lines), stores the selling-only breakdown in rec.commercial, the
  // owner-only guardrail verdict in rec.marginCheck, and the plain
  // boolean rec.needsApproval. No-op when the rules module is absent or
  // the quote has no engine snapshot (manual / legacy quotes keep their
  // own totals). Never trusts a client total or a client commercial
  // breakdown — both are recomputed from server records + settings.
  function applyCommercialToQuote(rec) {
    const rules = loadPricingRules();
    if (!rules) return false;
    const figs = commercialQuoteFigures(rec, rules);
    if (!figs) return false;
    const opts = Object.assign({}, rec.commercial || {});
    if (figs.taxApplied) opts.vatApply = false;
    const result = rules.applyCommercialRules({
      basePrice: figs.base, cost: figs.cost,
      settings: getSettings(), options: opts,
    });
    if (!result || !result.ok) return false;
    rec.commercial = {
      basePrice: result.basePrice,
      rush: result.rush, rushSurchargePct: result.rushSurchargePct, rushAmount: result.rushAmount,
      deliveryFee: result.deliveryFee,
      minJobPrice: result.minJobPrice, minApplied: result.minApplied,
      vatApply: result.vatApply, vatRatePct: result.vatRatePct, vatAmount: result.vatAmount,
      taxIncluded: figs.taxApplied,
      preRoundTotal: result.preRoundTotal, roundingStep: result.roundingStep,
      total: result.total,
    };
    // Owner-only verdict (cost + margin %): stripped from every
    // non-owner response by sanitizeRecord.
    rec.marginCheck = {
      cost: figs.cost, marginPct: result.marginPct, minMarginPct: result.minMarginPct,
      belowMinMargin: result.belowMinMargin, belowCost: result.belowCost,
    };
    rec.needsApproval = result.needsApproval;
    rec.total = String(result.total);
    const paid = Number(rec.paid) || 0;
    rec.remaining = String(result.total - paid);
    return true;
  }

  // Server-side guardrail verdict for one quote. The margin is
  // recomputed from the frozen snapshot + buy-out lines every time an
  // approval is requested — the stored flag is never trusted.
  function marginVerdictForQuote(quote) {
    const rules = loadPricingRules();
    if (!rules) return { ok: false, status: 503, code: 'NOT_PRICED', messageAr: 'قواعد البيع مش مثبّتة بعد على الخادم.', messageEn: 'Commercial rules are not installed on the server yet.' };
    const figs = commercialQuoteFigures(quote, rules);
    if (!figs) return { ok: false, status: 400, code: 'NOT_PRICED', messageAr: 'العرض ده بلا تسعير محرك — مفيش ربح يتراجع.', messageEn: 'This quote has no engine pricing to check.' };
    const settings = getSettings();
    const verdict = rules.evaluateMargin(figs.cost, new rules.Decimal(Number(quote.total) || 0), settings.minMarginPct);
    return { ok: true, verdict, settings };
  }

  // ---- quote actions: recalculate / approve / convert ----
  const quoteActionMatch = pathname.match(/^\/api\/quotes\/([^/]+)\/(recalculate|approve|convert)$/);
  if (quoteActionMatch && method === 'POST') {
    const quoteId = decodeURIComponent(quoteActionMatch[1]);
    const action = quoteActionMatch[2];
    if (!canWrite(user.role, 'quotes')) { deny(res, user, 'quote-' + action, 'quotes'); return; }
    const quote = db.getRecord('quotes', quoteId);
    if (!quote) { sendError(res, 404, 'NOT_FOUND', 'عرض السعر غير موجود.', 'Quote not found.'); return; }
    let body = {};
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }

    if (action === 'recalculate') {
      const pricing = loadPricing();
      if (!pricing || typeof pricing.recalculateQuote !== 'function') {
        sendError(res, 503, 'NOT_PRICED',
          'محرك التسعير غير مثبّت بعد على الخادم.', 'Pricing engine is not installed on the server yet.');
        return;
      }
      const hasLineSnapshots = Array.isArray(quote.lineSnapshots)
        && quote.lineSnapshots.some(ls => ls && ls.kind === 'engine' && ls.snapshot && ls.snapshot.spec);
      if ((!quote.snapshot || !quote.snapshot.spec) && !hasLineSnapshots) {
        sendError(res, 400, 'NOT_PRICED',
          'عرض السعر بلا لقطة تسعير (snapshot) لإعادة حسابها.', 'Quote has no pricing snapshot to recalculate from.');
        return;
      }
      let result;
      if (hasLineSnapshots && (!quote.snapshot || !quote.snapshot.spec)) {
        // Phase 5 fix-first (Fix 2): a multi-line quote is re-verified
        // line by line — each frozen engine line is re-run, then the
        // quote-level discount/VAT are re-applied, so the recomputed
        // selling total is comparable with the stored one. Diffs carry
        // their line index, so the owner can see WHICH line moved.
        const diffs = [];
        const warnings = [];
        let ok = true;
        const freshLines = (quote.lines || []).map(l => Object.assign({}, l));
        for (const ls of quote.lineSnapshots) {
          if (!ls || ls.kind !== 'engine' || !ls.snapshot || !ls.snapshot.spec) continue;
          let r;
          try { r = pricing.recalculateQuote(ls.snapshot); }
          catch (e) { ok = false; warnings.push({ code: 'NOT_PRICED', message: 'Recalculation failed: ' + e.message }); continue; }
          if (!r || !r.ok) {
            ok = false;
            warnings.push(...(r && r.warnings ? r.warnings : [{ code: 'NOT_PRICED', message: 'Recalculation failed' }]));
            continue;
          }
          warnings.push(...(r.warnings || []));
          for (const d of (r.diffs || [])) diffs.push({ line: ls.lineIndex, field: d.field, snapshot: d.snapshot, recalculated: d.recalculated });
          if (freshLines[ls.lineIndex]) freshLines[ls.lineIndex].total = String(Number((r.totals || {}).price));
        }
        const recomputed = recomputeMultiLineTotals(Object.assign({}, quote, { lines: freshLines }));
        result = { ok: ok, warnings: warnings, diffs: diffs, totals: { price: recomputed.total } };
      } else {
        try { result = pricing.recalculateQuote(quote.snapshot); }
        catch (e) { sendError(res, 400, 'NOT_PRICED', 'تعذّرت إعادة الحساب: ' + e.message, 'Recalculation failed: ' + e.message); return; }
      }
      quote.recalculation = { at: nowIso(), by: user.username, result };
      quote.updatedAt = nowIso(); quote.version += 1;
      db.updateRecord('quotes', quote);
      audit(user.username, 'quote-recalculate', 'quotes', quote.id, '');
      mutationApplied();
      // Phase 2 fix-first (Fix 1): the raw recalculation carries the
      // full fresh snapshot + cost/profit/margin totals. The owner gets
      // it whole (existing behaviour); every other role gets a redacted
      // verification only — match?, differing field NAMES (no values),
      // and the recomputed SELLING total. (The stored quote.recalculation
      // is likewise stripped from non-owner reads by sanitizeRecord.)
      let recalculationOut = result;
      if (user.role !== 'owner') {
        recalculationOut = {
          ok: result.ok,
          warnings: result.warnings || [],
          match: (result.diffs || []).length === 0,
          diffFields: (result.diffs || []).map(d => d.field),
          total: result.totals ? Number(result.totals.price) : null,
        };
      }
      sendJson(res, 200, { ok: true, item: sanitizeRecord(user.role, 'quotes', quote), recalculation: recalculationOut, revision: db.getRevision() });
      return;
    }

    if (action === 'approve') {
      if (quote.status === 'approved') {
        sendJson(res, 200, { ok: true, item: sanitizeRecord(user.role, 'quotes', quote), revision: db.getRevision() });
        return;
      }
      quote.status = 'approved';
      quote.approvedBy = user.username; quote.approvedAt = nowIso();
      // Phase 5 (Worker 3): approving a quote that was waiting on a
      // margin approval records that decision on the approval itself,
      // so the approval trail is complete whichever path approved it.
      if (quote.approval && quote.approval.status === 'pending') {
        quote.approval.status = 'approved';
        quote.approval.decidedBy = user.username; quote.approval.decidedAt = nowIso();
      }
      if (quote.needsApproval) quote.needsApproval = false;
      quote.updatedAt = nowIso(); quote.version += 1;
      db.updateRecord('quotes', quote);
      audit(user.username, 'quote-approve', 'quotes', quote.id, '');
      mutationApplied();
      sendJson(res, 200, { ok: true, item: sanitizeRecord(user.role, 'quotes', quote), revision: db.getRevision() });
      return;
    }

    // convert: create the order + reserve the EXACT quantities from the
    // quote snapshot in ONE transaction (never a partial conversion).
    if (action === 'convert') {
      // Phase 4 — converting a quote creates an order, which is Pro.
      // Quoting itself stays Basic; only the conversion is gated.
      if (effectiveEdition() === 'basic') { editionDeny(res, user, 'orders'); return; }
      if (quote.status === 'converted' && quote.convertedOrderId) {
        const existing = db.getRecord('orders', quote.convertedOrderId);
        if (existing) {
          sendJson(res, 200, { ok: true, item: sanitizeRecord(user.role, 'orders', existing), alreadyConverted: true, revision: db.getRevision() });
          return;
        }
      }
      // Phase 5 fix-first (Fix 2): a multi-line quote's materials come
      // from its per-line frozen snapshots (exact sheet counts), NOT
      // from the 1-unit fallback the client attaches before converting.
      // The per-line list wins whenever it exists — even when the
      // quote.snapshot also carries materials from that fallback PUT.
      let lineSnapMaterials = null;
      try {
        lineSnapMaterials = aggregateLineSnapshotMaterials(quote);
      } catch (e) {
        sendError(res, 400, 'VALIDATION', 'تعذّر التحويل: ' + (e && e.message), 'Convert failed: ' + (e && e.message));
        return;
      }
      const materials = lineSnapMaterials !== null ? lineSnapMaterials
        : (quote.snapshot && Array.isArray(quote.snapshot.materials))
          ? quote.snapshot.materials
          : (Array.isArray(quote.materials) ? quote.materials : []);
      const inventory = loadInventory();
      if (materials.length > 0 && !inventory) {
        sendError(res, 503, 'INVENTORY_UNAVAILABLE',
          'وحدة المخزون غير مثبّتة بعد على الخادم.', 'Inventory module is not installed on the server yet.');
        return;
      }
      const key = idempotencyKey(req, body);
      if (key) {
        const prev = db.getIdempotent(key);
        if (prev) { sendJson(res, 200, prev.body); return; }
      }
      const orderId = newId();
      // Phase 5 fix-first (Fix 2): an order converted from a multi-line
      // quote carries the per-line snapshots + the exact aggregated
      // materials as its snapshot, so completing the order consumes
      // the exact sheet counts (paperActualsForOrder reads
      // snapshot.materials) instead of the 1-unit fallback.
      const orderSnapshot = lineSnapMaterials !== null
        ? { lineSnapshots: quote.lineSnapshots, materials: lineSnapMaterials, method: quote.jobType || '' }
        : (quote.snapshot || null);
      let orderMethod = (quote.snapshot && quote.snapshot.spec && quote.snapshot.spec.method) || quote.method || quote.jobType || '';
      if (!orderMethod && Array.isArray(quote.lineSnapshots)) {
        const firstEngine = quote.lineSnapshots.find(ls => ls && ls.kind === 'engine' && ls.snapshot && ls.snapshot.spec);
        if (firstEngine) orderMethod = firstEngine.snapshot.spec.method || '';
      }
      const order = {
        id: orderId,
        quoteId: quote.id,
        customerId: quote.customerId || null,
        customerName: quote.customerName || '',
        method: orderMethod,
        title: quote.title || '',
        status: 'new', stage: 'new',
        stageHistory: [{ stage: 'new', at: nowIso(), by: user.username, note: '' }],
        snapshot: orderSnapshot,
        createdAt: nowIso(), updatedAt: nowIso(), version: 1,
      };
      try {
        db.transaction(() => {
          db.insertRecord('orders', order);
          if (materials.length > 0) {
            // Catalogue-paper lines are auto-provisioned as ledger items
            // and converted to exact sheet counts before reserving, so a
            // paper line never fails (or silently skips) for having no
            // stock_items row. Provisioning happens inside this
            // transaction: a failed convert rolls it back too.
            const reservable = resolveQuoteMaterialsForReserve(materials, quote.snapshot);
            if (reservable.length > 0) {
              inventory.reserve(db.raw, Object.assign({
                orderId,
                items: reservable.map(m => ({ itemId: m.itemId, qty: m.qty, unit: m.unit || '' })),
                userId: user.accountId, idempotencyKey: key || ('convert-' + orderId),
              }, inventoryOpts(user)));
            }
          }
          quote.status = 'converted';
          quote.convertedOrderId = orderId;
          quote.updatedAt = nowIso(); quote.version += 1;
          db.updateRecord('quotes', quote);
          audit(user.username, 'quote-convert', 'quotes', quote.id, 'order=' + orderId);
          db.bumpRevision();
        });
      } catch (e) {
        const msg = (e && e.message) || 'convert failed';
        if (/insufficient stock/i.test(msg) || (e && e.code === 'INSUFFICIENT_STOCK')) {
          sendError(res, 409, 'INSUFFICIENT_STOCK', 'المخزون غير كافٍ لتحويل عرض السعر.', 'Insufficient stock to convert this quote.');
        } else {
          sendError(res, 400, 'VALIDATION', 'تعذّر التحويل: ' + msg, 'Convert failed: ' + msg);
        }
        return;
      }
      broadcastRevision();
      const out = { ok: true, item: sanitizeRecord(user.role, 'orders', order), revision: db.getRevision() };
      if (key) db.storeIdempotent(key, 201, out);
      sendJson(res, 201, out);
      return;
    }
  }

  // ---- Phase 5 (Worker 3) — commercial quote actions: buy-out lines,
  // margin-approval request, margin decision (owner). ----
  const commercialQuoteMatch = pathname.match(/^\/api\/quotes\/([^/]+)\/(buyout-lines|request-approval|margin-decision)$/);
  if (commercialQuoteMatch && method === 'POST') {
    const quoteId = decodeURIComponent(commercialQuoteMatch[1]);
    const action = commercialQuoteMatch[2];
    if (!canWrite(user.role, 'quotes')) { deny(res, user, 'quote-' + action, 'quotes'); return; }
    const quote = db.getRecord('quotes', quoteId);
    if (!quote) { sendError(res, 404, 'NOT_FOUND', 'عرض السعر غير موجود.', 'Quote not found.'); return; }
    let body = {};
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }

    // --- buy-out line: owner only. The supplier cost + markup are
    // priced server-side; the cost is recorded on the supplier as an
    // invoice automatically, and is stripped from every non-owner
    // response (SENSITIVE_KEYS: supplierCost / supplierMarkupPct).
    if (action === 'buyout-lines') {
      if (user.role !== 'owner') { deny(res, user, 'quote-buyout-lines', 'quotes'); return; }
      // Suppliers are a Pro collection — a Basic edition cannot buy out.
      if (effectiveEdition() === 'basic') { editionDeny(res, user, 'stock'); return; }
      const rules = loadPricingRules();
      if (!rules) {
        sendError(res, 503, 'NOT_PRICED', 'قواعد البيع مش مثبّتة بعد على الخادم.', 'Commercial rules are not installed on the server yet.');
        return;
      }
      const supplierId = typeof body.supplierId === 'string' ? body.supplierId.trim() : '';
      const supplier = supplierId ? db.getRecord('suppliers', supplierId) : null;
      if (!supplier) { sendError(res, 404, 'NOT_FOUND', 'المورد غير موجود.', 'Supplier not found.'); return; }
      const description = typeof body.description === 'string' ? body.description.trim() : '';
      if (!description) { sendError(res, 400, 'VALIDATION', 'اكتب وصف الشغل الخارجي.', 'A description is required for a buy-out line.'); return; }
      const priced = rules.priceBuyoutLine({ supplierCost: body.supplierCost, markupPct: body.markupPct, qty: body.qty });
      if (!priced || !priced.ok) {
        sendError(res, 400, 'VALIDATION', 'تكلفة المورد أو الربح أو الكمية غير صحيحة.', 'Invalid supplier cost, markup or quantity.');
        return;
      }
      const key = idempotencyKey(req, body);
      if (key) {
        const prev = db.getIdempotent(key);
        if (prev) { sendJson(res, 200, prev.body); return; }
      }
      const line = {
        id: newId(), kind: 'buyout',
        supplierId: supplier.id, supplierName: supplier.name || '',
        desc: 'شغل خارجي: ' + description, description,
        qty: String(priced.qty),
        unitPrice: String(priced.unitPrice), total: String(priced.total),
        supplierCost: priced.supplierCost, supplierMarkupPct: priced.markupPct,
      };
      const invoice = {
        number: 'BUYOUT-' + (quote.number || quote.id.slice(0, 8)),
        date: nowIso().slice(0, 10),
        amount: priced.supplierTotalCost, paid: '0',
        kind: 'buyout', quoteId: quote.id, description,
      };
      const updatedSupplier = clone(supplier);
      updatedSupplier.invoices = Array.isArray(updatedSupplier.invoices) ? updatedSupplier.invoices : [];
      updatedSupplier.invoices.push(invoice);
      updatedSupplier.updatedAt = nowIso();
      updatedSupplier.version = (updatedSupplier.version || 1) + 1;
      if (!Array.isArray(quote.lines)) quote.lines = [];
      quote.lines.push(line);
      applyCommercialToQuote(quote);
      quote.updatedAt = nowIso(); quote.version += 1;
      try {
        db.transaction(() => {
          db.updateRecord('suppliers', updatedSupplier);
          db.updateRecord('quotes', quote);
          audit(user.username, 'quote-buyout-line', 'quotes', quote.id,
            'supplier=' + supplier.id + ' cost=' + priced.supplierTotalCost);
          db.bumpRevision();
        });
      } catch (e) {
        sendError(res, 400, 'VALIDATION', 'تعذّرت إضافة بند الشغل الخارجي: ' + (e && e.message), 'Could not add the buy-out line: ' + (e && e.message));
        return;
      }
      broadcastRevision();
      const out = { ok: true, item: sanitizeRecord(user.role, 'quotes', quote), line, revision: db.getRevision() };
      if (key) db.storeIdempotent(key, 201, out);
      sendJson(res, 201, out);
      return;
    }

    // --- request approval: salesperson or owner. The server recomputes
    // the margin from the frozen snapshot — a quote whose margin is
    // fine cannot be pushed into "needs approval" by the client.
    if (action === 'request-approval') {
      if (quote.approval && quote.approval.status === 'pending') {
        sendJson(res, 200, { ok: true, item: sanitizeRecord(user.role, 'quotes', quote), revision: db.getRevision() });
        return;
      }
      const verdict = marginVerdictForQuote(quote);
      if (!verdict.ok) { sendError(res, verdict.status, verdict.code, verdict.messageAr, verdict.messageEn); return; }
      if (!verdict.verdict.needsApproval) {
        sendError(res, 400, 'NOT_BELOW_MARGIN', 'السعر تمام — مش محتاج موافقة.', 'The margin is fine — no approval needed.');
        return;
      }
      quote.approval = {
        status: 'pending',
        requestedBy: user.username, requestedAt: nowIso(),
        note: typeof body.note === 'string' ? body.note : '',
      };
      quote.needsApproval = true;
      quote.updatedAt = nowIso(); quote.version += 1;
      db.updateRecord('quotes', quote);
      audit(user.username, 'quote-approval-request', 'quotes', quote.id, '');
      mutationApplied();
      sendJson(res, 200, { ok: true, item: sanitizeRecord(user.role, 'quotes', quote), revision: db.getRevision() });
      return;
    }

    // --- margin decision: owner only. Approval is recorded (who, when,
    // what) on the quote; a rejection leaves the quote needing approval.
    if (action === 'margin-decision') {
      if (user.role !== 'owner') { deny(res, user, 'quote-margin-decision', 'quotes'); return; }
      const decision = body.decision === 'approved' ? 'approved' : (body.decision === 'rejected' ? 'rejected' : '');
      if (!decision) { sendError(res, 400, 'VALIDATION', 'القرار لازم يكون موافقة أو رفض.', 'decision must be approved or rejected.'); return; }
      if (!quote.approval || quote.approval.status !== 'pending') {
        sendError(res, 400, 'NO_PENDING_APPROVAL', 'مفيش طلب موافقة مستني على العرض ده.', 'There is no pending approval request on this quote.');
        return;
      }
      quote.approval.status = decision;
      quote.approval.decidedBy = user.username; quote.approval.decidedAt = nowIso();
      quote.approval.note = typeof body.note === 'string' ? body.note : (quote.approval.note || '');
      if (decision === 'approved') {
        quote.status = 'approved';
        quote.approvedBy = user.username; quote.approvedAt = nowIso();
        quote.needsApproval = false;
      }
      quote.updatedAt = nowIso(); quote.version += 1;
      db.updateRecord('quotes', quote);
      audit(user.username, 'quote-margin-' + decision, 'quotes', quote.id, '');
      mutationApplied();
      sendJson(res, 200, { ok: true, item: sanitizeRecord(user.role, 'quotes', quote), revision: db.getRevision() });
      return;
    }
  }

  // ---- Phase 6 (v3.0.0) — quote-to-cash loop ----
  // Simple statuses, WhatsApp share + printable quote, payments +
  // who-owes + reminders, delivery note + job ticket, week calendar,
  // the three lifecycle rules and the five owner reports. All money is
  // whole pounds; no endpoint here ever returns a cost, margin or
  // machine price — the shared lifecycle module only works with
  // selling totals. A missing lifecycle module answers 503, never a
  // made-up document.
  function phase6Lifecycle(res) {
    const lc = loadLifecycle();
    if (!lc) {
      sendError(res, 503, 'LIFECYCLE_UNAVAILABLE',
        'وحدة دورة العرض مش مثبّتة بعد على الخادم.', 'Quote lifecycle module is not installed on the server yet.');
      return null;
    }
    return lc;
  }
  function sendHtmlDoc(res, html) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': Buffer.byteLength(html) });
    res.end(html);
  }
  function phase6Shop() {
    const s = getSettings() || {};
    return { shopName: s.shopName || '', phone: s.phone || '', logoDataUrl: s.logoDataUrl || '' };
  }
  function phase6CustomerPhone(quote) {
    if (!quote || !quote.customerId) return '';
    const c = db.getRecord('customers', quote.customerId);
    return (c && c.phone) || '';
  }
  // GET /api/reports — exactly FIVE owner reports (no sixth), JSON or CSV.
  // Owner + accountant only (the salesperson never sees profit/costs).
  if (pathname === '/api/reports' && method === 'GET') {
    if (user.role !== 'owner' && user.role !== 'accountant') { deny(res, user, 'read-reports', 'quotes'); return; }
    const lc = phase6Lifecycle(res); if (!lc) return;
    const from = u.searchParams.get('from') || '';
    const to = u.searchParams.get('to') || '';
    const today = todayStr();
    const reports = lc.computeReports({
      quotes: db.listRecords('quotes'), orders: db.listRecords('orders'),
      customers: db.listRecords('customers'),
      // Stock items live in the ledger table (stock_items), NOT in the
      // generic records table — listRecords('stockItems') would return
      // nothing and the reorder report would always be empty.
      stockItems: db.all('SELECT * FROM stock_items ORDER BY name ASC').map(stockItemToRecord),
      from, to, today,
    });
    const format = (u.searchParams.get('format') || '').toLowerCase();
    const reportKey = u.searchParams.get('report') || '';
    if (format === 'csv') {
      const valid = ['sales', 'profitPerJob', 'bestCustomers', 'whoOwes', 'reorderStock'];
      if (valid.indexOf(reportKey) === -1) {
        sendError(res, 400, 'VALIDATION', 'اسم التقرير غير صحيح — اختر واحدًا من التقارير الخمسة.', 'Unknown report name.'); return;
      }
      const csv = lc.reportCsv(reportKey, reports[reportKey]);
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="print-calc-' + reportKey + '.csv"',
        'Content-Length': Buffer.byteLength(csv),
      });
      res.end(csv);
      return;
    }
    sendJson(res, 200, { ok: true, reports, from, to, revision: db.getRevision() });
    return;
  }
  // GET /api/who-owes — who owes money, oldest first, with ages.
  if (pathname === '/api/who-owes' && method === 'GET') {
    if (user.role !== 'owner' && user.role !== 'accountant') { deny(res, user, 'read-who-owes', 'quotes'); return; }
    const lc = phase6Lifecycle(res); if (!lc) return;
    const rows = lc.whoOwes(db.listRecords('quotes'), db.listRecords('customers'), todayStr());
    sendJson(res, 200, { ok: true, rows, totalRemaining: rows.reduce((s, r) => s + r.remaining, 0), revision: db.getRevision() });
    return;
  }
  // GET /api/calendar/week?date= — simple week calendar, colour by
  // simple status, late items flagged. Quotes for quote-readers, orders
  // for order-readers; production sees orders only.
  if (pathname === '/api/calendar/week' && method === 'GET') {
    const lc = phase6Lifecycle(res); if (!lc) return;
    const date = u.searchParams.get('date') || todayStr();
    const items = [];
    if (canRead(user.role, 'quotes')) {
      for (const q of db.listRecords('quotes')) {
        items.push({ id: q.id, kind: 'quote', number: q.number || '', customerName: q.customerName || '', dueDate: q.dueDate || q.date || '', status: q.status || 'draft' });
      }
    }
    if (canRead(user.role, 'orders')) {
      for (const o of db.listRecords('orders')) {
        items.push({ id: o.id, kind: 'order', number: o.number || '', customerName: o.customerName || '', dueDate: o.dueDate || '', status: o.stage === 'delivered' ? 'delivered' : (o.status || 'new') });
      }
    }
    sendJson(res, 200, { ok: true, calendar: lc.weekCalendar(items, date, todayStr()), revision: db.getRevision() });
    return;
  }
  // GET /api/quotes/expiring — open quotes whose 14-day validity ends
  // within 3 days or already passed.
  if (pathname === '/api/quotes/expiring' && method === 'GET') {
    if (!canRead(user.role, 'quotes')) { deny(res, user, 'read-expiring-quotes', 'quotes'); return; }
    const lc = phase6Lifecycle(res); if (!lc) return;
    sendJson(res, 200, { ok: true, rows: lc.expiringQuotes(db.listRecords('quotes'), todayStr()), revision: db.getRevision() });
    return;
  }
  // GET /api/quotes/:id/share — prefilled Arabic WhatsApp message + link
  // for one quote (selling totals only; the salesperson may use it).
  const shareMatch = pathname.match(/^\/api\/quotes\/([^/]+)\/share$/);
  if (shareMatch && method === 'GET') {
    if (!canRead(user.role, 'quotes')) { deny(res, user, 'read-quote-share', 'quotes'); return; }
    const lc = phase6Lifecycle(res); if (!lc) return;
    const quote = db.getRecord('quotes', decodeURIComponent(shareMatch[1]));
    if (!quote) { sendError(res, 404, 'NOT_FOUND', 'عرض السعر غير موجود.', 'Quote not found.'); return; }
    const shop = phase6Shop();
    const phone = phase6CustomerPhone(quote);
    const message = lc.buildQuoteWhatsAppMessage(quote, shop);
    sendJson(res, 200, {
      ok: true, message, waUrl: lc.quoteWhatsAppUrl(quote, shop, phone),
      validUntil: lc.quoteValidUntil(quote), shopName: shop.shopName,
      total: lc.quoteTotals(quote).total, paid: lc.quoteTotals(quote).paid,
      remaining: lc.quoteTotals(quote).remaining, phone,
      revision: db.getRevision(),
    });
    return;
  }
  // GET /api/quotes/:id/document — printable quote (logo, validity,
  // terms, deposit). HTML, opens the print dialog.
  const quoteDocMatch = pathname.match(/^\/api\/quotes\/([^/]+)\/document$/);
  if (quoteDocMatch && method === 'GET') {
    if (!canRead(user.role, 'quotes')) { deny(res, user, 'read-quote-document', 'quotes'); return; }
    const lc = phase6Lifecycle(res); if (!lc) return;
    const quote = db.getRecord('quotes', decodeURIComponent(quoteDocMatch[1]));
    if (!quote) { sendError(res, 404, 'NOT_FOUND', 'عرض السعر غير موجود.', 'Quote not found.'); return; }
    sendHtmlDoc(res, lc.quoteDocumentHTML(quote, phase6Shop()));
    return;
  }
  // GET /api/quotes/:id/receipt?paymentId= — printable receipt for one
  // payment (latest payment when no id is given).
  const receiptMatch = pathname.match(/^\/api\/quotes\/([^/]+)\/receipt$/);
  if (receiptMatch && method === 'GET') {
    if (!canRead(user.role, 'quotes')) { deny(res, user, 'read-quote-receipt', 'quotes'); return; }
    const lc = phase6Lifecycle(res); if (!lc) return;
    const quote = db.getRecord('quotes', decodeURIComponent(receiptMatch[1]));
    if (!quote) { sendError(res, 404, 'NOT_FOUND', 'عرض السعر غير موجود.', 'Quote not found.'); return; }
    const payments = Array.isArray(quote.payments) ? quote.payments : [];
    const pid = u.searchParams.get('paymentId') || '';
    const payment = (pid && payments.find(p => p.id === pid)) || payments[payments.length - 1];
    if (!payment) { sendError(res, 404, 'NOT_FOUND', 'مفيش دفعة مسجلة على العرض ده بعد.', 'No payment recorded on this quote yet.'); return; }
    sendHtmlDoc(res, lc.receiptHTML(quote, payment, phase6Shop()));
    return;
  }
  // POST /api/quotes/:id/payments — record a deposit / partial payment.
  // Rules (server-enforced): whole pounds, > 0, never more than the
  // remaining balance; a deposit on a draft/sent quote approves it;
  // paying the balance in full marks the quote paid. Every payment also
  // writes a treasury 'in' entry, so the cash book never diverges.
  const payMatch = pathname.match(/^\/api\/quotes\/([^/]+)\/payments$/);
  if (payMatch && method === 'POST') {
    // Recording a payment is money work: owner, salesperson and the
    // accountant may do it (the accountant cannot write quotes in
    // general — PERMS give them treasury only — but taking a customer's
    // payment is their job, so this endpoint allows them explicitly).
    if (user.role !== 'owner' && user.role !== 'salesperson' && user.role !== 'accountant') { deny(res, user, 'quote-payment', 'quotes'); return; }
    const lc = phase6Lifecycle(res); if (!lc) return;
    const quote = db.getRecord('quotes', decodeURIComponent(payMatch[1]));
    if (!quote) { sendError(res, 404, 'NOT_FOUND', 'عرض السعر غير موجود.', 'Quote not found.'); return; }
    let body = {};
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صحيحة.', 'Invalid JSON body.'); return; }
    const applied = lc.applyPaymentToQuote(quote, {
      id: newId(), amount: body.amount,
      method: typeof body.method === 'string' && body.method.trim() ? body.method.trim().slice(0, 40) : 'كاش',
      kind: body.kind === 'payment' ? 'payment' : 'deposit',
      note: typeof body.note === 'string' ? body.note.slice(0, 200) : '',
      date: typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : todayStr(),
    });
    if (!applied.ok) {
      sendError(res, 400, applied.code || 'VALIDATION', applied.messageAr, applied.messageAr);
      return;
    }
    quote.payments = applied.payments;
    quote.paid = String(applied.paid);
    quote.remaining = String(applied.remaining);
    const oldStatus = quote.status;
    quote.status = applied.status;
    quote.history = Array.isArray(quote.history) ? quote.history : [];
    quote.history.push({ at: nowIso(), status: applied.status, note: 'دفعة ' + lc.fmtMoney(applied.payment.amount) + ' (' + (applied.payment.kind === 'deposit' ? 'عربون' : 'دفعة') + ')' + (oldStatus !== applied.status ? ' — الحالة: ' + applied.status : '') });
    quote.updatedAt = nowIso(); quote.version += 1;
    const entry = {
      id: newId(), date: applied.payment.date, type: 'in',
      amount: String(applied.payment.amount), method: applied.payment.method,
      ref: quote.number || quote.id, note: 'دفعة عرض ' + (quote.number || '') + ' — ' + (quote.customerName || ''),
      version: 1, createdAt: nowIso(), updatedAt: nowIso(),
    };
    db.transaction(() => {
      db.updateRecord('quotes', quote);
      db.insertRecord('treasuryEntries', entry);
      audit(user.username, 'quote-payment', 'quotes', quote.id, applied.payment.amount);
      audit(user.username, 'financial-write', 'treasuryEntries', entry.id, 'create');
      db.bumpRevision();
    });
    broadcastRevision();
    sendJson(res, 201, {
      ok: true, item: sanitizeRecord(user.role, 'quotes', quote),
      payment: applied.payment, receipt: { quoteNumber: quote.number || '', customerName: quote.customerName || '', amount: applied.payment.amount, method: applied.payment.method, kind: applied.payment.kind, date: applied.payment.date, total: lc.quoteTotals(quote).total, paid: applied.paid, remaining: applied.remaining },
      revision: db.getRevision(),
    });
    return;
  }
  // GET /api/orders/:id/delivery-note (A4) and /job-ticket (A5, no
  // prices). Production gets the delivery note with its money rows
  // blanked — they never see prices.
  const orderDocMatch = pathname.match(/^\/api\/orders\/([^/]+)\/(delivery-note|job-ticket)$/);
  if (orderDocMatch && method === 'GET') {
    if (!canRead(user.role, 'orders')) { deny(res, user, 'read-order-document', 'orders'); return; }
    const lc = phase6Lifecycle(res); if (!lc) return;
    const order = db.getRecord('orders', decodeURIComponent(orderDocMatch[1]));
    if (!order) { sendError(res, 404, 'NOT_FOUND', 'أمر الشغل غير موجود.', 'Order not found.'); return; }
    const kind = orderDocMatch[2];
    const quote = order.quoteId ? db.getRecord('quotes', order.quoteId) : null;
    if (kind === 'job-ticket') {
      sendHtmlDoc(res, lc.jobTicketHTML(order, quote, phase6Shop()));
      return;
    }
    if (user.role === 'production') {
      sendHtmlDoc(res, lc.deliveryNoteHTML(order, quote, phase6Shop(), { hideMoney: true }));
      return;
    }
    sendHtmlDoc(res, lc.deliveryNoteHTML(order, quote, phase6Shop()));
    return;
  }
  // Phase 6 — when an order is delivered, its quote follows: 'delivered'
  // (or 'paid' when nothing is left to pay). A cancelled or already-paid
  // quote is never rewritten. Best-effort: a missing quote never fails
  // the order action.
  function syncLinkedQuoteOnDelivery(order, actor) {
    try {
      if (!order || !order.quoteId) return;
      const q = db.getRecord('quotes', order.quoteId);
      if (!q || q.status === 'cancelled' || q.status === 'paid') return;
      const lc = loadLifecycle();
      const remaining = lc ? lc.quoteTotals(q).remaining : Number(q.remaining || 0);
      const next = remaining <= 0 ? 'paid' : 'delivered';
      if (q.status === next) return;
      q.status = next;
      q.history = Array.isArray(q.history) ? q.history : [];
      q.history.push({ at: nowIso(), status: next, note: 'تسليم أمر الإنتاج ' + (order.number || '') });
      q.updatedAt = nowIso(); q.version += 1;
      db.updateRecord('quotes', q);
      audit(actor || 'system', 'quote-delivered', 'quotes', q.id, next);
    } catch { /* best-effort only */ }
  }

  // ---- order actions: stage / complete ----
  const orderActionMatch = pathname.match(/^\/api\/orders\/([^/]+)\/(stage|complete)$/);
  if (orderActionMatch && method === 'POST') {
    const orderId = decodeURIComponent(orderActionMatch[1]);
    const action = orderActionMatch[2];
    if (!canWrite(user.role, 'orders')) { deny(res, user, 'order-' + action, 'orders'); return; }
    // Phase 4 — orders are Pro: stage/complete are refused for Basic
    // (the production board is Pro data; role checks above stay intact).
    if (effectiveEdition() === 'basic') { editionDeny(res, user, 'orders'); return; }
    const order = db.getRecord('orders', orderId);
    if (!order) { sendError(res, 404, 'NOT_FOUND', 'أمر الشغل غير موجود.', 'Order not found.'); return; }
    let body = {};
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }

    if (action === 'stage') {
      const stage = typeof body.stage === 'string' ? body.stage : '';
      if (!KANBAN_STAGES.includes(stage)) {
        sendError(res, 400, 'VALIDATION', 'مرحلة غير صحيحة.', 'Unknown stage: ' + stage);
        return;
      }
      order.stage = stage;
      if (stage === 'cancelled') order.status = 'cancelled';
      else if (stage === 'delivered') order.status = 'completed';
      else if (order.status === 'completed' || order.status === 'cancelled') order.status = 'in-progress';
      order.stageHistory = Array.isArray(order.stageHistory) ? order.stageHistory : [];
      order.stageHistory.push({ stage, at: nowIso(), by: user.username, note: typeof body.note === 'string' ? body.note : '' });
      // Phase 6 rule — all stages done → ready: when the history covers
      // every production stage (prepress, printing, finishing, binding,
      // qc), the order is ready even if nobody tapped 'ready' by hand.
      const lcStage = loadLifecycle();
      if (lcStage && stage !== 'ready' && stage !== 'delivered' && stage !== 'cancelled' && lcStage.allStagesDone(order)) {
        order.stage = 'ready';
        order.stageHistory.push({ stage: 'ready', at: nowIso(), by: user.username, note: 'كل المراحل خلصت — جاهز' });
      }
      order.updatedAt = nowIso(); order.version += 1;
      // Cancelling releases whatever is still reserved for the order
      // (paper included) — a cancelled order must not hold stock. One
      // transaction: a failed release leaves the order un-cancelled.
      if (stage === 'cancelled') {
        const inventory = loadInventory();
        if (inventory) {
          try {
            db.transaction(() => {
              inventory.releaseReservation(db.raw, Object.assign({
                orderId, userId: user.accountId,
                idempotencyKey: 'cancel-release-' + orderId,
              }, inventoryOpts(user)));
              db.updateRecord('orders', order);
              audit(user.username, 'order-stage', 'orders', order.id, stage);
              db.bumpRevision();
            });
          } catch (e) {
            sendError(res, 400, 'VALIDATION', 'تعذّر إلغاء الأمر: ' + (e && e.message), 'Cancel failed: ' + (e && e.message));
            return;
          }
          broadcastRevision();
          sendJson(res, 200, { ok: true, item: sanitizeRecord(user.role, 'orders', order), revision: db.getRevision() });
          return;
        }
      }
      db.updateRecord('orders', order);
      // Phase 6: a delivered order moves its quote to 'delivered'/'paid'.
      if (order.stage === 'delivered') syncLinkedQuoteOnDelivery(order, user.username);
      audit(user.username, 'order-stage', 'orders', order.id, stage);
      mutationApplied();
      sendJson(res, 200, { ok: true, item: sanitizeRecord(user.role, 'orders', order), revision: db.getRevision() });
      return;
    }

    // complete: consume actuals + release unused reservations, one tx.
    if (action === 'complete') {
      const inventory = loadInventory();
      const actuals = Array.isArray(body.actuals) ? body.actuals : null;
      const key = idempotencyKey(req, body);
      if (key) {
        const prev = db.getIdempotent(key);
        if (prev) { sendJson(res, 200, prev.body); return; }
      }
      try {
        db.transaction(() => {
          if (inventory) {
            // Paper actuals come from the frozen snapshot (exact sheet
            // counts) when the client sends none for that paper — the
            // frontend sends no per-material actuals at all. Explicit
            // client actuals win per item.
            const byId = new Map();
            for (const p of paperActualsForOrder(order)) byId.set(p.itemId, p);
            if (actuals) {
              for (const a of actuals) {
                if (a && a.itemId && Number(a.qty) > 0) {
                  byId.set(a.itemId, { itemId: a.itemId, qty: Number(a.qty), unit: a.unit || '' });
                }
              }
            }
            const mergedActuals = [...byId.values()];
            if (mergedActuals.length > 0) {
              inventory.consumeActuals(db.raw, Object.assign({
                orderId, actuals: mergedActuals,
                userId: user.accountId, idempotencyKey: key || ('complete-consume-' + orderId),
              }, inventoryOpts(user)));
            }
            // Per-item waste lines, if the client sent them.
            if (Array.isArray(body.wasteItems)) {
              for (const w of body.wasteItems) {
                inventory.recordWaste(db.raw, Object.assign({
                  orderId, itemId: w.itemId, qty: w.qty,
                  userId: user.accountId,
                  idempotencyKey: (key || ('complete-' + orderId)) + ':waste:' + w.itemId,
                }, inventoryOpts(user)));
              }
            }
            inventory.releaseReservation(db.raw, Object.assign({
              orderId, userId: user.accountId,
              idempotencyKey: key || ('complete-release-' + orderId),
            }, inventoryOpts(user)));
          }
          order.stage = 'delivered'; order.status = 'completed';
          order.completedAt = nowIso();
          order.actualQty = typeof body.actualQty === 'number' ? body.actualQty : (order.actualQty ?? null);
          order.waste = typeof body.waste === 'number' ? body.waste : (order.waste ?? null);
          order.reprints = typeof body.reprints === 'number' ? body.reprints : (order.reprints ?? null);
          order.stageHistory = Array.isArray(order.stageHistory) ? order.stageHistory : [];
          order.stageHistory.push({ stage: 'delivered', at: nowIso(), by: user.username, note: 'completed' });
          order.updatedAt = nowIso(); order.version += 1;
          db.updateRecord('orders', order);
          // Phase 6: completing (delivering) the order moves its quote
          // to 'delivered' — or 'paid' when nothing is left to pay.
          syncLinkedQuoteOnDelivery(order, user.username);
          audit(user.username, 'order-complete', 'orders', order.id, '');
          db.bumpRevision();
        });
      } catch (e) {
        sendError(res, 400, 'VALIDATION', 'تعذّر إتمام الأمر: ' + (e && e.message), 'Complete failed: ' + (e && e.message));
        return;
      }
      broadcastRevision();
      const out = { ok: true, item: sanitizeRecord(user.role, 'orders', order), revision: db.getRevision() };
      if (key) db.storeIdempotent(key, 200, out);
      sendJson(res, 200, out);
      return;
    }
  }

  // ---- stock actions (all through server/inventory.js) ----
  const stockMatch = pathname.match(/^\/api\/stock\/(reserve|consume|release|adjust|receive|return|waste)$/);
  if (stockMatch && method === 'POST') {
    const action = stockMatch[1];
    if (!canWrite(user.role, 'stockMovements') && !canWrite(user.role, 'stockItems')) {
      deny(res, user, 'stock-' + action, 'stockMovements'); return;
    }
    // Phase 4 — stock actions are Pro (Basic has no stock).
    if (effectiveEdition() === 'basic') { editionDeny(res, user, 'stock'); return; }
    const inventory = loadInventory();
    if (!inventory) {
      sendError(res, 503, 'INVENTORY_UNAVAILABLE',
        'وحدة المخزون غير مثبّتة بعد على الخادم.', 'Inventory module is not installed on the server yet.');
      return;
    }
    let body = {};
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
    const key = idempotencyKey(req, body);
    if (key) {
      const prev = db.getIdempotent(key);
      if (prev) { sendJson(res, 200, prev.body); return; }
    }
    const base = Object.assign({ userId: user.accountId, idempotencyKey: key || (action + '-' + newId()) }, inventoryOpts(user));
    // Manual adjustments / receipts are owner-only (inventory doc).
    if ((action === 'adjust' || action === 'receive' || action === 'return') && user.role !== 'owner') {
      deny(res, user, 'stock-' + action, 'stockMovements'); return;
    }
    try {
      let result;
      db.transaction(() => {
        if (action === 'reserve') {
          result = inventory.reserve(db.raw, Object.assign({ orderId: body.orderId, items: body.items || [] }, base));
        } else if (action === 'consume') {
          result = inventory.consumeActuals(db.raw, Object.assign({ orderId: body.orderId, actuals: body.actuals || body.items || [] }, base));
        } else if (action === 'release') {
          result = inventory.releaseReservation(db.raw, Object.assign({ orderId: body.orderId }, base));
        } else if (action === 'adjust') {
          if (!body.reason) throw Object.assign(new Error('adjust: reason is required'), { code: 'VALIDATION' });
          result = inventory.adjust(db.raw, Object.assign({ itemId: body.itemId, qty: body.qty, reason: body.reason || '' }, base));
        } else if (action === 'receive') {
          result = inventory.receivePurchase(db.raw, Object.assign({ purchaseOrderId: body.purchaseOrderId, items: body.items || [] }, base));
        } else if (action === 'return') {
          // A return of unused material is a receive-like movement
          // (inventory doc) — never hand-written SQL.
          result = inventory.receivePurchase(db.raw, Object.assign({ purchaseOrderId: body.orderId || body.purchaseOrderId, items: body.items || [] }, base));
        } else if (action === 'waste') {
          result = inventory.recordWaste(db.raw, Object.assign({ orderId: body.orderId, itemId: body.itemId, qty: body.qty }, base));
        }
        audit(user.username, 'stock-' + action, 'stockMovements', body.orderId || body.itemId || '', '');
        db.bumpRevision();
      });
      broadcastRevision();
      const out = { ok: true, result: result || null, revision: db.getRevision() };
      if (key) db.storeIdempotent(key, 200, out);
      sendJson(res, 200, out);
    } catch (e) {
      inventoryErrorToHttp(res, e);
    }
    return;
  }

  // ---- bulk paper prices (Phase 5, Worker 4) -----------------------
  // One screen edits MANY paper prices at once. Owner only. Body:
  // { prices: [{ paperId | paperName, pricePerUnit, effectiveDate }] }.
  // A row for a date that already has a price replaces that date's
  // price (same rule as /api/import); unknown papers and bad rows are
  // reported in `errors` (Arabic, paper + reason) and skipped — never
  // invented, never silently dropped. The global licence read-only
  // gate above already refuses this write when the licence is expired.
  if (pathname === '/api/papers/bulk-prices' && method === 'POST') {
    if (user.role !== 'owner') { deny(res, user, 'bulk-paper-prices', 'papers'); return; }
    let body;
    try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
    const rows = Array.isArray(body.prices) ? body.prices : (Array.isArray(body.rows) ? body.rows : null);
    if (!rows) {
      sendError(res, 400, 'VALIDATION', 'أسعار الورق مطلوبة (مصفوفة prices).', 'prices (array) is required.');
      return;
    }
    if (rows.length > 500) {
      sendError(res, 400, 'VALIDATION', 'أقصى عدد أسعار في المرة الواحدة 500.', 'At most 500 prices per request.');
      return;
    }
    const errors = [];
    let updated = 0;
    let skipped = 0;
    const normName = (s) => String(s == null ? '' : s).trim().toLowerCase();
    try {
      db.transaction(() => {
        const byId = new Map(db.listRecords('papers').map(p => [p.id, p]));
        const byName = new Map(db.listRecords('papers').map(p => [normName(p.name), p]));
        for (const r of rows) {
          if (!r || typeof r !== 'object') { errors.push('صف غير صالح — متخطّي.'); skipped++; continue; }
          const paper = (typeof r.paperId === 'string' && byId.get(r.paperId)) ||
            (typeof r.paperName === 'string' && byName.get(normName(r.paperName))) || null;
          if (!paper) {
            errors.push('ورق «' + (r.paperName || r.paperId || '') + '»: مش موجود — متخطّي.');
            skipped++;
            continue;
          }
          const eff = typeof r.effectiveDate === 'string' ? r.effectiveDate.trim() : '';
          if (!/^\d{4}-\d{2}-\d{2}$/.test(eff) || Number.isNaN(Date.parse(eff))) {
            errors.push('ورق «' + paper.name + '»: تاريخ السريان مش صحيح — متخطّي.');
            skipped++;
            continue;
          }
          const n = Number(r.pricePerUnit);
          if (r.pricePerUnit === '' || r.pricePerUnit == null || !Number.isFinite(n) || n < 0) {
            errors.push('ورق «' + paper.name + '»: السعر لازم يكون رقماً لا يقل عن صفر — متخطّي.');
            skipped++;
            continue;
          }
          const prices = Array.isArray(paper.prices) ? paper.prices.slice() : [];
          const entry = { effectiveDate: eff, pricePerUnit: String(r.pricePerUnit) };
          const idx = prices.findIndex(x => x && x.effectiveDate === eff);
          if (idx >= 0) prices[idx] = entry; else prices.push(entry);
          prices.sort((a, b) => (a.effectiveDate < b.effectiveDate ? -1 : a.effectiveDate > b.effectiveDate ? 1 : 0));
          const next = Object.assign({}, paper, {
            prices, approximate: false, updatedAt: nowIso(),
            version: (typeof paper.version === 'number' ? paper.version : 1) + 1,
          });
          db.updateRecord('papers', next);
          byId.set(paper.id, next);
          byName.set(normName(paper.name), next);
          updated++;
        }
      });
    } catch (e) {
      sendError(res, 500, 'INTERNAL', 'فشل حفظ الأسعار.', 'Failed to save prices: ' + e.message);
      return;
    }
    audit(user.username, 'bulk-paper-prices', 'papers', '', 'updated=' + updated + ' skipped=' + skipped);
    mutationApplied();
    sendJson(res, 200, { ok: true, updated, skipped, errors, revision: db.getRevision() });
    return;
  }

  // ---- generic collections ----
  const collMatch = pathname.match(/^\/api\/([A-Za-z]+)(?:\/([^/]+))?$/);
  if (collMatch) {
    const coll = collMatch[1];
    const id = collMatch[2] ? decodeURIComponent(collMatch[2]) : null;
    if (!COLLECTIONS.includes(coll)) {
      sendError(res, 404, 'NOT_FOUND', 'مجموعة غير معروفة.', 'Unknown collection.');
      return;
    }
    // 'settings' is handled by its own endpoint above (single document).
    if (coll === 'settings') {
      sendError(res, 404, 'NOT_FOUND', 'استخدم /api/settings.', 'Use /api/settings.');
      return;
    }
    // Phase 4 (v3.0.0) — edition gate: Pro-only collections are refused
    // for a Basic edition, read AND write, AFTER the role checks below
    // (this check runs before any branch, so it covers GET/POST/PUT/
    // DELETE alike). Trial and Pro see zero change here.
    if (effectiveEdition() === 'basic' && PRO_COLLECTIONS.has(coll)) {
      editionDeny(res, user, PRO_COLLECTION_FEATURE[coll] || coll);
      return;
    }
    const isAppendOnly = APPEND_ONLY.includes(coll);

    // stockItems / stockMovements live in the inventory ledger tables.
    if (coll === 'stockItems' || coll === 'stockMovements') {
      await handleStockCollection(req, res, u, coll, id, user);
      return;
    }

    if (method === 'GET' && !id) {
      if (!canRead(user.role, coll)) { deny(res, user, 'read-' + coll, coll); return; }
      let items = db.listRecords(coll);
      // Papers show ledger quantities once provisioned (see the
      // paper-stock sync note above ensurePaperStockItem): the ledger
      // is the source of truth, the paper record only holds the seed.
      if (coll === 'papers') {
        const map = paperStockMap();
        items = items.map(p => withPaperPricedFlag(applyPaperLedgerQuantities(p, map)));
      }
      const q = u.searchParams.get('q');
      if (q) {
        const needle = q.toLowerCase();
        items = items.filter(it => JSON.stringify(it).toLowerCase().includes(needle));
      }
      const total = items.length;
      const offset = Math.max(0, parseInt(u.searchParams.get('offset') || '0', 10) || 0);
      const limit = Math.min(1000, Math.max(1, parseInt(u.searchParams.get('limit') || '200', 10) || 200));
      items = items.slice(offset, offset + limit);
      sendJson(res, 200, { ok: true, items: sanitizeList(user.role, coll, items), total, revision: db.getRevision() });
      return;
    }
    if (method === 'GET' && id) {
      if (!canRead(user.role, coll)) { deny(res, user, 'read-' + coll, coll); return; }
      let rec = db.getRecord(coll, id);
      if (!rec) { sendError(res, 404, 'NOT_FOUND', 'السجل غير موجود.', 'Record not found.'); return; }
      if (coll === 'papers') rec = withPaperPricedFlag(paperWithLedgerQuantities(rec));
      sendJson(res, 200, { ok: true, item: sanitizeRecord(user.role, coll, rec), revision: db.getRevision() });
      return;
    }
    if (method === 'POST' && !id) {
      if (!canWrite(user.role, coll)) { deny(res, user, 'write-' + coll, coll); return; }
      // Phase 3 role gap (same as the PUT restriction below):
      // production writes orders ONLY through /stage and /complete.
      if (coll === 'orders' && user.role === 'production') {
        deny(res, user, 'write-orders-post', 'orders'); return;
      }
      let body;
      try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        sendError(res, 400, 'VALIDATION', 'كائن السجل مطلوب.', 'Record object required.');
        return;
      }
      const key = idempotencyKey(req, body);
      if (key) {
        const prev = db.getIdempotent(key);
        if (prev) { sendJson(res, 200, prev.body); return; } // repeat: 200 + stored result
      }
      const rec = clone(body);
      delete rec.mutationId; delete rec.clientId; delete rec.idempotencyKey;
      rec.id = (typeof rec.id === 'string' && rec.id.trim()) ? rec.id.trim() : newId();
      if (db.getRecord(coll, rec.id)) {
        sendError(res, 409, 'CONFLICT', 'يوجد سجل بهذا المعرف بالفعل.', 'A record with this id already exists.');
        return;
      }
      rec.version = 1;
      rec.createdAt = nowIso(); rec.updatedAt = nowIso();
      // ---- Phase 2 fix-first (Fix 1): every saved quote carries a
      // frozen pricing snapshot. The owner/wizard path already freezes
      // one locally (kept as-is). A salesperson's quote arrives WITHOUT
      // one (the snapshot would expose costs), so when the record
      // carries quoteInputs the server builds the full snapshot itself
      // from SERVER records and freezes it before persisting — any
      // client-supplied snapshot is discarded, never trusted. The
      // server-computed total is authoritative: a mismatched client
      // total is overwritten with it. A build failure (e.g. paper lost
      // its price between pricing and saving) rejects the save instead
      // of storing a snapshot-less quote. Quotes without quoteInputs
      // (manual products, legacy) save exactly as before — except
      // Sales Mode multi-line quotes from a non-owner, which get
      // per-line snapshots from the block below (Phase 5 fix-first).
      if (coll === 'quotes' && rec.quoteInputs && typeof rec.quoteInputs === 'object' && !Array.isArray(rec.quoteInputs)) {
        const hasLocalSnapshot = rec.snapshot && typeof rec.snapshot === 'object' && rec.snapshot.spec;
        if (!(hasLocalSnapshot && user.role === 'owner')) {
          delete rec.snapshot;
          const builtSnap = buildServerQuoteSnapshot(rec.quoteInputs);
          if (!builtSnap.ok) { sendError(res, builtSnap.status, builtSnap.code, builtSnap.messageAr, builtSnap.messageEn); return; }
          rec.snapshot = builtSnap.snapshot;
          if (rec.total === undefined || String(rec.total) !== String(builtSnap.total)) {
            rec.total = String(builtSnap.total);
            rec.remaining = String(builtSnap.total - Number(rec.paid || 0));
          }
        }
      }
      // Phase 5 fix-first (Fix 2): frozen snapshots for MULTI-LINE
      // Sales Mode quotes. A multi-line quote has no single quoteInputs
      // (each line is its own job), so the block above cannot cover it
      // — conversion fell back to reserving 1 unit per paper line. For
      // a NON-OWNER save, every engine line now gets its own frozen
      // snapshot built server-side (buildLineSnapshot); the line total
      // becomes the server total and the quote totals are recomputed
      // from the lines. A client-sent lineSnapshots is discarded,
      // never trusted. An engine line that cannot be priced rejects
      // the save (400 NOT_PRICED) instead of storing it snapshot-less.
      // The owner's multi-line quotes keep their local math exactly as
      // before (their lines carry typed prices the engine has no
      // record of, e.g. a per-sheet print price).
      else if (coll === 'quotes' && user.role !== 'owner' && Array.isArray(rec.lines) && rec.lines.length) {
        delete rec.lineSnapshots;
        const lineSnapshots = [];
        let anyEngine = false;
        for (let i = 0; i < rec.lines.length; i++) {
          const line = rec.lines[i] || {};
          const builtLine = buildLineSnapshot(line);
          if (!builtLine.ok) { sendError(res, builtLine.status, builtLine.code, builtLine.messageAr, builtLine.messageEn); return; }
          if (builtLine.kind === 'engine') {
            anyEngine = true;
            lineSnapshots.push({ lineIndex: i, jobType: line.jobType || rec.jobType || '', kind: 'engine', snapshot: builtLine.snapshot, total: builtLine.total });
            rec.lines[i] = Object.assign({}, line, { total: String(builtLine.total) });
          } else {
            lineSnapshots.push({ lineIndex: i, jobType: line.jobType || rec.jobType || '', kind: 'manual', snapshot: null, total: Number(line.total) || 0 });
          }
        }
        if (anyEngine) {
          rec.lineSnapshots = lineSnapshots;
          const recomputed = recomputeMultiLineTotals(rec);
          rec.subtotal = String(recomputed.sub);
          rec.discount = String(recomputed.disc);
          rec.vatAmount = String(recomputed.vat);
          rec.total = String(recomputed.total);
          rec.remaining = String(recomputed.total - Number(rec.paid || 0));
        }
      }
      // Phase 5 (Worker 3) — commercial rules: an engine-priced quote
      // gets its selling total recomputed server-side (rounding,
      // minimum job price, rush, delivery, VAT) and its margin
      // guardrail verdict. Manual / legacy quotes (no snapshot) keep
      // their own totals, exactly as before.
      if (coll === 'quotes' && rec.snapshot) {
        applyCommercialToQuote(rec);
      }
      if (coll === 'orders') {
        rec.status = rec.status || 'new';
        rec.stage = rec.stage || 'new';
        if (!Array.isArray(rec.stageHistory)) {
          rec.stageHistory = [{ stage: rec.stage, at: nowIso(), by: user.username, note: '' }];
        }
      }
      // Phase 6 (v3.0.0) — forward-only status migration on write: a
      // legacy 'accepted' quote is stored as 'approved'. 'converted'
      // is deliberately kept stored as-is (it records the order that
      // was created from the quote); readers map it to 'in-progress'.
      if (coll === 'quotes' && typeof rec.status === 'string') {
        const lcW = loadLifecycle();
        if (lcW) rec.status = lcW.normalizeQuoteStatus(rec.status);
      }
      db.insertRecord(coll, rec);
      if (coll !== 'auditLog') {
        audit(user.username, 'create', coll, rec.id, '');
        if (coll === 'treasuryEntries' || coll === 'salaryPayments') {
          audit(user.username, 'financial-write', coll, rec.id, 'create');
        }
      }
      mutationApplied();
      const out = { ok: true, item: sanitizeRecord(user.role, coll, coll === 'papers' ? withPaperPricedFlag(rec) : rec), revision: db.getRevision() };
      if (key) db.storeIdempotent(key, 201, out);
      sendJson(res, 201, out);
      return;
    }
    if (method === 'PUT' && id) {
      if (isAppendOnly) {
        sendError(res, 405, 'READ_ONLY', 'لا يمكن تعديل ' + coll + ' (سجل إلحاقي فقط).', coll + ' entries cannot be edited (append-only).');
        return;
      }
      if (!canWrite(user.role, coll)) { deny(res, user, 'write-' + coll, coll); return; }
      // Phase 3 role gap: production may WRITE orders only through the
      // dedicated /stage and /complete actions. A generic PUT would let
      // a production user rewrite ANY order field — including prices
      // and totals they are never allowed to see. The client never
      // generic-PUTs orders (it uses orderStage/orderComplete only).
      if (coll === 'orders' && user.role === 'production') {
        deny(res, user, 'write-orders-put', 'orders'); return;
      }
      let body;
      try { body = await readBody(req); } catch { sendError(res, 400, 'VALIDATION', 'بيانات غير صالحة.', 'Invalid JSON body.'); return; }
      const rec = db.getRecord(coll, id);
      if (!rec) { sendError(res, 404, 'NOT_FOUND', 'السجل غير موجود.', 'Record not found.'); return; }
      const key = idempotencyKey(req, body);
      if (key) {
        const prev = db.getIdempotent(key);
        if (prev) { sendJson(res, 200, prev.body); return; }
      }
      if (typeof body.baseVersion !== 'number') {
        sendError(res, 400, 'BASE_VERSION_REQUIRED', 'baseVersion مطلوب للتعديل.', 'baseVersion is required for updates.');
        return;
      }
      if (body.baseVersion !== rec.version) {
        const out = {
          ok: false,
          error: { code: 'CONFLICT', messageAr: 'تغيّر السجل من شخص آخر. أعد التحميل وحاول مجدداً.', messageEn: 'Record changed by someone else. Reload and try again.', message: 'Record changed by someone else. Reload and try again.' },
          current: sanitizeRecord(user.role, coll, rec),
        };
        if (key) db.storeIdempotent(key, 409, out);
        sendJson(res, 409, out);
        return;
      }
      const updates = clone(body);
      delete updates.mutationId; delete updates.clientId; delete updates.idempotencyKey;
      delete updates.baseVersion; delete updates.id; delete updates.version; delete updates.createdAt;
      // Phase 6 (v3.0.0) — same forward-only migration as POST: a legacy
      // 'accepted' status is stored as 'approved' from now on.
      if (coll === 'quotes' && typeof updates.status === 'string') {
        const lcW = loadLifecycle();
        if (lcW) updates.status = lcW.normalizeQuoteStatus(updates.status);
      }
      // ---- Phase 2 fix-first (Fix 1): a frozen engine snapshot is
      // server-owned. Once a quote carries snapshot.spec, no client
      // update may rewrite it — the pre-convert PUT from
      // convertLegacyQuote (which attaches 1-unit fallback materials)
      // must not clobber the exact frozen materials. Legacy quotes
      // without a spec snapshot keep the old behaviour (their
      // snapshot.materials may still be set by the client).
      if (coll === 'quotes' && rec.snapshot && rec.snapshot.spec && updates.snapshot !== undefined) {
        delete updates.snapshot;
      }
      // Phase 5 fix-first (Fix 2): the per-line frozen snapshots are
      // server-owned too. Once a quote carries lineSnapshots, no
      // client update may rewrite them — same rule as the single
      // snapshot above.
      if (coll === 'quotes' && rec.lineSnapshots && updates.lineSnapshots !== undefined) {
        delete updates.lineSnapshots;
      }
      for (const k of Object.keys(updates)) rec[k] = updates[k];
      rec.updatedAt = nowIso(); rec.version += 1;
      // Phase 5 (Worker 3) — commercial rules: re-apply on every quote
      // update that carries an engine snapshot (e.g. the client changed
      // rush / delivery / VAT, or a buy-out line was added). The total
      // stays server-computed; a client total is never trusted.
      if (coll === 'quotes' && rec.snapshot) {
        applyCommercialToQuote(rec);
      }
      // A paper onHand change also moves the linked ledger row (same
      // transaction, so the record and the ledger never diverge). The
      // frontend sends onHand as a string; non-numeric or negative
      // values are rejected. No linked row yet = unprovisioned paper:
      // the PUT only stores the seed for the next convert.
      if (coll === 'papers' && updates.onHand !== undefined) {
        const newOnHand = Number(updates.onHand);
        if (!Number.isFinite(newOnHand) || newOnHand < 0) {
          sendError(res, 400, 'VALIDATION', 'كمية الورق غير صحيحة.', 'Invalid paper onHand.');
          return;
        }
        // Store the quantity as a number (the Stock UI sends a string);
        // the ledger seed/delta below uses the same numeric value.
        rec.onHand = newOnHand;
        try {
          db.transaction(() => {
            db.updateRecord(coll, rec);
            syncPaperStockDelta(rec.id, newOnHand, user);
          });
        } catch (e) {
          if ((e && e.code === 'INSUFFICIENT_STOCK') || /insufficient stock/i.test((e && e.message) || '')) {
            sendError(res, 409, 'INSUFFICIENT_STOCK', 'لا يمكن تخفيض مخزون الورق دون الكمية المحجوزة لأوامر جارية.', 'Cannot reduce paper stock below the reserved quantity.');
          } else {
            sendError(res, 400, 'VALIDATION', 'تعذّر تحديث مخزون الورق: ' + (e && e.message), 'Paper stock update failed: ' + (e && e.message));
          }
          return;
        }
      } else {
        db.updateRecord(coll, rec);
      }
      audit(user.username, 'update', coll, rec.id, '');
      if (coll === 'treasuryEntries' || coll === 'salaryPayments') {
        audit(user.username, 'financial-write', coll, rec.id, 'update');
      }
      mutationApplied();
      const outRec = coll === 'papers' ? withPaperPricedFlag(paperWithLedgerQuantities(rec)) : rec;
      const out = { ok: true, item: sanitizeRecord(user.role, coll, outRec), revision: db.getRevision() };
      if (key) db.storeIdempotent(key, 200, out);
      sendJson(res, 200, out);
      return;
    }
    if (method === 'DELETE' && id) {
      if (isAppendOnly) {
        sendError(res, 405, 'READ_ONLY', 'لا يمكن حذف ' + coll + ' (سجل إلحاقي فقط).', coll + ' entries cannot be deleted (append-only).');
        return;
      }
      if (!canWrite(user.role, coll)) { deny(res, user, 'write-' + coll, coll); return; }
      // Phase 3 role gap (same as the PUT restriction above):
      // production writes orders ONLY through /stage and /complete.
      if (coll === 'orders' && user.role === 'production') {
        deny(res, user, 'write-orders-delete', 'orders'); return;
      }
      const rec = db.getRecord(coll, id);
      if (!rec) { sendError(res, 404, 'NOT_FOUND', 'السجل غير موجود.', 'Record not found.'); return; }
      const qv = u.searchParams.get('baseVersion');
      if (qv !== null) {
        const baseVersion = parseInt(qv, 10);
        if (!Number.isNaN(baseVersion) && baseVersion !== rec.version) {
          sendJson(res, 409, {
            ok: false,
            error: { code: 'CONFLICT', messageAr: 'تغيّر السجل من شخص آخر. أعد التحميل وحاول مجدداً.', messageEn: 'Record changed by someone else. Reload and try again.', message: 'Record changed by someone else. Reload and try again.' },
            current: sanitizeRecord(user.role, coll, rec),
          });
          return;
        }
      }
      db.deleteRecord(coll, id);
      audit(user.username, 'delete', coll, rec.id, '');
      mutationApplied();
      sendJson(res, 200, { ok: true, revision: db.getRevision() });
      return;
    }
    sendError(res, 405, 'METHOD_NOT_ALLOWED', 'طريقة غير مسموحة.', 'Method not allowed.');
    return;
  }

  sendError(res, 404, 'NOT_FOUND', 'غير موجود.', 'Not found.');
}

// ------------------------------------------------------------- --check ------
function runCheck() {
  let failures = 0;
  const check = (label, ok, detail) => {
    console.log((ok ? 'PASS' : 'FAIL') + '  ' + label + (detail ? ' — ' + detail : ''));
    if (!ok) failures += 1;
  };
  console.log('Print Calc Pro Server v' + VERSION + ' — --check');
  console.log('Data dir: ' + DATA_DIR);
  console.log('Database: ' + DB_PATH);
  const jsonPath = path.join(DATA_DIR, 'db.json');
  if (!fs.existsSync(DB_PATH)) {
    if (fs.existsSync(jsonPath)) {
      console.log('NOTE  SQLite database not created yet; a v1 db.json is present and will be migrated on first run.');
    } else {
      console.log('NOTE  Database not created yet (first run will seed it). Nothing else to validate.');
    }
    console.log('CHECK OK (no database yet)');
    process.exit(0);
  }
  const { DatabaseSync } = require('node:sqlite');
  let raw;
  try { raw = new DatabaseSync(DB_PATH, { readOnly: true }); }
  catch (e) { console.log('FAIL  open database — ' + e.message); console.log('CHECK FAILED'); process.exit(1); }
  try {
    const integrity = raw.prepare('PRAGMA integrity_check').get();
    check('integrity_check ok', integrity && integrity.integrity_check === 'ok');
    const schemaRow = raw.prepare('SELECT MAX(version) v FROM schema_migrations').get();
    check('schema migrations applied', schemaRow && schemaRow.v === SCHEMA_VERSION, 'version=' + (schemaRow && schemaRow.v));
    const papers = raw.prepare("SELECT COUNT(*) c FROM records WHERE collection='papers'").get().c;
    check('papers seeded (130)', papers === 130, papers + ' papers');
    const owners = raw.prepare("SELECT COUNT(*) c FROM accounts WHERE role='owner' AND disabled=0").get().c;
    const totalAccounts = raw.prepare('SELECT COUNT(*) c FROM accounts').get().c;
    // Phase 3: a fresh DB seeds NO accounts — first run creates the
    // owner via POST /api/first-run/owner. So "no accounts at all" is
    // a valid state, not a failure; only a DB WITH accounts but NO
    // owner is a problem.
    check('owner account exists (or first run — no accounts yet)',
      owners >= 1 || totalAccounts === 0,
      owners + ' owner(s), ' + totalAccounts + ' account(s) total');
    const priced = raw.prepare(
      "SELECT COUNT(*) c FROM records WHERE collection='papers' AND json_extract(data, '$.prices') IS NOT NULL AND json_array_length(json_extract(data, '$.prices')) > 0"
    ).get().c;
    check('paper prices start empty', priced === 0, priced + ' papers have prices');
    const revision = raw.prepare("SELECT value FROM meta WHERE key='revision'").get();
    check('revision is a number', revision && !Number.isNaN(parseInt(revision.value, 10)), 'revision=' + (revision && revision.value));
    const rem = raw.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table' AND name='remembered_sessions'").get();
    check('remembered_sessions table exists', rem && rem.c === 1, '');
    const deviceId = raw.prepare("SELECT value FROM meta WHERE key='device_id'").get();
    check('deviceId present', !!(deviceId && deviceId.value), '');
    const lic = raw.prepare("SELECT value FROM meta WHERE key='license'").get();
    if (lic) {
      const parsed = safeJsonParse(lic.value);
      if (parsed.ok && parsed.value && parsed.value.key) {
        // verifyLicenseKey reads settings via getSettings(), which falls
        // back to defaults when db is not open (check mode).
        const v = verifyLicenseKey(parsed.value.key, deviceId ? deviceId.value : null);
        check('stored license key still verifies', v.ok, v.status);
      } else {
        console.log('NOTE  No paid license stored (trial mode).');
      }
    }
  } catch (e) {
    // A corrupt database throws on the first read (node:sqlite raises
    // ERR_SQLITE_ERROR 'file is not a database'). The installer greps
    // for CHECK FAILED and uses the exit code to roll back, so report
    // it cleanly instead of crashing with a stack trace.
    console.log('FAIL  read database — ' + e.message);
    console.log('CHECK FAILED');
    process.exit(1);
  } finally {
    raw.close();
  }
  console.log(failures === 0 ? 'CHECK OK' : 'CHECK FAILED (' + failures + ' failure(s))');
  process.exit(failures === 0 ? 0 : 1);
}

// -------------------------------------------------------------- startup -----
function lanIPv4() {
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) {
    for (const info of ifs[name] || []) {
      if (info.family === 'IPv4' && !info.internal) return info.address;
    }
  }
  return null;
}

// ---- LAN sharing (multi-PC): the "run on other devices" screen ----
// The server always starts on localhost (single-PC default). The owner
// can switch it to listen on the local network (0.0.0.0) from the app,
// and switch it back with one click. Rebinding closes the listener and
// re-opens it on the new host; non-local sockets are dropped when
// sharing stops, local ones are kept.
let httpServer = null; // set in start()
let lanSharing = false; // true while listening on 0.0.0.0
const lanSockets = new Set(); // live TCP sockets, for a clean rebind

function lanAddresses() {
  const out = [];
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) {
    for (const info of ifs[name] || []) {
      if (info.family === 'IPv4' && !info.internal) {
        out.push({ ip: info.address, url: 'http://' + info.address + ':' + PORT + '/' });
      }
    }
  }
  return out;
}

function deviceLabel(ua) {
  const s = String(ua || '');
  let osName = 'جهاز';
  if (/Windows NT/i.test(s)) osName = 'ويندوز';
  else if (/Android/i.test(s)) osName = 'أندرويد';
  else if (/iPhone|iPad/i.test(s)) osName = 'آيفون/آيباد';
  else if (/Mac OS X/i.test(s)) osName = 'ماك';
  else if (/Linux/i.test(s)) osName = 'لينكس';
  let browser = '';
  if (/Edg\//i.test(s)) browser = 'إيدج';
  else if (/Chrome\//i.test(s)) browser = 'كروم';
  else if (/Firefox\//i.test(s)) browser = 'فايرفوكس';
  else if (/Safari\//i.test(s) && !/Chrome\//i.test(s)) browser = 'سفاري';
  return browser ? (osName + ' — ' + browser) : osName;
}

function isLocalIp(ip) {
  const v = String(ip || '');
  return v === '127.0.0.1' || v === '::1' || v === '::ffff:127.0.0.1' || v === 'unknown';
}

function listDevices(currentToken) {
  const now = Date.now();
  const out = [];
  const seenHashes = new Set();
  for (const [token, sess] of [...sessions]) {
    if (now > sess.expiresAt) { sessions.delete(token); if (sess.remembered) deleteRememberedSession(token); continue; }
    if (sess.remembered) seenHashes.add(rememberedTokenHash(token));
    const acc = db.getAccountByUsername(sess.username);
    const entry = {
      username: sess.username,
      displayName: (acc && acc.displayName) || sess.username,
      role: (acc && acc.role) || '',
      ip: sess.ip || 'unknown',
      device: deviceLabel(sess.userAgent),
      lastSeen: new Date(sess.lastSeen || sess.createdAt || now).toISOString(),
      current: token === currentToken,
      remembered: !!sess.remembered,
    };
    if (sess.remembered) {
      // The row id lets the owner revoke this device from the list.
      const row = getRememberedSession(token);
      if (row) entry.id = row.id;
    }
    out.push(entry);
  }
  // Remembered devices that have not connected since the last restart
  // are not in the live map — show them from SQLite too, so the owner
  // can still revoke a lost phone from the devices list.
  for (const row of listRememberedSessions()) {
    if (seenHashes.has(row.token_hash)) continue;
    if (Date.now() > new Date(row.expires_at).getTime()) continue;
    const acc = db.getAccountByUsername(row.username);
    out.push({
      id: row.id,
      username: row.username,
      displayName: (acc && acc.displayName) || row.username,
      role: (acc && acc.role) || '',
      ip: row.ip || 'unknown',
      device: row.device_label || deviceLabel(row.user_agent),
      lastSeen: row.last_seen,
      current: false,
      remembered: true,
    });
  }
  out.sort((a, b) => (a.current ? -1 : b.current ? 1 : 0));
  return out;
}

function lanInfo(currentToken) {
  const addrs = lanAddresses();
  return {
    ok: true, sharing: lanSharing, port: PORT,
    addresses: addrs,
    url: addrs.length ? addrs[0].url : null,
    devices: listDevices(currentToken),
    revision: db.getRevision(),
  };
}

function setLanSharing(want) {
  // v3.0.0 — TRUE BIND. Default 127.0.0.1: the socket is not reachable
  // from any other device, period. Sharing ON rebinds to 0.0.0.0.
  // The rebind runs 500ms after the toggle so the HTTP response that
  // triggered it is safely out first (the toggle itself never shows
  // an error). The socket filter in the 'connection' handler stays as
  // defence-in-depth: non-local sockets are dropped while sharing is
  // off even if the bind ever failed to narrow.
  want = !!want;
  if (want === lanSharing) return Promise.resolve(lanSharing);
  lanSharing = want;
  try { mutationApplied(); } catch { /* ignore */ }
  setTimeout(() => { rebindForSharing(); }, 500);
  return Promise.resolve(lanSharing);
}

// Close the listener and re-open it on the host that matches the
// current sharing flag. Retries a few times: if the rebind keeps
// failing, the last resort is to listen again on the previous host
// so the app stays up (and the failure is logged loudly). The
// socket filter still enforces "sharing off" correctly in that case.
function rebindForSharing() {
  if (!httpServer) return;
  const wantHost = lanSharing ? '0.0.0.0' : '127.0.0.1';
  const prevHost = lanSharing ? '127.0.0.1' : '0.0.0.0';
  const server = httpServer;
  let attempts = 0;
  const listenOn = (host, onDone) => {
    attempts += 1;
    const onErr = (err) => {
      console.error('[server] rebind to ' + host + ' failed: ' + err.message);
      if (attempts < 3) {
        setTimeout(() => listenOn(host, onDone), 500).unref();
      } else if (host !== prevHost) {
        console.error('[server] rebind failed 3 times — falling back to ' + prevHost + ' so the app stays up');
        attempts = 0;
        listenOn(prevHost, onDone);
      } else if (onDone) onDone(false);
    };
    try {
      server.once('error', onErr);
      server.listen(PORT, host, () => {
        server.removeListener('error', onErr);
        console.log('[server] listening on ' + host + ':' + PORT + ' (LAN sharing ' + (lanSharing ? 'ON' : 'OFF') + ')');
        if (!lanSharing) {
          for (const sock of [...lanSockets]) {
            try { if (!isLocalIp(sock.remoteAddress || '')) sock.destroy(); } catch { /* ignore */ }
          }
        }
        if (onDone) onDone(true);
      });
    } catch (e) {
      server.removeListener('error', onErr);
      console.error('[server] rebind to ' + host + ' threw: ' + e.message);
      if (onDone) onDone(false);
    }
  };
  try {
    server.close(() => { listenOn(wantHost); });
    if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
    // Safety net: if close() never fires (a stuck socket), retry the
    // listen after 2s — listenOn guards against a double listen via
    // the error handler + attempts, and the app must not stay down.
    setTimeout(() => {
      try { if (!server.listening) listenOn(wantHost); } catch { /* ignore */ }
    }, 2000).unref();
  } catch (e) {
    console.error('[server] rebind failed: ' + e.message);
  }
}

function start() {
  setupFileLogging();
  // Top-level guard (v3.0.0): log and exit non-zero so the tray
  // launcher watchdog restarts the server, instead of hanging.
  process.on('uncaughtException', (err) => {
    console.error('[server] uncaught exception:', err && err.stack ? err.stack : err);
    try { if (db) db.close(); } catch { /* ignore */ }
    removePidFile();
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[server] unhandled rejection:', reason && reason.stack ? reason.stack : reason);
    try { if (db) db.close(); } catch { /* ignore */ }
    removePidFile();
    process.exit(1);
  });
  ensureDir(DATA_DIR);
  ensureDir(BACKUP_DIR);
  // Corrupt-DB auto-restore (v3.0.0): check the live database BEFORE
  // opening it; a corrupt file is preserved and the latest good backup
  // is restored in its place (see db.js ensureHealthyDatabase). The
  // owner is told in plain Arabic via the /api/health dbRestored flag.
  const dbHealth = ensureHealthyDatabase(DATA_DIR);
  if (dbHealth.restored) {
    if (dbHealth.fresh) console.log('[server] database was corrupt and no good backup existed — starting fresh (seeded). The corrupt file was kept as ' + dbHealth.corruptName + '.');
    else console.log('[server] database was corrupt — restored the latest good backup (' + dbHealth.backupName + ', ' + dbHealth.backupDate + '). The corrupt file was kept as ' + dbHealth.corruptName + '.');
  } else if (!dbHealth.ok) {
    console.error('[server] database health check failed (' + dbHealth.error + ') — trying a normal open anyway.');
  }
  db = openDatabase(DATA_DIR);
  const info = db.info || {};
  // App lock (Phase 3): when the owner enabled it, the server starts
  // locked — remembered sessions are refused until he unlocks with
  // his password (POST /api/auth/unlock). In-memory only from here on.
  appLocked = appLockEnabled();
  if (appLocked) console.log('[server] app lock is ON — the server starts locked until the owner unlocks it.');
  // Built-in remote access (v2.0.3): created here so the persisted
  // enabled flag can auto-start the tunnel once the server listens.
  // Named-tunnel config comes only from env vars the vendor sets when
  // he has done the one-time named-tunnel step (vendor-docs/TUNNEL-RESEARCH.md
  // §3); without them every shop uses the free Quick Tunnel.
  remote = new RemoteManager({
    db,
    getPort: () => PORT,
    binaryPath: CLOUDFLARED_PATH,
    dataDir: DATA_DIR,
    namedTunnel: process.env.PRINT_CALC_PRO_NAMED_TUNNEL || null,
    credentialsFile: process.env.PRINT_CALC_PRO_TUNNEL_CREDENTIALS || null,
    publicHostname: process.env.PRINT_CALC_PRO_TUNNEL_HOSTNAME || null,
  });
  // Safety net: make sure the inventory ledger tables exist even if the
  // database predates the stock-table migration (CREATE TABLE IF NOT EXISTS).
  const _inv = loadInventory();
  if (_inv && typeof _inv.ensureSchema === 'function') {
    try { _inv.ensureSchema(db.raw); } catch (e) { console.error('[server] ensureSchema failed:', e.message); }
  }
  const firstRun = !!(info.seed && info.seed.firstRun);
  const seededPapers = info.seed ? info.seed.seededPapers : 0;
  const jsonMig = info.jsonMigration || {};
  writePidFile();

  let backupInfo = null;
  try { backupInfo = scheduledBackupIfDue(firstRun ? 'daily-first-start' : 'startup-due'); }
  catch (e) { console.error('[server] startup backup failed:', e.message); }

  // Scheduled backups: timer inside the server, independent of restarts.
  // The check interval is hourly in production; the env override exists
  // only so the test suite can observe the timer firing (a 1s check
  // with a backdated backup proves the backup actually runs while the
  // server is up, not only at startup).
  const backupCheckMs = (() => {
    const v = parseInt(process.env.PRINT_CALC_PRO_BACKUP_CHECK_MS || '', 10);
    return Number.isFinite(v) && v >= 1000 ? v : 60 * 60 * 1000;
  })();
  const timer = setInterval(() => {
    try {
      const b = scheduledBackupIfDue('scheduled');
      if (b) console.log('[server] scheduled backup written: ' + b.name);
    } catch (e) { console.error('[server] scheduled backup failed:', e.message); }
  }, backupCheckMs); // re-check on the timer; backupDue() enforces the interval
  timer.unref();

  // v3.0.0: bind 127.0.0.1 by default — the socket is not reachable
  // from any other device, period. LAN sharing rebinds to 0.0.0.0
  // (see setLanSharing / rebindForSharing). The connection filter
  // below stays as defence-in-depth while sharing is off.
  const host = LAN_MODE ? '0.0.0.0' : '127.0.0.1';
  const server = http.createServer((req, res) => {
    handleRequest(req, res).catch(err => {
      console.error('[server] request error:', err && err.message ? err.message : err);
      if (!res.headersSent) sendError(res, 500, 'INTERNAL', 'خطأ داخلي في الخادم.', 'Internal server error.');
      else { try { res.end(); } catch { /* ignore */ } }
    });
  });
  httpServer = server;
  lanSharing = LAN_MODE;
  server.on('connection', (sock) => {
    lanSockets.add(sock);
    // Defence-in-depth: while sharing is off, only this PC may
    // connect — drop any other device's socket before it can send a
    // request. (The bind above is the real enforcement.)
    if (!lanSharing && !isLocalIp(sock.remoteAddress || '')) {
      try { sock.destroy(); } catch { /* ignore */ }
    }
    sock.on('close', () => { lanSockets.delete(sock); });
  });

  // Port auto-pick (v3.0.0): the requested port first, then 8081-8090,
  // then a few random ephemeral ports. The chosen port is written
  // atomically to port.txt (write temp + rename) so the tray launcher
  // always opens the right URL. The owner never sees a port number.
  const candidates = [];
  const pushCandidate = (p) => { if (Number.isInteger(p) && p >= 1 && p <= 65535 && !candidates.includes(p)) candidates.push(p); };
  pushCandidate(PORT);
  for (let p = 8081; p <= 8090; p++) pushCandidate(p);
  for (let i = 0; i < 5; i++) pushCandidate(49152 + Math.floor(Math.random() * 16383));
  let candidateIdx = 0;
  const writePortFile = (port) => {
    try {
      const tmp = path.join(DATA_DIR, 'port.txt.tmp-' + process.pid);
      fs.writeFileSync(tmp, String(port) + '\n', 'utf8');
      fs.renameSync(tmp, path.join(DATA_DIR, 'port.txt'));
    } catch (e) { console.error('[server] could not write port.txt: ' + e.message); }
  };
  const tryListen = () => {
    const port = candidates[candidateIdx];
    const onErr = (err) => {
      if (err && err.code === 'EADDRINUSE' && candidateIdx + 1 < candidates.length) {
        console.error('[server] port ' + port + ' is busy — trying the next port...');
        candidateIdx += 1;
        tryListen();
        return;
      }
      console.error('[server] failed to start:', err && err.message ? err.message : err);
      removePidFile();
      process.exit(1);
    };
    server.once('error', onErr);
    server.listen(port, host, () => {
      server.removeListener('error', onErr);
      // Permanent runtime error handler (logging only — a live server
      // must not exit on a single socket error).
      server.on('error', (err) => {
        console.error('[server] server error:', err && err.message ? err.message : err);
      });
      PORT = port; // the actually-bound port (lanAddresses/health use it)
      writePortFile(port);
      onListening();
    });
  };

  const onListening = () => {
    const ip = lanIPv4();
    console.log('');
    console.log('============================================================');
    console.log('  Print Calc Pro — LAN Server v' + VERSION + ' (SQLite)');
    console.log('============================================================');
    if (firstRun) {
      console.log('  *** FIRST RUN ***');
      console.log('  No accounts exist yet — create the owner from the app');
      console.log('  (first-run screen) or POST /api/first-run/owner.');
      console.log('  There is NO default password any more.');
      console.log('');
    }
    if (jsonMig.migrated) {
      console.log('  Migrated v1 db.json into SQLite (idempotent; JSON kept as backup).');
    }
    if (info.legacy && info.legacy.migrated) {
      console.log('  Migrated old data dir: ' + info.legacy.files.join(', '));
    }
    if (seededPapers) console.log('  Paper catalog seeded: ' + seededPapers + ' items (prices empty).');
    if (backupInfo) console.log('  Backup written: ' + backupInfo.name);
    console.log('  Data dir:  ' + DATA_DIR);
    console.log('  Port:      ' + PORT + ' (from ' + PORT_SOURCE + ')');
    console.log('  Database:  ' + DB_PATH);
    console.log('  Backups:   ' + BACKUP_DIR);
    console.log('  License:   ' + licenseStatus().status + ' (trial days left: ' + trialDaysLeft() + ')');
    console.log('  Device id: ' + db.getMeta('device_id'));
    console.log('  PID file:  ' + pidFilePath(DATA_DIR));
    console.log('');
    console.log('  Open on this PC:   http://localhost:' + PORT);
    if (LAN_MODE && ip) console.log('  Open on other PCs: http://' + ip + ':' + PORT);
    else if (LAN_MODE) console.log('  LAN address: (no network interface found — check the network cable / Wi-Fi)');
    else console.log('  (LAN mode off — start with --lan to let other PCs connect.)');
    console.log('');
    console.log('  Stop the server:  node stop.js   (or Ctrl+C here)');
    console.log('============================================================');
    console.log('');
    // Remote access left ON survives a restart: start the tunnel now
    // that the local server is listening (the tunnel forwards to it).
    if (remote && remote.isEnabled()) {
      remote.enable().catch(e => console.error('[remote] auto-start failed:', e && e.message ? e.message : e));
    }
  };

  tryListen();

  let shuttingDown = false;
  function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('');
    console.log('[server] ' + signal + ' received — stopping...');
    clearInterval(timer);
    const finish = () => {
      try { if (db) db.close(); } catch (e) { console.error('[server] close failed:', e.message); }
      removePidFile();
      server.close(() => { console.log('[server] stopped.'); process.exit(0); });
      setTimeout(() => process.exit(0), 5000).unref();
    };
    // Kill the tunnel too, so no orphan public link survives the
    // program closing. The enabled flag is NOT cleared — it auto-starts
    // again on the next boot.
    if (remote) remote.stopTunnel().then(finish, finish);
    else finish();
  }
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

if (STOP_MODE) {
  process.exit(stopViaPidFile());
} else if (CHECK_MODE) {
  runCheck();
} else {
  start();
}
