-- Print Calc Pro v2 — migration 004: stock-item price history + paper link.
-- Stock-item prices[] (dated material prices, same shape as paper price
-- history: [{ effectiveDate, pricePerUnit }]) used to be dropped by the
-- server's stockItems endpoint, so price add/remove on stock items stayed
-- local-only in the frontend. Existing rows start with an empty list.
ALTER TABLE stock_items ADD COLUMN prices TEXT NOT NULL DEFAULT '[]';
-- paper_id links a ledger stock item auto-provisioned for a catalogue
-- paper on first convert (the item shares the paper's id; see server.js
-- ensurePaperStockItem). NULL for ordinary hand-created stock items.
ALTER TABLE stock_items ADD COLUMN paper_id TEXT;
CREATE INDEX IF NOT EXISTS idx_stock_items_paper ON stock_items (paper_id);
