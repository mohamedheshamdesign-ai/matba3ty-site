import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Phase C lifecycle tests (order + quote).
 *
 * Each test uses an isolated temporary database. The assertions read the real
 * history tables so idempotency is proven against stored rows, not only return
 * values.
 */

type Ctx = {
  db: typeof import("../lib/db");
  orders: typeof import("../lib/orders");
  quotes: typeof import("../lib/quotes");
  settings: typeof import("../lib/settings");
  dir: string;
};

async function setup(): Promise<Ctx> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "matba3ty-phasec-"));
  process.env.DATABASE_PATH = path.join(dir, "lifecycle.db");
  process.env.SESSION_SECRET = "test-secret-".padEnd(48, "x");
  const db = await import("../lib/db");
  const orders = await import("../lib/orders");
  const quotes = await import("../lib/quotes");
  const settings = await import("../lib/settings");
  db.closeDb();
  db.getDb();
  return { db, orders, quotes, settings, dir };
}

function teardown(ctx: Ctx): void {
  ctx.db.closeDb();
  fs.rmSync(ctx.dir, { recursive: true, force: true });
}

function insertOrder(ctx: Ctx, id: string, status = "new"): void {
  const now = ctx.db.nowIso();
  ctx.db.run(
    `INSERT INTO orders
      (id, number, status, payment_status, customer_name, phone, shipping_mode,
       shipping_cents, subtotal_cents, discount_cents, total_cents, currency,
       access_token_hash, created_at, updated_at)
     VALUES (?, ?, ?, 'pending', 'عميل', '01000000000', 'flat', 0, 10000, 0, 10000,
             'EGP', 'hash', ?, ?)`,
    id,
    `MTB-${id.toUpperCase()}`,
    status,
    now,
    now,
  );
}

test("order history separates customer and internal notes and ignores duplicate actions", async () => {
  const ctx = await setup();
  try {
    insertOrder(ctx, "order-notes");

    const first = ctx.orders.updateOrderStatus(
      "order-notes",
      "confirmed",
      "actor-1",
      "تم تأكيد طلبك.",
      "ملاحظة داخلية فقط",
    );
    assert.deepEqual(first, { changed: true });

    let history = ctx.orders.listOrderHistory("order-notes");
    assert.equal(history.length, 1);
    assert.equal(history[0]?.from_status, "new");
    assert.equal(history[0]?.status, "confirmed");
    assert.equal(history[0]?.note, "تم تأكيد طلبك.");
    assert.equal(history[0]?.internal_note, "ملاحظة داخلية فقط");

    // Replaying the same transition (double click) is a no-op: no duplicate
    // history and no overwritten notes.
    const replay = ctx.orders.updateOrderStatus(
      "order-notes",
      "confirmed",
      "actor-1",
      "رسالة ثانية",
      "داخلية ثانية",
    );
    assert.deepEqual(replay, { changed: false });
    history = ctx.orders.listOrderHistory("order-notes");
    assert.equal(history.length, 1);
    assert.equal(history[0]?.note, "تم تأكيد طلبك.");
    assert.equal(history[0]?.internal_note, "ملاحظة داخلية فقط");

    assert.throws(
      () => ctx.orders.updateOrderStatus("order-notes", "ready", null),
      /INVALID_TRANSITION/,
    );

    // Payment updates are idempotent too.
    assert.deepEqual(ctx.orders.updateOrderPayment("order-notes", "paid"), {
      changed: true,
    });
    assert.deepEqual(ctx.orders.updateOrderPayment("order-notes", "paid"), {
      changed: false,
    });

    // Terminal state stays closed, but repeating the terminal status is a
    // harmless no-op.
    ctx.orders.updateOrderStatus("order-notes", "in_production", null);
    ctx.orders.updateOrderStatus("order-notes", "ready", null);
    ctx.orders.updateOrderStatus("order-notes", "completed", null);
    assert.deepEqual(
      ctx.orders.updateOrderStatus("order-notes", "completed", null),
      { changed: false },
    );
    assert.throws(
      () => ctx.orders.updateOrderStatus("order-notes", "confirmed", null),
      /INVALID_TRANSITION/,
    );
    assert.equal(
      ctx.orders.getOrderById("order-notes")?.status,
      "completed",
    );
  } finally {
    teardown(ctx);
  }
});

