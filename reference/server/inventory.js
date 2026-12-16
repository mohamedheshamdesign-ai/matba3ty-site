/* Print Calc Pro — Inventory Ledger (server/inventory.js)
 * Node only. Receives a node:sqlite DatabaseSync handle.
 * Every movement is a row in stock_movements; every operation is idempotent
 * via the idempotency_keys table (repeat key returns the stored result, no
 * duplicate movement). All writes run inside the caller's transaction or
 * start their own (BEGIN IMMEDIATE, so concurrent writers serialize).
 *
 * STORAGE — two stock stores are supported, detected per call:
 *   1. `stock_items` table (id, name, unit, on_hand, reserved, min_stock,
 *      updated_at, version) — created by ensureSchema(); used by the tests and by
 *      any deployment that migrates stock into its own table. `version` is the
 *      optimistic-locking counter for stockItems PUT (migration 003).
 *   2. The server's generic `records` table (collection='stockItems', JSON
 *      document with onHand/reserved fields) — the v2 server's actual store.
 *      Quantities are updated with guarded json_set/json_extract UPDATEs,
 *      so the same available-stock guards apply.
 * The ledger tables (stock_movements, idempotency_keys) are created on
 * demand (CREATE TABLE IF NOT EXISTS); if the server migration already
 * created stock_movements (qty TEXT, idempotency_key UNIQUE), that table
 * is used as-is — SQLite coerces the numbers, and movement keys are
 * unique per row (see insertMovement).
 *
 * Schema (see vendor-docs/INVENTORY-INTEGRATION.md; ensureSchema() creates it):
 *   stock_items(id TEXT PK, name TEXT, unit TEXT, on_hand REAL,
 *               reserved REAL, min_stock REAL, updated_at TEXT,
 *               version INTEGER NOT NULL DEFAULT 1,
 *               prices TEXT NOT NULL DEFAULT '[]',
 *               paper_id TEXT)
 *   stock_movements(id TEXT PK, idempotency_key TEXT NOT NULL,
 *               kind TEXT, item_id TEXT, qty REAL, unit TEXT,
 *               order_id TEXT, user_id TEXT, reason TEXT, created_at TEXT)
 *   idempotency_keys(key TEXT PK, result TEXT, created_at TEXT)
 * Available stock = on_hand - reserved. Negative stock is blocked unless
 * opts.allowNegativeStock === true AND opts.isOwner === true.
 */
'use strict';

const crypto = require('node:crypto');

const KINDS = new Set(['initial', 'purchase', 'receive', 'reserve', 'consume', 'return', 'waste', 'adjust', 'transfer', 'release']);

class InventoryError extends Error {
  constructor(code, message) { super(message); this.name = 'InventoryError'; this.code = code; }
}
class InsufficientStockError extends InventoryError {
  constructor(itemId, available, needed) {
    super('INSUFFICIENT_STOCK', `Insufficient stock for item ${itemId}: available ${available}, needed ${needed}`);
    this.name = 'InsufficientStockError'; this.itemId = itemId; this.available = available; this.needed = needed;
  }
}
class ItemNotFoundError extends InventoryError {
  constructor(itemId) { super('ITEM_NOT_FOUND', `Stock item not found: ${itemId}`); this.name = 'ItemNotFoundError'; this.itemId = itemId; }
}
class DuplicateKeyError extends InventoryError {
  constructor(key) { super('DUPLICATE_KEY', `Idempotency key already used: ${key}`); this.name = 'DuplicateKeyError'; this.key = key; }
}

function ensureSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS stock_items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'piece',
      on_hand REAL NOT NULL DEFAULT 0,
      reserved REAL NOT NULL DEFAULT 0,
      min_stock REAL NOT NULL DEFAULT 0,
      updated_at TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      prices TEXT NOT NULL DEFAULT '[]',
      paper_id TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_stock_items_paper ON stock_items (paper_id);
    CREATE TABLE IF NOT EXISTS stock_movements (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT NOT NULL,
      kind TEXT NOT NULL,
      item_id TEXT NOT NULL,
      qty REAL NOT NULL,
      unit TEXT NOT NULL,
      order_id TEXT,
      user_id TEXT,
      reason TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_stock_movements_item ON stock_movements(item_id);
    CREATE INDEX IF NOT EXISTS idx_stock_movements_order ON stock_movements(order_id);
    CREATE INDEX IF NOT EXISTS idx_stock_movements_key ON stock_movements(idempotency_key);
    CREATE TABLE IF NOT EXISTS idempotency_keys (
      key TEXT PRIMARY KEY,
      result TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

/* Create only the ledger tables (never stock_items — the store is detected). */
function ensureLedgerTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS stock_movements (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT NOT NULL,
      kind TEXT NOT NULL,
      item_id TEXT NOT NULL,
      qty REAL NOT NULL,
      unit TEXT NOT NULL,
      order_id TEXT,
      user_id TEXT,
      reason TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_stock_movements_item ON stock_movements(item_id);
    CREATE INDEX IF NOT EXISTS idx_stock_movements_order ON stock_movements(order_id);
    CREATE INDEX IF NOT EXISTS idx_stock_movements_key ON stock_movements(idempotency_key);
    CREATE TABLE IF NOT EXISTS idempotency_keys (
      key TEXT PRIMARY KEY,
      result TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function nowIso() { return new Date().toISOString(); }
function newId() { return crypto.randomUUID(); }
function numOr(x, dflt) { const n = Number(x); return isFinite(n) ? n : dflt; }

/* Detect which stock store this DB uses. 'table' | 'records'. */
function resolveStore(db) {
  ensureLedgerTables(db);
  const rows = db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('stock_items','records')"
  ).all().map(r => r.name);
  if (rows.includes('stock_items')) return 'table';
  if (rows.includes('records')) return 'records';
  // Neither exists (fresh DB, no migration yet): create the table store.
  ensureSchema(db);
  return 'table';
}

function inTransaction(db) {
  // node:sqlite DatabaseSync exposes .isTransaction (Node >= 22).
  if (typeof db.isTransaction === 'boolean') return db.isTransaction;
  return false;
}
function withTransaction(db, fn) {
  if (inTransaction(db)) return fn();
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch (_) { /* already rolled back */ }
    throw e;
  }
}

/* ---- store adapters: read one item, guarded writes ---- */

function getItem(db, store, itemId) {
  if (store === 'records') {
    const row = db.prepare("SELECT data FROM records WHERE collection='stockItems' AND id = ?").get(itemId);
    if (!row) throw new ItemNotFoundError(itemId);
    let data;
    try { data = JSON.parse(row.data); } catch (_) { throw new ItemNotFoundError(itemId); }
    return {
      id: itemId,
      name: data.name || itemId,
      unit: data.unit || 'sheet',
      on_hand: numOr(data.onHand, 0),
      reserved: numOr(data.reserved, 0),
      min_stock: numOr(data.minStock, 0)
    };
  }
  const row = db.prepare('SELECT id, name, unit, on_hand, reserved, min_stock FROM stock_items WHERE id = ?').get(itemId);
  if (!row) throw new ItemNotFoundError(itemId);
  return row;
}
function availableOf(row) { return row.on_hand - row.reserved; }

/* Guarded stock updates. Each returns the number of rows changed (0 = guard failed).
 * deltas: { onHand, reserved } — numbers added to the stored values.
 * guard: { availableAtLeast } | { onHandAtLeast } | null (null = no guard; owner override).
 */
function guardedUpdate(db, store, itemId, deltas, guard) {
  const ts = nowIso();
  if (store === 'records') {
    const onHandExpr = "COALESCE(CAST(json_extract(data,'$.onHand') AS REAL),0)";
    const reservedExpr = "COALESCE(CAST(json_extract(data,'$.reserved') AS REAL),0)";
    let set = 'data = json_set(data';
    if (deltas.onHand) set += `, '$.onHand', ${onHandExpr} + ?`;
    if (deltas.reserved) set += `, '$.reserved', ${reservedExpr} + ?`;
    set += '), updated_at = ?';
    let sql = `UPDATE records SET ${set} WHERE collection='stockItems' AND id = ?`;
    const params = [];
    if (deltas.onHand) params.push(deltas.onHand);
    if (deltas.reserved) params.push(deltas.reserved);
    params.push(ts, itemId);
    if (guard && guard.availableAtLeast != null) {
      sql += ` AND (${onHandExpr} - ${reservedExpr}) >= ?`;
      params.push(guard.availableAtLeast);
    }
    if (guard && guard.onHandAtLeast != null) {
      sql += ` AND ${onHandExpr} >= ?`;
      params.push(guard.onHandAtLeast);
    }
    if (guard && guard.reservedAtLeast != null) {
      sql += ` AND ${reservedExpr} >= ?`;
      params.push(guard.reservedAtLeast);
    }
    return db.prepare(sql).run(...params).changes;
  }
  let set = [];
  const params = [];
  if (deltas.onHand) { set.push('on_hand = on_hand + ?'); params.push(deltas.onHand); }
  if (deltas.reserved) { set.push('reserved = reserved + ?'); params.push(deltas.reserved); }
  set.push('updated_at = ?'); params.push(ts);
  let sql = `UPDATE stock_items SET ${set.join(', ')} WHERE id = ?`;
  params.push(itemId);
  if (guard && guard.availableAtLeast != null) {
    sql += ' AND (on_hand - reserved) >= ?';
    params.push(guard.availableAtLeast);
  }
  if (guard && guard.onHandAtLeast != null) {
    sql += ' AND on_hand >= ?';
    params.push(guard.onHandAtLeast);
  }
  if (guard && guard.reservedAtLeast != null) {
    sql += ' AND reserved >= ?';
    params.push(guard.reservedAtLeast);
  }
  return db.prepare(sql).run(...params).changes;
}

function checkIdempotency(db, key) {
  if (!key) return null;
  const row = db.prepare('SELECT result FROM idempotency_keys WHERE key = ?').get(key);
  return row ? JSON.parse(row.result) : null;
}
function storeIdempotency(db, key, result) {
  if (!key) return;
  db.prepare('INSERT OR IGNORE INTO idempotency_keys(key, result, created_at) VALUES (?, ?, ?)')
    .run(key, JSON.stringify(result), nowIso());
}

function insertMovement(db, { idempotencyKey, kind, itemId, qty, unit, orderId, userId, reason }) {
  if (!KINDS.has(kind)) throw new InventoryError('VALIDATION', `Unknown movement kind: ${kind}`);
  const id = newId();
  // Always a unique key per row: the server migration declares
  // stock_movements.idempotency_key UNIQUE, so a blank/shared key would collide.
  const key = idempotencyKey || ('mv-' + id);
  db.prepare(
    'INSERT INTO stock_movements(id, idempotency_key, kind, item_id, qty, unit, order_id, user_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(id, key, kind, itemId, qty, unit, orderId || null, userId || null, reason || '', nowIso());
  return id;
}

function allowsNegative(opts) {
  return opts && opts.allowNegativeStock === true && opts.isOwner === true;
}

/**
 * reserve(db, { orderId, items:[{itemId, qty, unit}], userId, idempotencyKey, allowNegativeStock, isOwner })
 * Reserves EXACT calculated quantities. Guarded: UPDATE ... WHERE (on_hand - reserved) >= qty.
 * Returns { ok:true, orderId, movements:[ids], reserved:[{itemId, qty, unit}] }.
 * Repeat call with the same idempotencyKey returns the stored result, no new rows.
 */
function reserve(db, opts) {
  if (!opts || !opts.orderId) throw new InventoryError('VALIDATION', 'reserve: orderId is required');
  if (!Array.isArray(opts.items) || opts.items.length === 0) throw new InventoryError('VALIDATION', 'reserve: items[] is required');
  const store = resolveStore(db);
  return withTransaction(db, () => {
    const existing = checkIdempotency(db, opts.idempotencyKey);
    if (existing) return existing;
    const movementIds = [];
    const reserved = [];
    for (const it of opts.items) {
      const qty = Number(it.qty);
      if (!(qty > 0)) throw new InventoryError('VALIDATION', `reserve: qty must be positive for item ${it.itemId}`);
      const item = getItem(db, store, it.itemId);
      const unit = it.unit || item.unit;
      const changes = guardedUpdate(db, store, it.itemId,
        { reserved: qty },
        allowsNegative(opts) ? null : { availableAtLeast: qty });
      if (changes === 0) throw new InsufficientStockError(it.itemId, availableOf(item), qty);
      const mid = insertMovement(db, {
        idempotencyKey: opts.idempotencyKey ? opts.idempotencyKey + ':' + it.itemId : '',
        kind: 'reserve', itemId: it.itemId, qty, unit,
        orderId: opts.orderId, userId: opts.userId, reason: opts.reason || 'reserve for order'
      });
      movementIds.push(mid);
      reserved.push({ itemId: it.itemId, qty, unit });
    }
    const result = { ok: true, orderId: opts.orderId, movements: movementIds, reserved };
    storeIdempotency(db, opts.idempotencyKey, result);
    return result;
  });
}

/**
 * consumeActuals(db, { orderId, actuals:[{itemId, qty, unit}], userId, idempotencyKey, allowNegativeStock, isOwner })
 * Consumes real quantities on order completion: on_hand -= qty, and reserved
 * is reduced by min(qty, reserved) (the consumed part of the reservation).
 * Negative on_hand blocked unless allowNegativeStock && isOwner.
 */
function consumeActuals(db, opts) {
  if (!opts || !opts.orderId) throw new InventoryError('VALIDATION', 'consumeActuals: orderId is required');
  if (!Array.isArray(opts.actuals) || opts.actuals.length === 0) throw new InventoryError('VALIDATION', 'consumeActuals: actuals[] is required');
  const store = resolveStore(db);
  return withTransaction(db, () => {
    const existing = checkIdempotency(db, opts.idempotencyKey);
    if (existing) return existing;
    const movementIds = [];
    const consumed = [];
    for (const it of opts.actuals) {
      const qty = Number(it.qty);
      if (!(qty > 0)) throw new InventoryError('VALIDATION', `consumeActuals: qty must be positive for item ${it.itemId}`);
      const item = getItem(db, store, it.itemId);
      const unit = it.unit || item.unit;
      const fromReserved = Math.min(qty, item.reserved);
      const changes = guardedUpdate(db, store, it.itemId,
        { onHand: -qty, reserved: -fromReserved },
        allowsNegative(opts) ? null : { onHandAtLeast: qty });
      if (changes === 0) throw new InsufficientStockError(it.itemId, item.on_hand, qty);
      const mid = insertMovement(db, {
        idempotencyKey: opts.idempotencyKey ? opts.idempotencyKey + ':' + it.itemId : '',
        kind: 'consume', itemId: it.itemId, qty: -qty, unit,
        orderId: opts.orderId, userId: opts.userId, reason: opts.reason || 'actual consumption on completion'
      });
      movementIds.push(mid);
      consumed.push({ itemId: it.itemId, qty, unit });
    }
    const result = { ok: true, orderId: opts.orderId, movements: movementIds, consumed };
    storeIdempotency(db, opts.idempotencyKey, result);
    return result;
  });
}

/**
 * releaseReservation(db, { orderId, userId, idempotencyKey })
 * Releases whatever remains reserved for the order (reserved minus already
 * consumed minus already released, per item, from the ledger). One 'release'
 * movement per item with a negative qty.
 */
function releaseReservation(db, opts) {
  if (!opts || !opts.orderId) throw new InventoryError('VALIDATION', 'releaseReservation: orderId is required');
  const store = resolveStore(db);
  return withTransaction(db, () => {
    const existing = checkIdempotency(db, opts.idempotencyKey);
    if (existing) return existing;
    const rows = db.prepare(
      `SELECT item_id,
              COALESCE(SUM(CASE WHEN kind = 'reserve' THEN qty ELSE 0 END), 0) AS reserved_qty,
              COALESCE(SUM(CASE WHEN kind = 'consume' THEN -qty ELSE 0 END), 0) AS consumed_qty,
              COALESCE(SUM(CASE WHEN kind = 'release' THEN -qty ELSE 0 END), 0) AS released_qty
         FROM stock_movements WHERE order_id = ? GROUP BY item_id`
    ).all(opts.orderId);
    const movementIds = [];
    const released = [];
    for (const row of rows) {
      const remaining = row.reserved_qty - row.consumed_qty - row.released_qty;
      if (remaining <= 0) continue;
      const item = getItem(db, store, row.item_id);
      guardedUpdate(db, store, row.item_id, { reserved: -remaining }, { reservedAtLeast: remaining });
      const mid = insertMovement(db, {
        idempotencyKey: opts.idempotencyKey ? opts.idempotencyKey + ':' + row.item_id : '',
        kind: 'release', itemId: row.item_id, qty: -remaining, unit: item.unit,
        orderId: opts.orderId, userId: opts.userId, reason: opts.reason || 'release unused reservation'
      });
      movementIds.push(mid);
      released.push({ itemId: row.item_id, qty: remaining, unit: item.unit });
    }
    const result = { ok: true, orderId: opts.orderId, movements: movementIds, released };
    storeIdempotency(db, opts.idempotencyKey, result);
    return result;
  });
}

/**
 * receivePurchase(db, { purchaseOrderId, items:[{itemId, qty, unit}], userId, idempotencyKey })
 * Goods receipt: on_hand += qty, kind 'receive'. Item must already exist.
 * purchaseOrderId is optional: a bare stock receipt (no PO) is recorded
 * under a generated receipt id so the ledger stays complete.
 */
function receivePurchase(db, opts) {
  if (!opts) throw new InventoryError('VALIDATION', 'receivePurchase: options are required');
  if (!Array.isArray(opts.items) || opts.items.length === 0) throw new InventoryError('VALIDATION', 'receivePurchase: items[] is required');
  const poId = opts.purchaseOrderId || ('recv-' + newId());
  const store = resolveStore(db);
  return withTransaction(db, () => {
    const existing = checkIdempotency(db, opts.idempotencyKey);
    if (existing) return existing;
    const movementIds = [];
    const received = [];
    for (const it of opts.items) {
      const qty = Number(it.qty);
      if (!(qty > 0)) throw new InventoryError('VALIDATION', `receivePurchase: qty must be positive for item ${it.itemId}`);
      const item = getItem(db, store, it.itemId);
      const unit = it.unit || item.unit;
      guardedUpdate(db, store, it.itemId, { onHand: qty }, null);
      const mid = insertMovement(db, {
        idempotencyKey: opts.idempotencyKey ? opts.idempotencyKey + ':' + it.itemId : '',
        kind: 'receive', itemId: it.itemId, qty, unit,
        orderId: poId, userId: opts.userId, reason: opts.reason || 'purchase receipt'
      });
      movementIds.push(mid);
      received.push({ itemId: it.itemId, qty, unit });
    }
    const result = { ok: true, purchaseOrderId: poId, movements: movementIds, received };
    storeIdempotency(db, opts.idempotencyKey, result);
    return result;
  });
}

/**
 * adjust(db, { itemId, qty, reason, userId, idempotencyKey, allowNegativeStock, isOwner })
 * Manual stock correction. qty is a SIGNED delta (+ adds, - removes).
 * Negative on_hand blocked unless allowNegativeStock && isOwner.
 * reason defaults to 'manual adjustment' when omitted.
 */
function adjust(db, opts) {
  if (!opts || !opts.itemId) throw new InventoryError('VALIDATION', 'adjust: itemId is required');
  const qty = Number(opts.qty);
  if (!isFinite(qty) || qty === 0) throw new InventoryError('VALIDATION', 'adjust: qty must be a non-zero number');
  const reason = opts.reason || 'manual adjustment';
  const store = resolveStore(db);
  return withTransaction(db, () => {
    const existing = checkIdempotency(db, opts.idempotencyKey);
    if (existing) return existing;
    const item = getItem(db, store, opts.itemId);
    const changes = guardedUpdate(db, store, opts.itemId,
      { onHand: qty },
      allowsNegative(opts) ? null : { onHandAtLeast: -qty });
    if (changes === 0) throw new InsufficientStockError(opts.itemId, item.on_hand, -qty);
    const mid = insertMovement(db, {
      idempotencyKey: opts.idempotencyKey || '',
      kind: 'adjust', itemId: opts.itemId, qty, unit: opts.unit || item.unit,
      orderId: null, userId: opts.userId, reason
    });
    const result = { ok: true, itemId: opts.itemId, movement: mid, delta: qty, onHand: item.on_hand + qty };
    storeIdempotency(db, opts.idempotencyKey, result);
    return result;
  });
}

/**
 * recordWaste(db, { orderId, itemId, qty, userId, idempotencyKey, allowNegativeStock, isOwner })
 * Production waste: on_hand -= qty; reserved reduced by min(qty, reserved).
 */
function recordWaste(db, opts) {
  if (!opts || !opts.itemId) throw new InventoryError('VALIDATION', 'recordWaste: itemId is required');
  const qty = Number(opts.qty);
  if (!(qty > 0)) throw new InventoryError('VALIDATION', 'recordWaste: qty must be positive');
  const store = resolveStore(db);
  return withTransaction(db, () => {
    const existing = checkIdempotency(db, opts.idempotencyKey);
    if (existing) return existing;
    const item = getItem(db, store, opts.itemId);
    const fromReserved = Math.min(qty, item.reserved);
    const changes = guardedUpdate(db, store, opts.itemId,
      { onHand: -qty, reserved: -fromReserved },
      allowsNegative(opts) ? null : { onHandAtLeast: qty });
    if (changes === 0) throw new InsufficientStockError(opts.itemId, item.on_hand, qty);
    const mid = insertMovement(db, {
      idempotencyKey: opts.idempotencyKey || '',
      kind: 'waste', itemId: opts.itemId, qty: -qty, unit: opts.unit || item.unit,
      orderId: opts.orderId || null, userId: opts.userId, reason: opts.reason || 'production waste'
    });
    const result = { ok: true, itemId: opts.itemId, movement: mid, qty };
    storeIdempotency(db, opts.idempotencyKey, result);
    return result;
  });
}

/* Read helpers (used by BACKEND routes and tests). */
function getStock(db, itemId) {
  const store = resolveStore(db);
  const row = getItem(db, store, itemId);
  return { ...row, available: availableOf(row) };
}
function getAvailable(db, itemId) {
  const store = resolveStore(db);
  return availableOf(getItem(db, store, itemId));
}
function listMovements(db, { itemId, orderId, limit = 100 } = {}) {
  ensureLedgerTables(db);
  let sql = 'SELECT * FROM stock_movements WHERE 1=1';
  const params = [];
  if (itemId) { sql += ' AND item_id = ?'; params.push(itemId); }
  if (orderId) { sql += ' AND order_id = ?'; params.push(orderId); }
  sql += ' ORDER BY created_at DESC, rowid DESC LIMIT ?';
  params.push(limit);
  return db.prepare(sql).all(...params);
}

module.exports = {
  ensureSchema,
  ensureLedgerTables,
  resolveStore,
  reserve,
  consumeActuals,
  releaseReservation,
  receivePurchase,
  adjust,
  recordWaste,
  getStock,
  getAvailable,
  listMovements,
  InsufficientStockError,
  ItemNotFoundError,
  DuplicateKeyError,
  InventoryError,
  KINDS: [...KINDS]
};
