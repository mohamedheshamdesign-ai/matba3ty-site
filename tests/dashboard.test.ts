import test, { before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Phase D: admin dashboard aggregation and operational listings.
 *
 * Uses an isolated temp database. Covers:
 * - empty-database metrics,
 * - lifecycle-accurate status counts,
 * - financial classification (paid revenue only from payment records),
 * - search / status / payment / date filters, sorting, pagination,
 * - merged recent activity (actors resolved, notes never selected).
 */

type DbModule = typeof import("../lib/db");
type DashboardModule = typeof import("../lib/dashboard");
type OrdersModule = typeof import("../lib/orders");
type QuotesModule = typeof import("../lib/quotes");

let db: DbModule;
let dashboard: DashboardModule;
let orders: OrdersModule;
let quotes: QuotesModule;

before(async () => {
  const dbPath = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "matba3ty-dashboard-")),
    "dashboard.db",
  );
  process.env.DATABASE_PATH = dbPath;
  process.env.SESSION_SECRET = "test-secret-".padEnd(48, "x");

  db = await import("../lib/db");
  dashboard = await import("../lib/dashboard");
  orders = await import("../lib/orders");
  quotes = await import("../lib/quotes");
  db.getDb();
});

let seq = 0;
function stamp(): string {
  seq += 1;
  return `2026-03-${String(seq).padStart(2, "0")}T10:00:00.000Z`;
}

function insertOrder(options: {
  number: string;
  status?: string;
  paymentStatus?: string;
  total?: number;
  createdAt?: string;
}): string {
  const id = `order-${options.number}`;
  db.run(
    `INSERT INTO orders
       (id, number, status, payment_status, customer_name, phone, shipping_mode,
        shipping_cents, subtotal_cents, discount_cents, total_cents, currency,
        access_token_hash, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'quote', 0, ?, 0, ?, 'EGP', 'hash', ?, ?)`,
    id,
    options.number,
    options.status ?? "new",
    options.paymentStatus ?? "pending",
    `عميل ${options.number}`,
    "01012345678",
    options.total ?? 1000,
    options.total ?? 1000,
    options.createdAt ?? stamp(),
    options.createdAt ?? stamp(),
  );
  return id;
}

function insertQuote(options: {
  number: string;
  status?: string;
  amount?: number | null;
  createdAt?: string;
}): string {
  const id = `quote-${options.number}`;
  db.run(
    `INSERT INTO quote_requests
       (id, number, customer_name, phone, product_name, config_json, status,
        quoted_amount_cents, access_token_hash, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, '{}', ?, ?, 'hash', ?, ?)`,
    id,
    options.number,
    `عميل ${options.number}`,
    "01012345678",
    "كروت عمل",
    options.status ?? "new",
    options.amount ?? null,
    options.createdAt ?? stamp(),
    options.createdAt ?? stamp(),
  );
  return id;
}

function clearOpsData(): void {
  db.run("DELETE FROM order_status_history");
  db.run("DELETE FROM quote_status_history");
  db.run("DELETE FROM payments");
  db.run("DELETE FROM order_items");
  db.run("DELETE FROM orders");
  db.run("DELETE FROM quote_requests");
  db.run("DELETE FROM users");
}

test("dashboard metrics are zero on an empty database", () => {
  clearOpsData();
  const metrics = dashboard.getDashboardMetrics();
  assert.equal(metrics.orders.total, 0);
  assert.equal(metrics.quotes.total, 0);
  assert.equal(metrics.quotes.awaitingAdmin, 0);
  assert.equal(metrics.quotes.awaitingCustomer, 0);
  assert.equal(metrics.financials.paidRevenueCents, 0);
  assert.equal(metrics.financials.paymentRecordCount, 0);
  assert.equal(metrics.financials.unpaidOrderValueCents, 0);
  assert.equal(metrics.financials.acceptedQuoteValueCents, 0);
  assert.deepEqual(dashboard.listRecentActivity(10), []);
});

test("dashboard counts reflect the current lifecycle states", () => {
  clearOpsData();
  insertOrder({ number: "D-NEW", status: "new" });
  insertOrder({ number: "D-CONF", status: "confirmed" });
  insertOrder({ number: "D-PROD", status: "in_production" });
  insertOrder({ number: "D-READY", status: "ready" });
  insertOrder({ number: "D-DONE", status: "completed" });
  insertOrder({ number: "D-CANC", status: "cancelled" });

  insertQuote({ number: "D-QNEW", status: "new" });
  insertQuote({ number: "D-QREV", status: "reviewing" });
  insertQuote({ number: "D-QQUOT", status: "quoted", amount: 500 });
  insertQuote({ number: "D-QACC", status: "accepted", amount: 700 });
  insertQuote({ number: "D-QREJ", status: "rejected" });
  insertQuote({ number: "D-QCONV", status: "converted", amount: 900 });

  const metrics = dashboard.getDashboardMetrics();
  assert.equal(metrics.orders.total, 6);
  assert.equal(metrics.orders.byStatus.new, 1);
  assert.equal(metrics.orders.byStatus.confirmed, 1);
  assert.equal(metrics.orders.byStatus.in_production, 1);
  assert.equal(metrics.orders.byStatus.ready, 1);
  assert.equal(metrics.orders.byStatus.completed, 1);
  assert.equal(metrics.orders.byStatus.cancelled, 1);

  assert.equal(metrics.quotes.total, 6);
  assert.equal(metrics.quotes.awaitingAdmin, 2); // new + reviewing
  assert.equal(metrics.quotes.awaitingCustomer, 1); // quoted
  assert.equal(metrics.quotes.accepted, 1);
  assert.equal(metrics.quotes.converted, 1);
});

