import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("server pricing resolves published rules and refuses incomplete prices", async () => {
  const dbPath = path.join(os.tmpdir(), `matba3ty-test-${process.pid}-${Date.now()}.db`);
  process.env.DATABASE_PATH = dbPath;
  process.env.SESSION_SECRET = "test-secret-".padEnd(48, "x");

  const db = await import("../lib/db");
  const seed = await import("../lib/seed");
  const service = await import("../lib/pricing/service");

  try {
    db.getDb();
    seed.seedBaseData();
    const now = db.nowIso();

    db.run(
      `INSERT INTO papers (id, name, type, gsm, width_cm, height_cm, unit, sheets_per_unit, active, is_sample, created_at, updated_at)
       VALUES (?, ?, 'coated', '350', '70', '100', 'sheet', NULL, 1, 0, ?, ?)`,
      "test-paper",
      "ورق اختبار",
      now,
      now,
    );
    db.run(
      `INSERT INTO paper_prices (id, paper_id, price, effective_from, created_at)
       VALUES (?, ?, '2.5', '2024-01-01', ?)`,
      "test-paper-price",
      "test-paper",
      now,
    );
    db.run(
      `INSERT INTO machines (id, name, method, plate_rule_json, print_rule_json, active, is_sample, created_at, updated_at)
       VALUES (?, 'ماكينة اختبار', 'offset', ?, ?, 1, 0, ?, ?)`,
      "test-machine",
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
       VALUES ('test-round', 'تقريب', 'up_unit', NULL, '[]', 1, 0, ?, ?)`,
      now,
      now,
    );
    db.run(
      `INSERT INTO pricing_rules
        (id, name, strategy, status, version, config_json, notes, created_at, updated_at, published_at)
       VALUES (?, 'قاعدة اختبار', 'detailed', 'published', 3, ?, NULL, ?, ?, ?)`,
      "test-rule",
      JSON.stringify({
        product: {
          components: { paper: true, plates: true, printing: true, finishing: false },
          multiplier: "2",
          roundingPolicyId: "test-round",
          allowedMachines: ["test-machine"],
        },
        paperId: "test-paper",
        machineId: "test-machine",
        roundingPolicyId: "test-round",
      }),
      now,
      now,
      now,
    );
    db.run(
      `INSERT INTO products
        (id, slug, category_id, name_ar, unit_label, pricing_mode, pricing_rule_id, options_json, active, featured, sort_order, created_at, updated_at)
       VALUES ('test-product', 'test-product', NULL, 'منتج اختبار', 'قطعة', 'direct', 'test-rule', '{}', 1, 0, 0, ?, ?)`,
      now,
      now,
    );

    const input = {
      quantity: 1000,
      paperId: "test-paper",
      paperSheets: 500,
      machineId: "test-machine",
      sides: 1,
      colorsFront: 4,
    } as const;

    const calculation = service.calculateProductPrice({
      productId: "test-product",
      pricingInput: input,
    });
    assert.equal(calculation.ok, true);
    assert.ok(calculation.result.actualPrice);
    assert.equal(calculation.rule?.version, 3);

    const publicPrice = service.toPublicPrice(calculation.result, {
      quantity: 1000,
      currency: "EGP",
      ruleVersion: 3,
    });
    assert.equal(publicPrice.ok, true);
    assert.equal(publicPrice.price, calculation.result.actualPrice);

    const tampered = service.calculateProductPrice({
      productId: "test-product",
      pricingInput: {
        ...input,
        manualPrice: "1",
        manualReason: "محاولة من المتصفح",
      },
    });
    assert.equal(tampered.result.actualPrice, calculation.result.actualPrice);

    const quoteOnlyProduct = db.get<{ id: string }>(
      "SELECT id FROM products WHERE slug = 'business-cards'",
    );
    assert.ok(quoteOnlyProduct);
    const quoteOnly = service.calculateProductPrice({
      productId: quoteOnlyProduct.id,
      pricingInput: { quantity: 100 },
    });
    assert.equal(quoteOnly.ok, false);
    assert.equal(quoteOnly.result.errors[0]?.code, "QUOTE_ONLY");

    db.run(
      `INSERT INTO pricing_rules
        (id, name, strategy, status, version, config_json, created_at, updated_at)
       VALUES ('draft-rule', 'مسودة', 'detailed', 'draft', 1, '{}', ?, ?)`,
      now,
      now,
    );
    db.run(
      `INSERT INTO products
        (id, slug, name_ar, unit_label, pricing_mode, pricing_rule_id, options_json, active, featured, sort_order, created_at, updated_at)
       VALUES ('draft-product', 'draft-product', 'منتج مسودة', 'قطعة', 'direct', 'draft-rule', '{}', 1, 0, 0, ?, ?)`,
      now,
      now,
    );
    const draft = service.calculateProductPrice({
      productId: "draft-product",
      pricingInput: { quantity: 100 },
    });
    assert.equal(draft.ok, false);
    assert.equal(draft.result.errors[0]?.code, "PRICING_INCOMPLETE");
  } finally {
    db.getDb().close();
    for (const suffix of ["", "-wal", "-shm"]) {
      try {
        fs.rmSync(`${dbPath}${suffix}`, { force: true });
      } catch {
        // ignore cleanup errors
      }
    }
  }
});
