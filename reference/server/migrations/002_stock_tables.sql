-- Print Calc Pro v2 — migration 002: align stock tables with
-- server/inventory.js ensureSchema() (for databases created by an
-- earlier v2 dev build whose 001 had a different stock_movements
-- shape: qty TEXT, idempotency_key UNIQUE/nullable, no stock_items
-- or idempotency_keys tables).
--
-- Rebuilds stock_movements from the old shape, copying rows
-- (qty cast to REAL, NULL idempotency keys become ''). On a database
-- whose 001 already has the correct shape this is a no-op copy.

CREATE TABLE IF NOT EXISTS stock_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'piece',
  on_hand REAL NOT NULL DEFAULT 0,
  reserved REAL NOT NULL DEFAULT 0,
  min_stock REAL NOT NULL DEFAULT 0,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key TEXT PRIMARY KEY,
  result TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_movements_new (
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

INSERT OR IGNORE INTO stock_movements_new
  (id, idempotency_key, kind, item_id, qty, unit, order_id, user_id, reason, created_at)
SELECT id, COALESCE(idempotency_key, ''), kind, item_id, CAST(qty AS REAL),
       COALESCE(unit, ''), order_id, user_id, COALESCE(reason, ''), created_at
  FROM stock_movements;

DROP TABLE stock_movements;
ALTER TABLE stock_movements_new RENAME TO stock_movements;
CREATE INDEX IF NOT EXISTS idx_stock_movements_item ON stock_movements (item_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_order ON stock_movements (order_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_key ON stock_movements (idempotency_key);
