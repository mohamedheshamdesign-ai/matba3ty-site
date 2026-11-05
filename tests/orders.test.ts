import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("orders snapshot prices, block price changes, and keep terminal states closed", async () => {
  const dbPath = path.join(
    os.tmpdir(),
    `matba3ty-orders-${process.pid}-${Date.now()}.db`,
  );
  process.env.DATABASE_PATH = dbPath;
  process.env.SESSION_SECRET = "test-secret-".padEnd(48, "x");

  const db = await import("../lib/db");
  const seed = await import("../lib/seed");
  const cartLib = await import("../lib/cart");
  const orders = await import("../lib/orders");
  const secrets = await import("../lib/secrets");

  try {
    db.getDb();
    seed.seedBaseData();
    const now = db.nowIso();

    db.run(
      `INSERT INTO papers (id, name, type, gsm, width_cm, height_cm, unit, sheets_per_unit, active, is_sample, created_at, updated_at)
       VALUES (?, ?, 'coated', '350', '70', '100', 'sheet', NULL, 1, 0, ?, ?)`,
      "order-paper",
      "ورق طلبات",
      now,
      now,
    );
    db.run(
      `INSERT INTO paper_prices (id, paper_id, price, effective_from, created_at)
       VALUES (?, ?, '2.5', '2024-01-01', ?)`,
      "order-paper-price",
      "order-paper",
      now,
    );
    db.run(
      `INSERT INTO machines (id, name, method, plate_rule_json, print_rule_json, active, is_sample, created_at, updated_at)
       VALUES (?, 'ماكينة طلبات', 'offset', ?, ?, 1, 0, ?, ?)`,
      "order-machine",
      JSON.stringify({ mode: "per_color_per_side", perPlate: "3", setup: "20" }),
      JSON.stringify({
        basis: "per_sheet",
        rate: "0.4",
        thousandRounding: "exact",
        perColor: false,
        backFactor: "1",
        setup: "10",
        extras: [],
        minCharge: "0",
      }),
      now,
      now,
    );
    db.run(
      `INSERT INTO rounding_policies (id, name, mode, increment, bands_json, active, is_sample, created_at, updated_at)
       VALUES ('order-round', 'تقريب', 'up_unit', NULL, '[]', 1, 0, ?, ?)`,
      now,
      now,
    );
    db.run(
      `INSERT INTO pricing_rules
        (id, name, strategy, status, version, config_json, notes, created_at, updated_at, published_at)
       VALUES ('order-rule', 'قاعدة طلبات', 'detailed', 'published', 2, ?, NULL, ?, ?, ?)`,
      JSON.stringify({
        product: {
          components: { paper: true, plates: true, printing: true, finishing: false },
          multiplier: "2",
          roundingPolicyId: "order-round",
          allowedMachines: ["order-machine"],
        },
        paperId: "order-paper",
        machineId: "order-machine",
        roundingPolicyId: "order-round",
      }),
      now,
      now,
      now,
    );
    db.run(
      `INSERT INTO products
        (id, slug, category_id, name_ar, unit_label, pricing_mode, pricing_rule_id, options_json, active, featured, sort_order, created_at, updated_at)
       VALUES ('order-product', 'order-product', NULL, 'منتج طلبات', 'قطعة', 'direct', 'order-rule', ?, 1, 0, 0, ?, ?)`,
      JSON.stringify({
        fields: [
          {
            key: "paperId",
            label: "الورق",
            type: "select",
            required: true,
            options: [{ value: "order-paper", label: "ورق طلبات" }],
          },
          {
            key: "machineId",
            label: "الماكينة",
            type: "select",
            required: true,
            options: [{ value: "order-machine", label: "ماكينة طلبات" }],
          },
          {
            key: "paperSheets",
            label: "أفرخ الورق",
            type: "number",
            min: 1,
            step: 1,
          },
          {
            key: "sides",
            label: "الأوجه",
            type: "select",
            required: true,
            options: [{ value: "1", label: "وجه واحد" }],
          },
          {
            key: "colorsFront",
            label: "الألوان",
            type: "number",
            min: 0,
            max: 8,
            step: 1,
          },
        ],
      }),
      now,
      now,
    );

    const options = {
      paperId: "order-paper",
      machineId: "order-machine",
      paperSheets: 500,
      sides: 1,
      colorsFront: 4,
    };
    const cart: import("../lib/cart").Cart = {
      version: 1,
      items: [
        {
          id: "cart-line",
          productId: "order-product",
          quantity: 1000,
          options,
        },
      ],
    };
    const priced = cartLib.priceCart(cart);
    assert.equal(priced.valid, true);
    assert.ok(priced.subtotalCents > 0);

    const first = orders.createOrder({
      cart: priced,
      customer: {
        name: "عميل اختبار",
        phone: "01000000000",
        city: "القاهرة",
      },
      idempotencyKey: "idem-order-1",
    });
    assert.equal(first.ok, true);
    if (!first.ok) return;

    const stored = orders.getOrderByNumber(first.order.number);
    assert.ok(stored);
    assert.equal(stored.subtotal_cents, priced.subtotalCents);
    assert.equal(stored.total_cents, priced.subtotalCents + stored.shipping_cents);
    assert.equal(stored.access_token_hash, secrets.sha256(first.accessToken));

    const items = orders.listOrderItems(first.order.id);
    assert.equal(items.length, 1);
    assert.equal(items[0].quantity, 1000);
    assert.ok(items[0].public_pricing_json.includes('"price"'));
    assert.ok(items[0].public_pricing_json.includes("pricingRuleVersion"));
    assert.ok(items[0].internal_pricing_json.includes("components"));
    assert.equal(items[0].pricing_rule_version, 2);

    const history = orders.listOrderHistory(first.order.id);
    assert.equal(history.length, 1);
    assert.equal(history[0].status, "new");

    // Retrying with the same key returns the same order and a fresh token.
    const retry = orders.createOrder({
      cart: priced,
      customer: { name: "عميل اختبار", phone: "01000000000" },
      idempotencyKey: "idem-order-1",
    });
    assert.equal(retry.ok, true);
    if (retry.ok) {
      assert.equal(retry.order.number, first.order.number);
      assert.notEqual(retry.accessToken, first.accessToken);
      const afterRetry = orders.getOrderByNumber(first.order.number);
      assert.equal(afterRetry?.access_token_hash, secrets.sha256(retry.accessToken));
    }

    // A price change between pricing and checkout must reject the order.
    db.run(
      `INSERT INTO paper_prices (id, paper_id, price, effective_from, created_at)
       VALUES (?, ?, '4', ?, ?)`,
      "order-paper-price-2",
      "order-paper",
      new Date().toISOString().slice(0, 10),
      db.nowIso(),
    );
    const changed = orders.createOrder({
      cart: priced,
      customer: { name: "عميل اختبار", phone: "01000000000" },
      idempotencyKey: "idem-order-2",
    });
    assert.equal(changed.ok, false);
    if (!changed.ok) assert.match(changed.error, /تغيّر سعر/);
    assert.equal(orders.listOrders({ query: "عميل اختبار" }).length, 1);

    // The same recalculation also blocks direct cart pricing after a change.
    const repriced = cartLib.priceCart(cart);
    assert.notEqual(repriced.subtotalCents, priced.subtotalCents);

    // Historical order snapshots must never change when prices are updated.
    const snapshotBefore = db.get<{ config_snapshot_json: string }>(
      "SELECT config_snapshot_json FROM order_items WHERE order_id = ?",
      first.order.id,
    );
    const afterChange = orders.listOrderItems(first.order.id);
    assert.equal(afterChange[0].public_pricing_json, items[0].public_pricing_json);
    assert.equal(
      afterChange[0].internal_pricing_json,
      items[0].internal_pricing_json,
    );
    assert.equal(afterChange[0].pricing_rule_id, items[0].pricing_rule_id);
    assert.equal(
      afterChange[0].pricing_rule_version,
      items[0].pricing_rule_version,
    );
    const snapshotAfter = db.get<{ config_snapshot_json: string }>(
      "SELECT config_snapshot_json FROM order_items WHERE order_id = ?",
      first.order.id,
    );
    assert.ok(snapshotBefore);
    assert.equal(snapshotAfter?.config_snapshot_json, snapshotBefore.config_snapshot_json);

    // Walk the strict lifecycle (direct new -> completed is now rejected).
    assert.throws(
      () => orders.updateOrderStatus(first.order.id, "completed", null),
      /INVALID_TRANSITION/,
    );
    orders.updateOrderStatus(first.order.id, "confirmed", null);
    orders.updateOrderStatus(first.order.id, "in_production", null);
    orders.updateOrderStatus(first.order.id, "ready", null);
    orders.updateOrderStatus(first.order.id, "completed", null);
    assert.equal(orders.canTransitionOrderStatus("completed", "confirmed"), false);
    assert.throws(
      () => orders.updateOrderStatus(first.order.id, "confirmed", null),
      /INVALID_TRANSITION/,
    );
    assert.equal(orders.getOrderByNumber(first.order.number)?.status, "completed");
  } finally {
    db.closeDb();
    for (const suffix of ["", "-wal", "-shm"]) {
      try {
        fs.rmSync(`${dbPath}${suffix}`, { force: true });
      } catch {
        // ignore cleanup errors
      }
    }
  }
});

test("quote creation returns a unique-looking number and hashed access token", async () => {
  const dbPath = path.join(
    os.tmpdir(),
    `matba3ty-quotes-${process.pid}-${Date.now()}.db`,
  );
  process.env.DATABASE_PATH = dbPath;
  process.env.SESSION_SECRET = "test-secret-".padEnd(48, "x");

  const db = await import("../lib/db");
  const seed = await import("../lib/seed");
  const quotes = await import("../lib/quotes");
  const secrets = await import("../lib/secrets");

  try {
    db.getDb();
    seed.seedBaseData();
    const result = quotes.createQuote({
      customerName: "عميل عرض",
      phone: "01100000000",
      productName: "منتج",
      notes: "تفاصيل",
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.match(result.quote.number, /^Q-\d{8}-[A-Z0-9]{5}$/);
    assert.equal(result.quote.access_token_hash, secrets.sha256(result.accessToken));
    assert.equal(quotes.getQuoteByNumber(result.quote.number)?.id, result.quote.id);
  } finally {
    db.closeDb();
    for (const suffix of ["", "-wal", "-shm"]) {
      try {
        fs.rmSync(`${dbPath}${suffix}`, { force: true });
      } catch {
        // ignore cleanup errors
      }
    }
  }
});
