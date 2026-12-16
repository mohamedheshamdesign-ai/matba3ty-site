-- Print Calc Pro v2 — migration 001: initial schema
-- Applied once, tracked in schema_migrations(version, applied_at).

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Generic record store: one row per document in every collection
-- (products, papers, machines, finishing, customers, quotes, orders,
-- stockItems, treasuryEntries, employees, salaryPayments, suppliers,
-- purchaseOrders, settings, auditLog). The JSON in `data` is the
-- record; `version` is the optimistic-locking counter.
CREATE TABLE IF NOT EXISTS records (
  collection  TEXT NOT NULL,
  id          TEXT NOT NULL,
  version     INTEGER NOT NULL DEFAULT 1,
  data        TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (collection, id)
);
CREATE INDEX IF NOT EXISTS idx_records_collection ON records (collection);

-- Accounts (password hashes live here, never in records).
CREATE TABLE IF NOT EXISTS accounts (
  id                   TEXT PRIMARY KEY,
  username             TEXT NOT NULL UNIQUE,
  display_name         TEXT NOT NULL DEFAULT '',
  role                 TEXT NOT NULL,
  salt                 TEXT NOT NULL,
  password_hash        TEXT NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  disabled             INTEGER NOT NULL DEFAULT 0,
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL,
  version              INTEGER NOT NULL DEFAULT 1
);

-- Idempotency keys: repeat POST with the same key returns the stored
-- result instead of creating a duplicate.
CREATE TABLE IF NOT EXISTS idempotency (
  key    TEXT PRIMARY KEY,
  status INTEGER NOT NULL,
  body   TEXT NOT NULL,
  at     TEXT NOT NULL
);

-- Inventory ledger (written by server/inventory.js).
-- Schema matches server/inventory.js ensureSchema() EXACTLY — the
-- migration is the source of truth; ensureSchema() is only a fallback.
-- kind: initial | purchase | receive | reserve | consume | return |
--       waste | adjust | transfer | release. qty is SIGNED per kind.
-- Available stock is always derived: available = on_hand - reserved.
CREATE TABLE IF NOT EXISTS stock_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'piece',
  on_hand REAL NOT NULL DEFAULT 0,
  reserved REAL NOT NULL DEFAULT 0,
  min_stock REAL NOT NULL DEFAULT 0,
  updated_at TEXT
);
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
CREATE INDEX IF NOT EXISTS idx_stock_movements_item ON stock_movements (item_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_order ON stock_movements (order_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_key ON stock_movements (idempotency_key);

-- Operation-level idempotency (one client key -> one stored result).
CREATE TABLE IF NOT EXISTS idempotency_keys (
  key TEXT PRIMARY KEY,
  result TEXT NOT NULL,
  created_at TEXT NOT NULL
);
