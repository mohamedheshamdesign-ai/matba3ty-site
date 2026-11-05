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
      `INSERT INTO finishing_ops
        (id, name, fixed, per_sheet, per_unit, per_operation, min_charge, repeat_mode,
         tier_basis, tier_price_type, tiers_json, active, is_sample, created_at, updated_at)
       VALUES ('test-cutting', 'قص اختبار', '50', NULL, NULL, NULL, '0', 'none',
         NULL, NULL, '[]', 1, 0, ?, ?)`,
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
          components: { paper: true, plates: true, printing: true, finishing: true },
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
    const productOptions = {
      fields: [
        {
          key: "paperId",
          label: "الورق",
          type: "select",
          required: true,
          options: [{ value: "test-paper", label: "ورق اختبار" }],
        },
        {
          key: "machineId",
          label: "الماكينة",
          type: "select",
          required: true,
          options: [{ value: "test-machine", label: "ماكينة اختبار" }],
        },
        {
          key: "paperSheets",
          label: "أفرخ الورق",
          type: "number",
          min: 1,
          max: 1000000,
          step: 1,
        },
        {
          key: "sides",
          label: "الأوجه",
          type: "select",
          required: true,
          options: [
            { value: "1", label: "وجه واحد" },
            { value: "2", label: "وجهان" },
          ],
        },
        {
          key: "colorsFront",
          label: "ألوان الوجه",
          type: "number",
          min: 0,
          max: 8,
          step: 1,
        },
      ],
    };

    db.run(
      `INSERT INTO products
        (id, slug, category_id, name_ar, unit_label, pricing_mode, pricing_rule_id, options_json, active, featured, sort_order, created_at, updated_at)
       VALUES ('test-product', 'test-product', NULL, 'منتج اختبار', 'قطعة', 'direct', 'test-rule', ?, 1, 0, 0, ?, ?)`,
      JSON.stringify(productOptions),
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

    const unknownPaper = service.calculateProductPrice({
      productId: "test-product",
      pricingInput: { ...input, paperId: "another-paper" },
    });
    assert.equal(unknownPaper.ok, false);
    assert.equal(unknownPaper.result.errors[0]?.code, "INVALID_INPUT");

    const unknownField = service.calculateProductPrice({
      productId: "test-product",
      pricingInput: { ...input, variant: "x" },
    });
    assert.equal(unknownField.ok, false);
    assert.equal(unknownField.result.errors[0]?.code, "INVALID_INPUT");

    const outOfRange = service.calculateProductPrice({
      productId: "test-product",
      pricingInput: { ...input, colorsFront: 99 },
    });
    assert.equal(outOfRange.ok, false);
    assert.equal(outOfRange.result.errors[0]?.code, "INVALID_INPUT");

    const badStep = service.calculateProductPrice({
      productId: "test-product",
      pricingInput: { ...input, paperSheets: 12.5 },
    });
    assert.equal(badStep.ok, false);
    assert.equal(badStep.result.errors[0]?.code, "INVALID_INPUT");

    const missingRequired = service.calculateProductPrice({
      productId: "test-product",
      pricingInput: { ...input, machineId: undefined },
    });
    assert.equal(missingRequired.ok, false);
    assert.equal(missingRequired.result.errors[0]?.code, "INVALID_INPUT");

    const adminBypass = service.calculateProductPrice({
      productId: "test-product",
      pricingInput: { ...input, variant: "admin-only" },
      admin: true,
    });
    assert.equal(adminBypass.ok, true);

    // An empty allow-list means "all existing finishing operations", matching
    // the engine. A declared list must still reject unknown operations.
    const finishingAllowed = service.calculateProductPrice({
      productId: "test-product",
      pricingInput: { ...input, finishing: [{ opId: "test-cutting" }] },
    });
    assert.equal(finishingAllowed.ok, true);

    const ruleRow = db.get<{ config_json: string }>(
      "SELECT config_json FROM pricing_rules WHERE id = 'test-rule'",
    );
    assert.ok(ruleRow);
    const ruleConfig = JSON.parse(ruleRow.config_json);
    ruleConfig.product.allowedFinishing = ["another-op"];
    db.run(
      "UPDATE pricing_rules SET config_json = ? WHERE id = 'test-rule'",
      JSON.stringify(ruleConfig),
    );
    const finishingDenied = service.calculateProductPrice({
      productId: "test-product",
      pricingInput: { ...input, finishing: [{ opId: "test-cutting" }] },
    });
    assert.equal(finishingDenied.ok, false);
    assert.equal(finishingDenied.result.errors[0]?.code, "INVALID_INPUT");

    const validConfig = JSON.parse(ruleRow.config_json);
    const setRuleConfig = (config: unknown) =>
      db.run(
        "UPDATE pricing_rules SET config_json = ? WHERE id = 'test-rule'",
        JSON.stringify(config),
      );

    setRuleConfig(validConfig);
    assert.deepEqual(service.validatePricingRule("test-rule"), []);

    const zeroMultiplier = JSON.parse(JSON.stringify(validConfig));
    zeroMultiplier.product.multiplier = "0";
    setRuleConfig(zeroMultiplier);
    assert.ok(
      service
        .validatePricingRule("test-rule")
        .some((issue) => issue.field === "multiplier"),
    );

    db.run("UPDATE papers SET active = 0 WHERE id = 'test-paper'");
    setRuleConfig(validConfig);
    assert.ok(
      service
        .validatePricingRule("test-rule")
        .some(
          (issue) => issue.field === "paperId" && issue.message.includes("موقوف"),
        ),
    );
    db.run("UPDATE papers SET active = 1 WHERE id = 'test-paper'");
    setRuleConfig(validConfig);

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
