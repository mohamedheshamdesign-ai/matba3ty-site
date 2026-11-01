/**
 * Imports the demo rows that exist in print-calc-2026-10-30.xlsx.
 *
 * These are DEMO values authored in the calculator ("مثال تجريبي") and are
 * stored with is_sample = 1. They are never published to customers. Replace
 * them with real business data from the admin dashboard before selling.
 */
import crypto from "node:crypto";
import { getDb, nowIso } from "../lib/db";
import { seedBaseData } from "../lib/seed";

getDb();
seedBaseData();

const now = nowIso();
const paperId = "demo-paper";
const machineId = "demo-machine";
const finishingId = "demo-cutting";
const roundingId = "demo-rounding";
const ruleId = "demo-rule";
const productId = "demo-product";

const statements = [
  {
    sql: `INSERT OR IGNORE INTO papers
      (id, name, type, gsm, width_cm, height_cm, unit, sheets_per_unit, supplier, notes, active, is_sample, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`,
    params: [
      paperId,
      "مثال تجريبي — ورق",
      "",
      "100",
      "70",
      "100",
      "sheet",
      null,
      "",
      "بيانات تجريبية من حاسبة Print Calc. ليست سعراً حقيقياً.",
      now,
      now,
    ],
  },
  {
    sql: `INSERT OR IGNORE INTO paper_prices (id, paper_id, price, effective_from, created_at)
      VALUES (?, ?, ?, ?, ?)`,
    params: [crypto.randomUUID(), paperId, "1", now.slice(0, 10), now],
  },
  {
    sql: `INSERT OR IGNORE INTO machines
      (id, name, method, plate_rule_json, print_rule_json, active, is_sample, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?)`,
    params: [
      machineId,
      "مثال تجريبي — ماكينة",
      "أوفست",
      JSON.stringify({
        mode: "per_color",
        perPlate: "10",
        setup: "0",
      }),
      JSON.stringify({
        basis: "per_1000_sheets",
        rate: "100",
        thousandRounding: "ceil",
        perColor: false,
        backFactor: "1",
        setup: "0",
        extras: [],
        minCharge: "0",
      }),
      now,
      now,
    ],
  },
  {
    sql: `INSERT OR IGNORE INTO finishing_ops
      (id, name, method, fixed, per_sheet, per_unit, per_operation, min_charge,
       repeat_mode, tier_basis, tier_price_type, tiers_json, active, is_sample, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`,
    params: [
      finishingId,
      "مثال تجريبي — قص",
      "قص",
      "10",
      "0.01",
      null,
      null,
      null,
      "variable",
      null,
      null,
      "[]",
      now,
      now,
    ],
  },
  {
    sql: `INSERT OR IGNORE INTO rounding_policies
      (id, name, mode, increment, bands_json, active, is_sample, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?)`,
    params: [
      roundingId,
      "مثال تجريبي — لأعلى لأقرب وحدة",
      "up_unit",
      null,
      "[]",
      now,
      now,
    ],
  },
  {
    sql: `INSERT OR IGNORE INTO pricing_rules
      (id, name, strategy, status, version, config_json, notes, created_at, updated_at, published_at)
      VALUES (?, ?, ?, 'draft', 1, ?, ?, ?, ?, NULL)`,
    params: [
      ruleId,
      "مثال تجريبي — قاعدة تسعير",
      "detailed",
      JSON.stringify({
        product: {
          components: {
            paper: true,
            plates: true,
            printing: true,
            finishing: true,
          },
          multiplier: "1.5",
          roundingPolicyId: roundingId,
          allowedFinishing: [finishingId],
          allowedMachines: [machineId],
        },
        paperId,
        machineId,
        roundingPolicyId: roundingId,
        notes: "بيانات تجريبية فقط — غير منشورة.",
      }),
      "Demo values from the calculator export; never publish as real prices.",
      now,
      now,
    ],
  },
  {
    sql: `INSERT OR IGNORE INTO products
      (id, slug, category_id, name_ar, short_description, description, unit_label,
       pricing_mode, pricing_rule_id, options_json, active, featured, sort_order, created_at, updated_at)
      VALUES (?, ?, NULL, ?, ?, ?, 'قطعة', 'direct', ?, ?, 0, 0, 900, ?, ?)`,
    params: [
      productId,
      "demo-product",
      "مثال تجريبي — منتج",
      "منتج تجريبي غير منشور لاختبار المحرك.",
      "هذا المنتج يستخدم بيانات الحاسبة التجريبية فقط. لا تنشره ولا تعتمد أسعاره.",
      ruleId,
      JSON.stringify({
        specs: ["الكمية", "أفرخ الورق", "الوجهين", "الألوان", "التشطيب"],
        demo: true,
      }),
      now,
      now,
    ],
  },
];

for (const statement of statements) {
  const result = getDb()
    .prepare(statement.sql)
    .run(...statement.params);
  if (Number(result.changes) > 0) {
    const table = statement.sql.match(/INSERT\s+OR\s+IGNORE\s+INTO\s+(\w+)/i)?.[1] ?? "row";
    console.log(`inserted: ${table}`);
  }
}

console.log(
  "Demo data imported as drafts/samples. Product `demo-product` is unpublished and its rule is draft.",
);
