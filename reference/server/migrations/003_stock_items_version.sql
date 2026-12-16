-- Print Calc Pro v2 — migration 003: optimistic locking for stock_items.
-- stockItems PUT used to require baseVersion but never compared it: the
-- table had no version column (documented limitation in TEST-REPORT.md
-- §6). Existing rows start at version 1; the server increments it on
-- every successful PUT and returns 409 CONFLICT on a stale baseVersion,
-- exactly like the other collections.
ALTER TABLE stock_items ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
