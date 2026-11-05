import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("Phase C: strict order + quote lifecycles, history, conversion", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "matba3ty-lifecycle-"));
  process.env.DATABASE_PATH = path.join(dir, "life.db");
  process.env.SESSION_SECRET = "test-secret-".padEnd(48, "x");

  const db = await import("../lib/db");
  const orders = await import("../lib/orders");
  const quotes = await import("../lib/quotes");

  try {
    db.getDb();
    const now = db.nowIso();

    // --- Order transition DAG ---
    assert.equal(orders.canTransitionOrderStatus("new", "confirmed"), true);
    assert.equal(orders.canTransitionOrderStatus("new", "cancelled"), true);
    assert.equal(orders.canTransitionOrderStatus("new", "ready"), false, "cannot skip");
    assert.equal(orders.canTransitionOrderStatus("new", "completed"), false);
    assert.equal(orders.canTransitionOrderStatus("confirmed", "in_production"), true);
    assert.equal(orders.canTransitionOrderStatus("in_production", "ready"), true);
    assert.equal(orders.canTransitionOrderStatus("ready", "completed"), true);
    assert.equal(orders.canTransitionOrderStatus("completed", "confirmed"), false, "terminal closed");
    assert.equal(orders.canTransitionOrderStatus("cancelled", "new"), false, "terminal closed");
    assert.equal(orders.canTransitionOrderStatus("ready", "new"), false, "no going back");
    assert.equal(orders.canTransitionOrderStatus("new", "new"), true, "idempotent no-op");

    const orderId = "life-order-1";
    db.run(
      `INSERT INTO orders (id, number, status, payment_status, customer_name, phone, shipping_mode, shipping_cents, subtotal_cents, discount_cents, total_cents, currency, access_token_hash, created_at, updated_at)
       VALUES (?, 'MTB-LIFE-1', 'new', 'pending', 'عميل', '01000000000', 'quote', 0, 10000, 0, 10000, 'EGP', 'x', ?, ?)`,
      orderId, now, now,
    );
    assert.throws(() => orders.updateOrderStatus(orderId, "ready", "actor-1"), /INVALID_TRANSITION/);
    orders.updateOrderStatus(orderId, "confirmed", "actor-1", "ok");
    orders.updateOrderStatus(orderId, "in_production", null);
    assert.throws(() => orders.updateOrderStatus(orderId, "new", null), /INVALID_TRANSITION/);
    const hist = orders.listOrderHistory(orderId);
    assert.ok(hist.length >= 2);
    assert.equal(hist[hist.length - 1]?.from_status, "confirmed");
    assert.equal(hist[hist.length - 1]?.status, "in_production");
    assert.equal(hist[hist.length - 1]?.actor_id, null);

    // --- Quote transition DAG ---
    assert.equal(quotes.canTransitionQuoteStatus("new", "reviewing"), true);
    assert.equal(quotes.canTransitionQuoteStatus("new", "quoted"), false);
    assert.equal(quotes.canTransitionQuoteStatus("reviewing", "quoted"), true);
    assert.equal(quotes.canTransitionQuoteStatus("quoted", "accepted"), true);
    assert.equal(quotes.canTransitionQuoteStatus("quoted", "reviewing"), true, "revision allowed");
    assert.equal(quotes.canTransitionQuoteStatus("accepted", "rejected"), false);
    assert.equal(quotes.canTransitionQuoteStatus("rejected", "accepted"), false, "rejected cannot be accepted");
    assert.equal(quotes.canTransitionQuoteStatus("new", "accepted"), false);
    assert.equal(quotes.canTransitionQuoteStatus("quoted", "converted"), false, "direct convert forbidden");

    const created = quotes.createQuote({
      customerName: "عميل العرض",
      phone: "01000000001",
      productName: "بطاقات عمل",
      config: { qty: 100 },
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const q = created.quote;
    assert.throws(
      () => quotes.updateQuote({ id: q.id, status: "accepted", actorId: null }),
      /INVALID_TRANSITION/,
    );
    quotes.updateQuote({ id: q.id, status: "reviewing", actorId: "staff-1" });
    // Quoted requires an amount
    assert.throws(
      () => quotes.updateQuote({ id: q.id, status: "quoted", actorId: null }),
      /QUOTE_AMOUNT_REQUIRED/,
    );
    quotes.updateQuote({ id: q.id, status: "quoted", quotedAmountCents: 50000, actorId: "staff-1" });
    // Revision back to reviewing must preserve the amount (bug fix)
    quotes.updateQuote({ id: q.id, status: "reviewing", actorId: null });
    const afterRevision = quotes.getQuoteById(q.id);
    assert.equal(afterRevision?.quoted_amount_cents, 50000, "quoted amount preserved when not supplied");
    quotes.updateQuote({ id: q.id, status: "quoted", actorId: null });
    quotes.updateQuote({ id: q.id, status: "accepted", actorId: null });

    const qHist = quotes.listQuoteHistory(q.id);
    assert.ok(qHist.length >= 5);
    // The first entry is the creation event; then the first transition.
    assert.equal(qHist[0]?.from_status, null);
    assert.equal(qHist[0]?.status, "new");
    const firstTransition = qHist.find((entry) => entry.from_status === "new");
    assert.equal(firstTransition?.status, "reviewing");
    assert.equal(firstTransition?.actor_id, "staff-1");

    // --- Conversion ---
    const conv = quotes.convertQuoteToOrder(q.id, "staff-1");
    assert.equal(conv.created, true);
    const convertedQuote = quotes.getQuoteById(q.id);
    assert.equal(convertedQuote?.status, "converted");
    assert.equal(convertedQuote?.converted_order_id, conv.orderId);
    const orderRow = db.get<{ subtotal_cents: number; total_cents: number; customer_name: string }>(
      "SELECT subtotal_cents, total_cents, customer_name FROM orders WHERE id = ?",
      conv.orderId,
    );
    assert.equal(orderRow?.subtotal_cents, 50000, "quoted amount is the snapshot subtotal, no recalculation");
    assert.equal(orderRow?.customer_name, "عميل العرض");
    const items = db.all<{ unit_price_cents: number; product_name: string; options_json: string }>(
      "SELECT unit_price_cents, product_name, options_json FROM order_items WHERE order_id = ?",
      conv.orderId,
    );
    assert.equal(items.length, 1);
    assert.equal(items[0]?.unit_price_cents, 50000);
    assert.equal(items[0]?.product_name, "بطاقات عمل");
    assert.ok((items[0]?.options_json ?? "").includes("100"));

    // Idempotent second conversion returns same order, no duplicate
    const conv2 = quotes.convertQuoteToOrder(q.id, "staff-1");
    assert.equal(conv2.orderId, conv.orderId);
    assert.equal(conv2.created, false);
    const count = db.get<{ n: number }>("SELECT COUNT(*) AS n FROM orders WHERE idempotency_key = ?", `quote:${q.id}`);
    assert.equal(count?.n, 1);

    // Rejected quote cannot convert
    const c2 = quotes.createQuote({ customerName: "عميل مرفوض", phone: "01000000002", productName: "فلاير" });
    assert.equal(c2.ok, true);
    if (!c2.ok) return;
    quotes.updateQuote({ id: c2.quote.id, status: "rejected", actorId: null });
    assert.throws(() => quotes.convertQuoteToOrder(c2.quote.id, null), /QUOTE_NOT_ACCEPTED/);
    // Rejected is terminal
    assert.throws(
      () => quotes.updateQuote({ id: c2.quote.id, status: "accepted", quotedAmountCents: 100, actorId: null }),
      /INVALID_TRANSITION/,
    );

    // Non-accepted (new) quote cannot convert
    const c3 = quotes.createQuote({ customerName: "عميل جديد", phone: "01000000003", productName: "فلاير" });
    assert.equal(c3.ok, true);
    if (!c3.ok) return;
    assert.throws(() => quotes.convertQuoteToOrder(c3.quote.id, null), /QUOTE_NOT_ACCEPTED/);
  } finally {
    db.closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