test("financial metrics separate paid revenue from order and quote value", () => {
  // Data from the previous test is still present:
  // - D-NEW/D-CONF/D-PROD/D-READY are unpaid orders (default pending),
  // - D-DONE is a completed order worth 1000 cents,
  // - D-CANC is cancelled and must never count as unpaid value.
  insertOrder({ number: "F-PAID-ORDER", status: "confirmed", paymentStatus: "paid", total: 2000 });

  let metrics = dashboard.getDashboardMetrics();
  // No payment records yet: paid revenue must NOT be derived from orders.
  assert.equal(metrics.financials.paymentRecordCount, 0);
  assert.equal(metrics.financials.paidRevenueCents, 0);
  // Non-cancelled, not-fully-paid orders: D-NEW..D-READY plus D-DONE
  // (completed but never paid) — 5 orders at 1000 cents each.
  // D-CANC is cancelled and never counts as unpaid value.
  assert.equal(metrics.financials.unpaidOrderCount, 5);
  assert.equal(metrics.financials.unpaidOrderValueCents, 5000);
  // Completed order value is tracked separately and is NOT revenue.
  assert.equal(metrics.financials.completedOrderValueCents, 1000);
  // Accepted quote value is pipeline value, not revenue.
  assert.equal(metrics.financials.acceptedQuoteValueCents, 700);
  // Pending pipeline: only priced quotes in new/reviewing/quoted.
  assert.equal(metrics.financials.pendingQuoteValueCents, 500);

  // A confirmed payment record becomes the only source of revenue.
  db.run(
    `INSERT INTO payments (id, order_id, amount_cents, status, created_at)
     VALUES (?, ?, ?, 'confirmed', ?)`,
    "pay-1",
    "order-F-PAID-ORDER",
    1500,
    stamp(),
  );
  metrics = dashboard.getDashboardMetrics();
  assert.equal(metrics.financials.paymentRecordCount, 1);
  assert.equal(metrics.financials.confirmedPaymentCount, 1);
  assert.equal(metrics.financials.paidRevenueCents, 1500);
  // Order/quote classification is unaffected by the payment record.
  assert.equal(metrics.financials.unpaidOrderValueCents, 5000);
});

test("recent activity merges order and quote history with actors and without notes", () => {
  clearOpsData();
  const userId = "activity-user";
  db.run(
    `INSERT INTO users (id, email, name, password_hash, role, active, created_at)
     VALUES (?, ?, ?, 'hash', 'admin', 1, ?)`,
    userId,
    "admin@example.test",
    "مدير النشاط",
    stamp(),
  );

  const created = quotes.createQuote({
    customerName: "عميل النشاط",
    phone: "01012345678",
    productName: "كروت عمل",
  });
  assert.ok(created.ok);
  if (!created.ok) return;
  quotes.updateQuote({
    id: created.quote.id,
    status: "reviewing",
    actorId: userId,
    note: "رسالة للعميل",
    internalNote: "ملاحظة سرية داخلية",
  });

  const orderId = insertOrder({ number: "ACT-ORDER", status: "new" });
  orders.updateOrderStatus(orderId, "confirmed", userId, "تم التأكيد", "داخلي");

  const activity = dashboard.listRecentActivity(100);
  const orderEvents = activity.filter((event) => event.number === "ACT-ORDER");
  const quoteEvents = activity.filter((event) => event.number === created.quote.number);
  // The raw-inserted order has no creation history row (that row is written
  // by the real createOrder flow); its lifecycle update must still appear.
  assert.ok(orderEvents.length >= 1);
  assert.ok(quoteEvents.length >= 2); // creation + reviewing

  const confirmed = orderEvents.find((event) => event.status === "confirmed");
  assert.ok(confirmed);
  assert.equal(confirmed?.from_status, "new");
  assert.equal(confirmed?.actor_name, "مدير النشاط");
  assert.equal(confirmed?.actor_email, "admin@example.test");

  const reviewing = quoteEvents.find((event) => event.status === "reviewing");
  assert.equal(reviewing?.actor_id, userId);

  // Newest first.
  const times = activity.map((event) => new Date(event.created_at).getTime());
  const sorted = [...times].sort((a, b) => b - a);
  assert.deepEqual(times, sorted);

  // The feed never selects note content (neither note nor internal_note).
  for (const event of activity) {
    assert.deepEqual(Object.keys(event).sort(), [
      "actor_email",
      "actor_id",
      "actor_name",
      "created_at",
      "from_status",
      "id",
      "kind",
      "number",
      "status",
    ]);
  }

  // Limit validation: out-of-range values are clamped, never raw input.
  assert.ok(dashboard.listRecentActivity(0).length >= 0);
  assert.ok(dashboard.listRecentActivity(10000).length <= 100);
});