test("quote history records every real change without duplicate status rows", async () => {
  const ctx = await setup();
  try {
    const created = ctx.quotes.createQuote({
      customerName: "عميل عرض",
      phone: "01000000001",
      productName: "بطاقات عمل",
      config: { quantity: 100 },
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const quote = created.quote;

    const history = ctx.quotes.listQuoteHistory(quote.id);
    assert.equal(history.length, 1);
    assert.equal(history[0]?.from_status, null);
    assert.equal(history[0]?.status, "new");
    assert.ok(history[0]?.note?.includes("عرض السعر"));

    assert.deepEqual(
      ctx.quotes.updateQuote({
        id: quote.id,
        status: "reviewing",
        actorId: "staff-1",
        note: "بدأنا مراجعة التفاصيل.",
        internalNote: "مراجعة داخلية",
      }),
      { changed: true },
    );

    // Same status and same values: no-op, no duplicate history row.
    assert.deepEqual(
      ctx.quotes.updateQuote({
        id: quote.id,
        status: "reviewing",
        actorId: "staff-1",
      }),
      { changed: false },
    );
    assert.equal(ctx.quotes.listQuoteHistory(quote.id).length, 2);

    // Same status with a changed persistent response is a real content
    // change, but still not a status-history row.
    assert.deepEqual(
      ctx.quotes.updateQuote({
        id: quote.id,
        status: "reviewing",
        adminResponse: "نراجع الملفات الآن.",
        actorId: "staff-1",
      }),
      { changed: true },
    );
    assert.equal(ctx.quotes.listQuoteHistory(quote.id).length, 2);
    assert.equal(
      ctx.quotes.getQuoteById(quote.id)?.admin_response,
      "نراجع الملفات الآن.",
    );

    // `quoted` requires a positive amount.
    assert.throws(
      () =>
        ctx.quotes.updateQuote({
          id: quote.id,
          status: "quoted",
          actorId: "staff-1",
        }),
      /QUOTE_AMOUNT_REQUIRED/,
    );

    ctx.quotes.updateQuote({
      id: quote.id,
      status: "quoted",
      quotedAmountCents: 50000,
      actorId: "staff-1",
      note: "تم إرسال عرض السعر.",
      internalNote: "سعر تجريبي",
    });
    let all = ctx.quotes.listQuoteHistory(quote.id);
    assert.equal(all.length, 3);
    assert.equal(all[2]?.status, "quoted");
    assert.equal(all[2]?.note, "تم إرسال عرض السعر.");
    assert.equal(all[2]?.internal_note, "سعر تجريبي");

    // Price revision while staying in `quoted` changes the amount without
    // adding a duplicate status entry.
    ctx.quotes.updateQuote({
      id: quote.id,
      status: "quoted",
      quotedAmountCents: 60000,
      actorId: "staff-1",
    });
    all = ctx.quotes.listQuoteHistory(quote.id);
    assert.equal(all.length, 3);
    assert.equal(ctx.quotes.getQuoteById(quote.id)?.quoted_amount_cents, 60000);

    ctx.quotes.updateQuote({
      id: quote.id,
      status: "accepted",
      actorId: "staff-1",
      note: "تم تأكيد قبول العرض.",
    });
    assert.equal(ctx.quotes.listQuoteHistory(quote.id).length, 4);

    // Direct transition to converted is forbidden; only the conversion
    // function may perform it.
    assert.throws(
      () =>
        ctx.quotes.updateQuote({
          id: quote.id,
          status: "converted",
          actorId: "staff-1",
        }),
      /INVALID_TRANSITION/,
    );
  } finally {
    teardown(ctx);
  }
});

test("quote conversion is atomic, idempotent, and preserves the quoted snapshot", async () => {
  const ctx = await setup();
  try {
    const created = ctx.quotes.createQuote({
      customerName: "عميل تحويل",
      phone: "01000000002",
      email: "convert@example.com",
      productName: "فلاير",
      notes: "تفاصيل العميل",
      config: { quantity: 250 },
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const quote = created.quote;

    ctx.quotes.updateQuote({ id: quote.id, status: "reviewing", actorId: "staff-1" });
    ctx.quotes.updateQuote({
      id: quote.id,
      status: "quoted",
      quotedAmountCents: 70000,
      actorId: "staff-1",
      note: "عرض أولي.",
    });
    ctx.quotes.updateQuote({ id: quote.id, status: "accepted", actorId: "staff-1" });

    const converted = ctx.quotes.convertQuoteToOrder(quote.id, "admin-1");
    assert.equal(converted.created, true);

    const order = ctx.db.get<{
      subtotal_cents: number;
      total_cents: number;
      customer_name: string;
      idempotency_key: string;
    }>(
      "SELECT subtotal_cents, total_cents, customer_name, idempotency_key FROM orders WHERE id = ?",
      converted.orderId,
    );
    assert.equal(order?.subtotal_cents, 70000);
    assert.equal(order?.customer_name, "عميل تحويل");
    assert.equal(order?.idempotency_key, `quote:${quote.id}`);

    const items = ctx.db.all<{
      total_cents: number;
      unit_price_cents: number;
      options_json: string;
    }>(
      "SELECT total_cents, unit_price_cents, options_json FROM order_items WHERE order_id = ?",
      converted.orderId,
    );
    assert.equal(items.length, 1);
    assert.equal(items[0]?.total_cents, 70000);
    assert.equal(items[0]?.unit_price_cents, 70000);
    assert.ok((items[0]?.options_json ?? "").includes("250"));

    const convertedQuote = ctx.quotes.getQuoteById(quote.id);
    assert.equal(convertedQuote?.status, "converted");
    assert.equal(convertedQuote?.converted_order_id, converted.orderId);

    const quoteHistory = ctx.quotes.listQuoteHistory(quote.id);
    assert.equal(
      quoteHistory.filter((entry) => entry.status === "converted").length,
      1,
    );
    assert.ok(
      quoteHistory[quoteHistory.length - 1]?.note?.includes("طلب رقم"),
    );

    const orderHistory = ctx.orders.listOrderHistory(converted.orderId);
    assert.equal(orderHistory.length, 1);
    assert.equal(orderHistory[0]?.status, "new");
    assert.equal(orderHistory[0]?.internal_note, null);
    assert.ok(orderHistory[0]?.note?.includes("عرض السعر"));

    // Second conversion: same order, no duplicate order/history rows.
    const second = ctx.quotes.convertQuoteToOrder(quote.id, "admin-1");
    assert.equal(second.created, false);
    assert.equal(second.orderId, converted.orderId);
    assert.equal(second.number, converted.number);
    assert.equal(
      ctx.db.get<{ n: number }>(
        "SELECT COUNT(*) AS n FROM orders WHERE idempotency_key = ?",
        `quote:${quote.id}`,
      )?.n,
      1,
    );
    assert.equal(
      ctx.db.get<{ n: number }>(
        "SELECT COUNT(*) AS n FROM quote_status_history WHERE quote_id = ? AND status = 'converted'",
        quote.id,
      )?.n,
      1,
    );

    // Later settings/pricing changes never rewrite the converted snapshot.
    ctx.settings.setSettings({ shippingMode: "flat", shippingFlat: "999" });
    const afterSettings = ctx.db.get<{
      subtotal_cents: number;
      total_cents: number;
      shipping_cents: number;
    }>(
      "SELECT subtotal_cents, total_cents, shipping_cents FROM orders WHERE id = ?",
      converted.orderId,
    );
    assert.equal(afterSettings?.subtotal_cents, 70000);
    assert.equal(afterSettings?.total_cents, order?.total_cents);
    assert.equal(afterSettings?.shipping_cents, Number(order?.total_cents) - 70000);

    const afterItems = ctx.db.all<{ total_cents: number }>(
      "SELECT total_cents FROM order_items WHERE order_id = ?",
      converted.orderId,
    );
    assert.equal(afterItems[0]?.total_cents, 70000);

    // Backward compatibility: a quote converted before idempotency keys existed
    // still resolves its order through `converted_order_id`.
    const legacyNow = ctx.db.nowIso();
    ctx.db.run(
      `INSERT INTO orders
        (id, number, status, payment_status, customer_name, phone, shipping_mode,
         shipping_cents, subtotal_cents, discount_cents, total_cents, currency,
         access_token_hash, created_at, updated_at)
       VALUES ('legacy-order', 'MTB-LEGACY', 'new', 'pending', 'عميل قديم',
               '01000000009', 'flat', 0, 10000, 0, 10000, 'EGP', 'hash', ?, ?)`,
      legacyNow,
      legacyNow,
    );
    ctx.db.run(
      `INSERT INTO quote_requests
        (id, number, customer_name, phone, product_name, config_json, status,
         quoted_amount_cents, converted_order_id, access_token_hash, created_at, updated_at)
       VALUES ('legacy-quote', 'Q-LEGACY', 'عميل قديم', '01000000009', 'فلاير', '{}',
               'converted', 10000, 'legacy-order', 'hash', ?, ?)`,
      legacyNow,
      legacyNow,
    );
    const legacy = ctx.quotes.convertQuoteToOrder("legacy-quote", null);
    assert.equal(legacy.created, false);
    assert.equal(legacy.orderId, "legacy-order");
    assert.equal(legacy.number, "MTB-LEGACY");
  } finally {
    teardown(ctx);
  }
});

test("only accepted quotes with a positive amount can convert", async () => {
  const ctx = await setup();
  try {
    const created = ctx.quotes.createQuote({
      customerName: "عميل جديد",
      phone: "01000000003",
      productName: "فلاير",
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.throws(
      () => ctx.quotes.convertQuoteToOrder(created.quote.id, null),
      /QUOTE_NOT_ACCEPTED/,
    );

    ctx.quotes.updateQuote({
      id: created.quote.id,
      status: "rejected",
      actorId: null,
    });
    assert.throws(
      () => ctx.quotes.convertQuoteToOrder(created.quote.id, null),
      /QUOTE_NOT_ACCEPTED/,
    );
    assert.throws(
      () =>
        ctx.quotes.updateQuote({
          id: created.quote.id,
          status: "accepted",
          quotedAmountCents: 100,
          actorId: null,
        }),
      /INVALID_TRANSITION/,
    );
  } finally {
    teardown(ctx);
  }
});