test("orders listing filters, sorts, and paginates with an accurate count", () => {
  clearOpsData();
  insertOrder({ number: "L-1", status: "new", total: 100, createdAt: "2026-01-01T09:00:00.000Z" });
  insertOrder({ number: "L-2", status: "new", total: 300, createdAt: "2026-01-02T09:00:00.000Z" });
  insertOrder({ number: "L-3", status: "confirmed", total: 200, createdAt: "2026-01-03T09:00:00.000Z" });
  insertOrder({ number: "L-4", status: "confirmed", total: 400, createdAt: "2026-02-01T09:00:00.000Z" });
  insertOrder({ number: "L-5", status: "ready", total: 500, createdAt: "2026-02-02T09:00:00.000Z" });

  // Status filter + matching count.
  assert.equal(orders.countOrders({ status: "new" }), 2);
  assert.deepEqual(
    orders.listOrders({ status: "new" }).map((order) => order.number).sort(),
    ["L-1", "L-2"],
  );

  // Free-text search finds by number.
  assert.equal(orders.countOrders({ query: "L-3" }), 1);

  // Payment filter: all are pending by default.
  assert.equal(orders.countOrders({ paymentStatus: "pending" }), 5);
  assert.equal(orders.countOrders({ paymentStatus: "paid" }), 0);

  // Date range is inclusive on both ends.
  assert.equal(
    orders.countOrders({ dateFrom: "2026-01-02", dateTo: "2026-01-03" }),
    2,
  );
  // Invalid dates are ignored (validated), never interpolated raw.
  assert.equal(orders.countOrders({ dateFrom: "not-a-date" }), 5);
  assert.equal(orders.countOrders({ dateFrom: "2026-01-01' OR 1=1 --" }), 5);

  // Sorting by total descending.
  assert.deepEqual(
    orders.listOrders({ sort: "total_desc" }).map((order) => order.number),
    ["L-5", "L-4", "L-2", "L-3", "L-1"],
  );
  // Unknown sort values fall back to newest-first.
  assert.equal(orders.listOrders({ sort: "drop table" })[0]?.number, "L-5");

  // Pagination boundaries.
  const page1 = orders.listOrders({ page: 1, pageSize: 2 });
  const page2 = orders.listOrders({ page: 2, pageSize: 2 });
  const page3 = orders.listOrders({ page: 3, pageSize: 2 });
  const page4 = orders.listOrders({ page: 4, pageSize: 2 });
  assert.equal(page1.length, 2);
  assert.equal(page2.length, 2);
  assert.equal(page3.length, 1);
  assert.equal(page4.length, 0); // beyond the end, not a wrap-around
  assert.equal(orders.countOrders({}), 5);
  // Page size is clamped server-side.
  assert.ok(orders.listOrders({ page: 1, pageSize: 10000 }).length <= 100);
});

test("quotes listing filters, sorts, and paginates with an accurate count", () => {
  clearOpsData();
  insertQuote({ number: "Q-1", status: "new" });
  insertQuote({ number: "Q-2", status: "reviewing" });
  insertQuote({ number: "Q-3", status: "quoted", amount: 100 });
  insertQuote({ number: "Q-4", status: "quoted", amount: 900 });
  insertQuote({ number: "Q-5", status: "accepted", amount: 500 });

  assert.equal(quotes.countQuotes({ status: "quoted" }), 2);
  assert.equal(quotes.countQuotes({ query: "كروت" }), 5);
  assert.deepEqual(
    quotes.listQuotes({ sort: "amount_desc" }).map((quote) => quote.number),
    ["Q-4", "Q-5", "Q-3", "Q-2", "Q-1"],
  );
  assert.equal(quotes.listQuotes({ page: 2, pageSize: 4 }).length, 1);
  assert.equal(quotes.listQuotes({ page: 3, pageSize: 4 }).length, 0);
  assert.equal(quotes.countQuotes({ dateFrom: "2026-01-01", dateTo: "2026-12-31" }), 5);
});

test("migration v5 indexes exist on a fresh database", () => {
  const indexes = db
    .getDb()
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'index' ORDER BY name ASC",
    )
    .all() as { name: string }[];
  const names = indexes.map((row) => row.name);
  for (const expected of [
    "idx_order_history_created",
    "idx_quote_history_created",
    "idx_payments_order",
    "idx_orders_status_created",
    "idx_orders_payment_created",
  ]) {
    assert.ok(names.includes(expected), `missing index ${expected}`);
  }
});
