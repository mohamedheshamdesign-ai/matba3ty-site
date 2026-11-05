import crypto from "node:crypto";
import Decimal from "decimal.js";
import { all, get, nowIso, run } from "@/lib/db";

export const PRICING_DATA_KINDS = [
  "papers",
  "machines",
  "finishing",
  "tables",
  "rounding",
] as const;

export type PricingDataKind = (typeof PRICING_DATA_KINDS)[number];

export const PRICING_DATA_LABELS: Record<PricingDataKind, string> = {
  papers: "الورق وأسعاره",
  machines: "الماكينات",
  finishing: "التشطيبات",
  tables: "جداول الأسعار",
  rounding: "سياسات التقريب",
};

export function isPricingDataKind(value: string): value is PricingDataKind {
  return (PRICING_DATA_KINDS as readonly string[]).includes(value);
}

export type PricingDataSummary = {
  id: string;
  name: string;
  active: boolean;
  isSample: boolean;
  updatedAt: string;
  summary: string;
};

export type PaperAdminRow = {
  id: string;
  name: string;
  type: string | null;
  gsm: string | null;
  width_cm: string | null;
  height_cm: string | null;
  unit: "sheet" | "ream" | "kg" | null;
  sheets_per_unit: string | null;
  supplier: string | null;
  notes: string | null;
  active: number;
  is_sample: number;
  created_at: string;
  updated_at: string;
};

export type MachineAdminRow = {
  id: string;
  name: string;
  method: string | null;
  plate_rule_json: string;
  print_rule_json: string;
  active: number;
  is_sample: number;
  updated_at: string;
};

export type FinishingAdminRow = {
  id: string;
  name: string;
  method: string | null;
  fixed: string | null;
  per_sheet: string | null;
  per_unit: string | null;
  per_operation: string | null;
  min_charge: string | null;
  repeat_mode: "variable" | "all" | "none";
  tier_basis: "sheets" | "units" | null;
  tier_price_type: "flat" | "rate" | null;
  tiers_json: string;
  active: number;
  is_sample: number;
  updated_at: string;
};

export type TableAdminRow = {
  id: string;
  name: string;
  price_type: "total" | "per_unit";
  value_type: "selling" | "cost";
  entries_json: string;
  active: number;
  is_sample: number;
  updated_at: string;
};

export type RoundingAdminRow = {
  id: string;
  name: string;
  mode: string;
  increment: string | null;
  bands_json: string;
  active: number;
  is_sample: number;
  updated_at: string;
};

export type PricingDataDetail =
  | { kind: "papers"; row: PaperAdminRow }
  | { kind: "machines"; row: MachineAdminRow }
  | { kind: "finishing"; row: FinishingAdminRow }
  | { kind: "tables"; row: TableAdminRow }
  | { kind: "rounding"; row: RoundingAdminRow };

export type PricingDataRowMap = {
  papers: PaperAdminRow;
  machines: MachineAdminRow;
  finishing: FinishingAdminRow;
  tables: TableAdminRow;
  rounding: RoundingAdminRow;
};

const TABLES: Record<PricingDataKind, string> = {
  papers: "papers",
  machines: "machines",
  finishing: "finishing_ops",
  tables: "price_tables",
  rounding: "rounding_policies",
};

export function listPricingData(kind: PricingDataKind): PricingDataSummary[] {
  if (kind === "papers") {
    return all<{
      id: string;
      name: string;
      active: number;
      is_sample: number;
      updated_at: string;
      unit: string | null;
      latest_price: string | null;
    }>(
      `SELECT p.id, p.name, p.active, p.is_sample, p.updated_at, p.unit,
              (SELECT pp.price FROM paper_prices pp
                WHERE pp.paper_id = p.id
                ORDER BY pp.effective_from DESC, pp.created_at DESC LIMIT 1) AS latest_price
       FROM papers p
       ORDER BY p.active DESC, p.name COLLATE NOCASE`,
    ).map((row) => ({
      id: row.id,
      name: row.name,
      active: Boolean(row.active),
      isSample: Boolean(row.is_sample),
      updatedAt: row.updated_at,
      summary:
        row.latest_price === null
          ? "بدون سعر مسجل"
          : `${row.latest_price} / ${row.unit || "وحدة"}`,
    }));
  }

  if (kind === "machines") {
    return all<{
      id: string;
      name: string;
      method: string | null;
      active: number;
      is_sample: number;
      updated_at: string;
    }>(
      `SELECT id, name, method, active, is_sample, updated_at
       FROM machines ORDER BY active DESC, name COLLATE NOCASE`,
    ).map((row) => ({
      id: row.id,
      name: row.name,
      active: Boolean(row.active),
      isSample: Boolean(row.is_sample),
      updatedAt: row.updated_at,
      summary: row.method || "بدون طريقة طباعة",
    }));
  }

  if (kind === "finishing") {
    return all<{
      id: string;
      name: string;
      method: string | null;
      active: number;
      is_sample: number;
      updated_at: string;
    }>(
      `SELECT id, name, method, active, is_sample, updated_at
       FROM finishing_ops ORDER BY active DESC, name COLLATE NOCASE`,
    ).map((row) => ({
      id: row.id,
      name: row.name,
      active: Boolean(row.active),
      isSample: Boolean(row.is_sample),
      updatedAt: row.updated_at,
      summary: row.method || "بدون طريقة حساب",
    }));
  }

  if (kind === "tables") {
    return all<{
      id: string;
      name: string;
      price_type: string;
      value_type: string;
      active: number;
      is_sample: number;
      updated_at: string;
    }>(
      `SELECT id, name, price_type, value_type, active, is_sample, updated_at
       FROM price_tables ORDER BY active DESC, name COLLATE NOCASE`,
    ).map((row) => ({
      id: row.id,
      name: row.name,
      active: Boolean(row.active),
      isSample: Boolean(row.is_sample),
      updatedAt: row.updated_at,
      summary: `${row.price_type} / ${row.value_type}`,
    }));
  }

  return all<{
    id: string;
    name: string;
    mode: string;
    active: number;
    is_sample: number;
    updated_at: string;
  }>(
    `SELECT id, name, mode, active, is_sample, updated_at
     FROM rounding_policies ORDER BY active DESC, name COLLATE NOCASE`,
  ).map((row) => ({
    id: row.id,
    name: row.name,
    active: Boolean(row.active),
    isSample: Boolean(row.is_sample),
    updatedAt: row.updated_at,
    summary: row.mode,
  }));
}

export function getPricingData<K extends PricingDataKind>(
  kind: K,
  id: string,
): PricingDataRowMap[K] | null {
  const row = get<PricingDataRowMap[K]>(
    `SELECT * FROM ${TABLES[kind]} WHERE id = ?`,
    id,
  );
  return row ?? null;
}

export type PaperPriceRow = {
  id: string;
  price: string;
  effective_from: string;
  created_at: string;
};

export function listPaperPrices(paperId: string): PaperPriceRow[] {
  return all<PaperPriceRow>(
    `SELECT id, price, effective_from, created_at
     FROM paper_prices WHERE paper_id = ?
     ORDER BY effective_from DESC, created_at DESC`,
    paperId,
  );
}

export type FieldErrors = Record<string, string>;
export type Validation<T> =
  | { ok: true; value: T }
  | { ok: false; errors: FieldErrors };

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,63}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const NUMBER_PATTERN = /^\d+(?:\.\d+)?$/;

export function normalizeId(
  value: string,
  fallback: () => string = () => crypto.randomUUID(),
): { ok: true; id: string } | { ok: false; message: string } {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return { ok: true, id: fallback() };
  if (!ID_PATTERN.test(trimmed)) {
    return {
      ok: false,
      message:
        "المعرّف يجب أن يكون حروفًا إنجليزية صغيرة وأرقامًا وشرطات، من 2 إلى 64 حرفًا.",
    };
  }
  return { ok: true, id: trimmed };
}

type NumOptions = {
  label: string;
  required?: boolean;
  min?: string;
  max?: string;
  integer?: boolean;
};

function numeric(
  value: string,
  options: NumOptions,
): { value: string | null; error?: string } {
  const trimmed = value.trim();
  if (!trimmed) {
    if (options.required) return { value: null, error: `${options.label} مطلوب` };
    return { value: null };
  }
  if (!NUMBER_PATTERN.test(trimmed)) {
    return { value: null, error: `${options.label} يجب أن يكون رقمًا غير سالب` };
  }
  const amount = new Decimal(trimmed);
  if (!amount.isFinite()) {
    return { value: null, error: `${options.label} غير صالح` };
  }
  if (options.integer && !amount.isInteger()) {
    return { value: null, error: `${options.label} يجب أن يكون رقمًا صحيحًا` };
  }
  if (options.min !== undefined && amount.lessThan(options.min)) {
    return { value: null, error: `${options.label} لا يقل عن ${options.min}` };
  }
  if (options.max !== undefined && amount.greaterThan(options.max)) {
    return { value: null, error: `${options.label} لا يزيد عن ${options.max}` };
  }
  return { value: amount.toString() };
}

function text(
  value: string,
  label: string,
  maxLength: number,
  required = false,
): { value: string; error?: string } {
  const trimmed = value.trim();
  if (!trimmed) {
    return required
      ? { value: "", error: `${label} مطلوب` }
      : { value: "" };
  }
  if (trimmed.length > maxLength) {
    return { value: trimmed, error: `${label} أطول من ${maxLength} حرفًا` };
  }
  return { value: trimmed };
}

function parseJsonValue(
  value: string,
  label: string,
): { value: unknown; error?: string } {
  const trimmed = value.trim();
  if (!trimmed) return { value: undefined };
  try {
    return { value: JSON.parse(trimmed) };
  } catch {
    return { value: undefined, error: `${label} يجب أن تكون JSON صحيحة` };
  }
}

type TierInput = { from: string; to: string | null; value: string };

function parseTiers(
  value: unknown,
  label: string,
): { value: TierInput[]; errors: string[] } {
  if (value === undefined) return { value: [], errors: [] };
  if (!Array.isArray(value)) {
    return { value: [], errors: [`${label} يجب أن تكون قائمة`] };
  }
  if (value.length > 100) {
    return { value: [], errors: [`${label} أكثر من 100 صف`] };
  }
  const errors: string[] = [];
  const tiers: TierInput[] = [];
  value.forEach((raw, index) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      errors.push(`${label}: الصف ${index + 1} غير صالح`);
      return;
    }
    const item = raw as Record<string, unknown>;
    const from = numeric(String(item.from ?? ""), {
      label: `${label}: من (صف ${index + 1})`,
      required: true,
      min: "0.0001",
    });
    const to = numeric(String(item.to ?? ""), {
      label: `${label}: إلى (صف ${index + 1})`,
      min: "0.0001",
    });
    const amount = numeric(String(item.value ?? ""), {
      label: `${label}: القيمة (صف ${index + 1})`,
      required: true,
    });
    if (from.error) errors.push(from.error);
    if (to.error) errors.push(to.error);
    if (amount.error) errors.push(amount.error);
    if (
      from.value &&
      to.value &&
      new Decimal(to.value).lessThan(new Decimal(from.value))
    ) {
      errors.push(`${label}: «إلى» أصغر من «من» في الصف ${index + 1}`);
    }
    if (from.value && amount.value) {
      tiers.push({ from: from.value, to: to.value, value: amount.value });
    }
  });
  return { value: tiers, errors };
}

function parseObject(
  value: string,
  label: string,
): { value: Record<string, unknown> | null; error?: string } {
  const parsed = parseJsonValue(value, label);
  if (parsed.error) return { value: null, error: parsed.error };
  if (parsed.value === undefined) return { value: null };
  if (
    !parsed.value ||
    typeof parsed.value !== "object" ||
    Array.isArray(parsed.value)
  ) {
    return { value: null, error: `${label} يجب أن تكون كائن JSON` };
  }
  return { value: parsed.value as Record<string, unknown> };
}

function setOrDelete(
  target: Record<string, unknown>,
  key: string,
  source: Record<string, unknown>,
  canonical: (value: unknown) => unknown = (value) => value,
): void {
  if (Object.prototype.hasOwnProperty.call(source, key)) {
    target[key] = canonical(source[key]);
  }
}

function canonicalNumeric(value: unknown, label: string): unknown {
  const result = numeric(String(value ?? ""), { label });
  if (result.error) throw new Error(result.error);
  return result.value;
}

/* ------------------------------------------------------------------ papers */

export type PaperInput = {
  name: string;
  type: string;
  gsm: string;
  widthCm: string;
  heightCm: string;
  unit: string;
  sheetsPerUnit: string;
  supplier: string;
  notes: string;
  active: boolean;
};

export type PaperValues = {
  name: string;
  type: string | null;
  gsm: string | null;
  widthCm: string | null;
  heightCm: string | null;
  unit: "sheet" | "ream" | "kg";
  sheetsPerUnit: string | null;
  supplier: string | null;
  notes: string | null;
  active: boolean;
};

export function validatePaper(input: PaperInput): Validation<PaperValues> {
  const errors: FieldErrors = {};
  const name = text(input.name, "الاسم", 160, true);
  if (name.error) errors.name = name.error;
  const type = text(input.type, "النوع", 80);
  if (type.error) errors.type = type.error;
  const supplier = text(input.supplier, "المورد", 160);
  if (supplier.error) errors.supplier = supplier.error;
  const notes = text(input.notes, "الملاحظات", 2000);
  if (notes.error) errors.notes = notes.error;

  const unit = input.unit.trim();
  if (!["sheet", "ream", "kg"].includes(unit)) {
    errors.unit = "اختر وحدة صحيحة: فرخ أو رزمة أو كيلوجرام";
  }

  const gsm = numeric(input.gsm, {
    label: "الجرام",
    required: unit === "kg",
    min: "1",
    max: "3000",
  });
  if (gsm.error) errors.gsm = gsm.error;
  const width = numeric(input.widthCm, {
    label: "العرض (سم)",
    required: unit === "kg",
    min: "1",
    max: "500",
  });
  if (width.error) errors.widthCm = width.error;
  const height = numeric(input.heightCm, {
    label: "الطول (سم)",
    required: unit === "kg",
    min: "1",
    max: "500",
  });
  if (height.error) errors.heightCm = height.error;
  const sheetsPerUnit = numeric(input.sheetsPerUnit, {
    label: "عدد الأفرخ في الوحدة",
    required: unit === "ream",
    min: "1",
    max: "100000",
    integer: true,
  });
  if (sheetsPerUnit.error) errors.sheetsPerUnit = sheetsPerUnit.error;

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name: name.value,
      type: type.value || null,
      gsm: gsm.value,
      widthCm: width.value,
      heightCm: height.value,
      unit: unit as PaperValues["unit"],
      sheetsPerUnit: sheetsPerUnit.value,
      supplier: supplier.value || null,
      notes: notes.value || null,
      active: input.active,
    },
  };
}

export type PaperPriceInput = { price: string; effectiveFrom: string };

export type PaperPriceValues = { price: string; effectiveFrom: string };

export function validatePaperPrice(
  input: PaperPriceInput,
): Validation<PaperPriceValues> {
  const errors: FieldErrors = {};
  const price = numeric(input.price, {
    label: "السعر",
    required: true,
    min: "0.0001",
    max: "1000000000",
  });
  if (price.error) errors.price = price.error;
  const date = input.effectiveFrom.trim();
  const parsedDate = DATE_PATTERN.test(date)
    ? new Date(`${date}T00:00:00.000Z`)
    : null;
  if (
    !parsedDate ||
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== date
  ) {
    errors.effectiveFrom = "تاريخ السريان يجب أن يكون بصيغة YYYY-MM-DD";
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { price: price.value as string, effectiveFrom: date },
  };
}

export function savePaper(id: string | null, input: PaperValues): string {
  const now = nowIso();
  const paperId = id ?? crypto.randomUUID();
  if (id) {
    run(
      `UPDATE papers
       SET name = ?, type = ?, gsm = ?, width_cm = ?, height_cm = ?, unit = ?,
           sheets_per_unit = ?, supplier = ?, notes = ?, active = ?, updated_at = ?
       WHERE id = ?`,
      input.name,
      input.type,
      input.gsm,
      input.widthCm,
      input.heightCm,
      input.unit,
      input.sheetsPerUnit,
      input.supplier,
      input.notes,
      input.active ? 1 : 0,
      now,
      id,
    );
  } else {
    run(
      `INSERT INTO papers
        (id, name, type, gsm, width_cm, height_cm, unit, sheets_per_unit, supplier, notes,
         active, is_sample, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      paperId,
      input.name,
      input.type,
      input.gsm,
      input.widthCm,
      input.heightCm,
      input.unit,
      input.sheetsPerUnit,
      input.supplier,
      input.notes,
      input.active ? 1 : 0,
      now,
      now,
    );
  }
  return paperId;
}

export function addPaperPrice(
  paperId: string,
  input: PaperPriceValues,
): void {
  run(
    `INSERT INTO paper_prices (id, paper_id, price, effective_from, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    crypto.randomUUID(),
    paperId,
    input.price,
    input.effectiveFrom,
    nowIso(),
  );
}

/* ---------------------------------------------------------------- machines */

export type MachineInput = {
  name: string;
  method: string;
  plateRuleJson: string;
  printRuleJson: string;
  active: boolean;
};

export type MachineValues = {
  name: string;
  method: string | null;
  plateRuleJson: string;
  printRuleJson: string;
  active: boolean;
};

const PLATE_MODES = new Set(["per_color_per_side", "per_color", "fixed", "none"]);
const PRINT_BASES = new Set([
  "per_sheet",
  "per_1000_sheets",
  "per_unit",
  "per_1000_units",
  "tiered_sheets",
  "tiered_units",
]);

export function validateMachine(input: MachineInput): Validation<MachineValues> {
  const errors: FieldErrors = {};
  const name = text(input.name, "الاسم", 160, true);
  if (name.error) errors.name = name.error;
  const method = text(input.method, "طريقة الطباعة", 80);
  if (method.error) errors.method = method.error;

  const plate = parseObject(input.plateRuleJson, "قاعدة الزنكات");
  let plateRuleJson = "{}";
  if (plate.error) {
    errors.plateRuleJson = plate.error;
  } else if (plate.value) {
    try {
      const rule: Record<string, unknown> = {};
      const mode = String(plate.value.mode ?? "").trim();
      if (!PLATE_MODES.has(mode)) {
        throw new Error("قاعدة الزنكات: اختر نظام حساب صحيح");
      }
      rule.mode = mode;
      setOrDelete(rule, "perPlate", plate.value, (v) =>
        canonicalNumeric(v, "سعر الزنكة"),
      );
      setOrDelete(rule, "setup", plate.value, (v) =>
        canonicalNumeric(v, "تكلفة التجهيز"),
      );
      setOrDelete(rule, "fixedCount", plate.value, (v) =>
        canonicalNumeric(v, "عدد الزنكات الثابت"),
      );
      if (
        (mode === "per_color_per_side" || mode === "per_color") &&
        rule.perPlate === undefined
      ) {
        throw new Error("قاعدة الزنكات: سعر الزنكة مطلوب لهذا النظام");
      }
      if (mode === "fixed") {
        const fixedCount = numeric(String(rule.fixedCount ?? ""), {
          label: "عدد الزنكات الثابت",
          required: true,
          min: "1",
          max: "1000",
          integer: true,
        });
        if (fixedCount.error) throw new Error(fixedCount.error);
      }
      plateRuleJson = JSON.stringify(rule);
    } catch (error) {
      errors.plateRuleJson =
        error instanceof Error ? error.message : "قاعدة الزنكات غير صالحة";
    }
  }

  const print = parseObject(input.printRuleJson, "قاعدة الطباعة");
  let printRuleJson = "{}";
  if (print.error) {
    errors.printRuleJson = print.error;
  } else if (print.value) {
    try {
      const rule: Record<string, unknown> = {};
      const basis = String(print.value.basis ?? "").trim();
      if (!PRINT_BASES.has(basis)) {
        throw new Error("قاعدة الطباعة: اختر أساس حساب صحيح");
      }
      rule.basis = basis;
      if (Object.prototype.hasOwnProperty.call(print.value, "rate")) {
        rule.rate = canonicalNumeric(print.value.rate, "سعر الطباعة");
      }
      const thousandRounding = String(
        print.value.thousandRounding ?? "",
      ).trim();
      if (thousandRounding) {
        if (!["ceil", "exact"].includes(thousandRounding)) {
          throw new Error("قاعدة الطباعة: تقريب الألف غير صالح");
        }
        rule.thousandRounding = thousandRounding;
      }
      const tierPriceType = String(print.value.tierPriceType ?? "").trim();
      if (tierPriceType) {
        if (!["flat", "rate"].includes(tierPriceType)) {
          throw new Error("قاعدة الطباعة: نوع سعر الشرائح غير صالح");
        }
        rule.tierPriceType = tierPriceType;
      }
      if (Object.prototype.hasOwnProperty.call(print.value, "perColor")) {
        rule.perColor = print.value.perColor === true;
      }
      setOrDelete(rule, "backFactor", print.value, (v) =>
        canonicalNumeric(v, "معامل الطباعة على الظهر"),
      );
      setOrDelete(rule, "setup", print.value, (v) =>
        canonicalNumeric(v, "تكلفة تجهيز الطباعة"),
      );
      setOrDelete(rule, "minCharge", print.value, (v) =>
        canonicalNumeric(v, "الحد الأدنى للطباعة"),
      );
      if (Object.prototype.hasOwnProperty.call(print.value, "tiers")) {
        const tiers = parseTiers(print.value.tiers, "شرائح الطباعة");
        if (tiers.errors.length) throw new Error(tiers.errors[0]);
        rule.tiers = tiers.value;
      }
      if (Object.prototype.hasOwnProperty.call(print.value, "extras")) {
        const extras = print.value.extras;
        if (!Array.isArray(extras)) {
          throw new Error("إضافات الطباعة يجب أن تكون قائمة");
        }
        rule.extras = extras.slice(0, 20).map((raw, index) => {
          if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
            throw new Error(`إضافة الطباعة ${index + 1} غير صالحة`);
          }
          const item = raw as Record<string, unknown>;
          const label = text(String(item.name ?? ""), "اسم الإضافة", 80);
          if (label.error) throw new Error(label.error);
          const amount = canonicalNumeric(item.amount, "قيمة الإضافة");
          return { ...(label.value ? { name: label.value } : {}), amount };
        });
      }
      if (basis.startsWith("tiered")) {
        if (!Array.isArray(rule.tiers) || rule.tiers.length === 0) {
          throw new Error("قاعدة الطباعة: أضف شريحة واحدة على الأقل");
        }
        if (!rule.tierPriceType) {
          throw new Error(
            "قاعدة الطباعة: حدّد نوع سعر الشرائح (مبلغ ثابت أو سعر للوحدة)",
          );
        }
      } else {
        if (rule.rate === undefined) {
          throw new Error("قاعدة الطباعة: سعر الطباعة مطلوب لهذا الأساس");
        }
        if (basis.startsWith("per_1000") && !rule.thousandRounding) {
          throw new Error(
            "قاعدة الطباعة: حدّد طريقة حساب الألف (فعلي أو مقرّب لأعلى)",
          );
        }
      }
      printRuleJson = JSON.stringify(rule);
    } catch (error) {
      errors.printRuleJson =
        error instanceof Error ? error.message : "قاعدة الطباعة غير صالحة";
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name: name.value,
      method: method.value || null,
      plateRuleJson,
      printRuleJson,
      active: input.active,
    },
  };
}

export function saveMachine(
  id: string | null,
  input: MachineValues,
): string {
  const now = nowIso();
  const machineId = id ?? crypto.randomUUID();
  if (id) {
    run(
      `UPDATE machines
       SET name = ?, method = ?, plate_rule_json = ?, print_rule_json = ?, active = ?, updated_at = ?
       WHERE id = ?`,
      input.name,
      input.method,
      input.plateRuleJson,
      input.printRuleJson,
      input.active ? 1 : 0,
      now,
      id,
    );
  } else {
    run(
      `INSERT INTO machines
        (id, name, method, plate_rule_json, print_rule_json, active, is_sample, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      machineId,
      input.name,
      input.method,
      input.plateRuleJson,
      input.printRuleJson,
      input.active ? 1 : 0,
      now,
      now,
    );
  }
  return machineId;
}

/* ---------------------------------------------------------------- finishing */

export type FinishingInput = {
  name: string;
  method: string;
  fixed: string;
  perSheet: string;
  perUnit: string;
  perOperation: string;
  minCharge: string;
  repeatMode: string;
  tierBasis: string;
  tierPriceType: string;
  tiersJson: string;
  active: boolean;
};

export type FinishingValues = {
  name: string;
  method: string | null;
  fixed: string | null;
  perSheet: string | null;
  perUnit: string | null;
  perOperation: string | null;
  minCharge: string | null;
  repeatMode: "variable" | "all" | "none";
  tierBasis: "sheets" | "units" | null;
  tierPriceType: "flat" | "rate" | null;
  tiersJson: string;
  active: boolean;
};

export function validateFinishing(
  input: FinishingInput,
): Validation<FinishingValues> {
  const errors: FieldErrors = {};
  const name = text(input.name, "الاسم", 160, true);
  if (name.error) errors.name = name.error;
  const method = text(input.method, "طريقة الحساب", 80);
  if (method.error) errors.method = method.error;

  const fields: [
    "fixed" | "perSheet" | "perUnit" | "perOperation" | "minCharge",
    string,
  ][] = [
    ["fixed", "مبلغ ثابت"],
    ["perSheet", "سعر الفرخ"],
    ["perUnit", "سعر الوحدة"],
    ["perOperation", "سعر العملية"],
    ["minCharge", "الحد الأدنى"],
  ];
  const amounts: Record<string, string | null> = {};
  for (const [key, label] of fields) {
    const result = numeric(input[key], { label });
    if (result.error) errors[key] = result.error;
    amounts[key] = result.value;
  }

  const repeatMode = input.repeatMode.trim();
  if (!["variable", "all", "none"].includes(repeatMode)) {
    errors.repeatMode = "اختر طريقة التكرار";
  }
  const tierBasis = input.tierBasis.trim();
  if (tierBasis && !["sheets", "units"].includes(tierBasis)) {
    errors.tierBasis = "أساس الشرائح غير صالح";
  }
  const tierPriceType = input.tierPriceType.trim();
  if (tierPriceType && !["flat", "rate"].includes(tierPriceType)) {
    errors.tierPriceType = "نوع سعر الشرائح غير صالح";
  }

  const parsedTiers = parseJsonValue(input.tiersJson, "الشرائح");
  let tiersJson = "[]";
  if (parsedTiers.error) {
    errors.tiersJson = parsedTiers.error;
  } else if (parsedTiers.value !== undefined) {
    const tiers = parseTiers(parsedTiers.value, "الشرائح");
    if (tiers.errors.length) {
      errors.tiersJson = tiers.errors[0];
    } else {
      tiersJson = JSON.stringify(tiers.value);
      if (tiers.value.length > 0) {
        if (!tierBasis) errors.tierBasis = "حدد أساس الشرائح عند إدخال شرائح";
        if (!tierPriceType) {
          errors.tierPriceType = "حدد نوع سعر الشرائح (مبلغ ثابت أو سعر للوحدة)";
        }
      } else if (tierPriceType) {
        errors.tiersJson = "أضف شرائح عند تحديد نوع سعر الشرائح";
      }
    }
  }

  const hasAmount =
    Boolean(amounts.fixed || amounts.perSheet || amounts.perUnit || amounts.perOperation) ||
    tiersJson !== "[]";
  if (!hasAmount && !Object.keys(errors).length) {
    errors.fixed = "أدخل سعرًا واحدًا على الأقل أو شرائح";
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name: name.value,
      method: method.value || null,
      fixed: amounts.fixed,
      perSheet: amounts.perSheet,
      perUnit: amounts.perUnit,
      perOperation: amounts.perOperation,
      minCharge: amounts.minCharge,
      repeatMode: repeatMode as FinishingValues["repeatMode"],
      tierBasis: (tierBasis || null) as FinishingValues["tierBasis"],
      tierPriceType: (tierPriceType || null) as FinishingValues["tierPriceType"],
      tiersJson,
      active: input.active,
    },
  };
}

export function saveFinishing(
  id: string | null,
  input: FinishingValues,
): string {
  const now = nowIso();
  const finishingId = id ?? crypto.randomUUID();
  if (id) {
    run(
      `UPDATE finishing_ops
       SET name = ?, method = ?, fixed = ?, per_sheet = ?, per_unit = ?, per_operation = ?,
           min_charge = ?, repeat_mode = ?, tier_basis = ?, tier_price_type = ?, tiers_json = ?,
           active = ?, updated_at = ?
       WHERE id = ?`,
      input.name,
      input.method,
      input.fixed,
      input.perSheet,
      input.perUnit,
      input.perOperation,
      input.minCharge,
      input.repeatMode,
      input.tierBasis,
      input.tierPriceType,
      input.tiersJson,
      input.active ? 1 : 0,
      now,
      id,
    );
  } else {
    run(
      `INSERT INTO finishing_ops
        (id, name, method, fixed, per_sheet, per_unit, per_operation, min_charge, repeat_mode,
         tier_basis, tier_price_type, tiers_json, active, is_sample, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      finishingId,
      input.name,
      input.method,
      input.fixed,
      input.perSheet,
      input.perUnit,
      input.perOperation,
      input.minCharge,
      input.repeatMode,
      input.tierBasis,
      input.tierPriceType,
      input.tiersJson,
      input.active ? 1 : 0,
      now,
      now,
    );
  }
  return finishingId;
}

/* ------------------------------------------------------------------ tables */

export type TableInput = {
  name: string;
  priceType: string;
  valueType: string;
  entriesJson: string;
  active: boolean;
};

export type TableValues = {
  name: string;
  priceType: "total" | "per_unit";
  valueType: "selling" | "cost";
  entriesJson: string;
  active: boolean;
};

type TableEntry = { qty: string; variant: string | null; price: string };

function parseEntries(value: unknown): { value: TableEntry[]; errors: string[] } {
  if (!Array.isArray(value)) {
    return { value: [], errors: ["الجدول يجب أن يكون قائمة صفوف"] };
  }
  if (value.length > 2000) {
    return { value: [], errors: ["الجدول أكبر من 2000 صف"] };
  }
  const errors: string[] = [];
  const entries: TableEntry[] = [];
  const seen = new Set<string>();
  value.forEach((raw, index) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      errors.push(`الصف ${index + 1} غير صالح`);
      return;
    }
    const item = raw as Record<string, unknown>;
    const qty = numeric(String(item.qty ?? ""), {
      label: `الكمية (صف ${index + 1})`,
      required: true,
      min: "1",
      max: "1000000000",
      integer: true,
    });
    const price = numeric(String(item.price ?? ""), {
      label: `السعر (صف ${index + 1})`,
      required: true,
      min: "0",
      max: "1000000000",
    });
    const variant = text(String(item.variant ?? ""), "الخيار", 80);
    if (qty.error) errors.push(qty.error);
    if (price.error) errors.push(price.error);
    if (variant.error) errors.push(variant.error);
    if (qty.value && price.value) {
      const key = `${qty.value}|${variant.value}`;
      if (seen.has(key)) {
        errors.push(
          `الصف ${index + 1}: نفس الكمية ونفس الخيار مكرران. احتفظ بصف واحد فقط.`,
        );
        return;
      }
      seen.add(key);
      entries.push({
        qty: qty.value,
        variant: variant.value || null,
        price: price.value,
      });
    }
  });
  return { value: entries, errors };
}

export function validateTable(input: TableInput): Validation<TableValues> {
  const errors: FieldErrors = {};
  const name = text(input.name, "الاسم", 160, true);
  if (name.error) errors.name = name.error;
  if (!["total", "per_unit"].includes(input.priceType)) {
    errors.priceType = "اختر نوع السعر";
  }
  if (!["selling", "cost"].includes(input.valueType)) {
    errors.valueType = "اختر نوع القيمة";
  }
  const parsed = parseJsonValue(input.entriesJson, "صفوف الجدول");
  let entriesJson = "[]";
  if (parsed.error) {
    errors.entriesJson = parsed.error;
  } else if (parsed.value !== undefined) {
    const entries = parseEntries(parsed.value);
    if (entries.errors.length) {
      errors.entriesJson = entries.errors[0];
    } else if (entries.value.length === 0) {
      errors.entriesJson = "أضف صفًا واحدًا على الأقل";
    } else {
      entriesJson = JSON.stringify(entries.value);
    }
  } else {
    errors.entriesJson = "أضف صفًا واحدًا على الأقل";
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name: name.value,
      priceType: input.priceType as TableValues["priceType"],
      valueType: input.valueType as TableValues["valueType"],
      entriesJson,
      active: input.active,
    },
  };
}

export function saveTable(id: string | null, input: TableValues): string {
  const now = nowIso();
  const tableId = id ?? crypto.randomUUID();
  if (id) {
    run(
      `UPDATE price_tables
       SET name = ?, price_type = ?, value_type = ?, entries_json = ?, active = ?, updated_at = ?
       WHERE id = ?`,
      input.name,
      input.priceType,
      input.valueType,
      input.entriesJson,
      input.active ? 1 : 0,
      now,
      id,
    );
  } else {
    run(
      `INSERT INTO price_tables
        (id, name, price_type, value_type, entries_json, active, is_sample, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      tableId,
      input.name,
      input.priceType,
      input.valueType,
      input.entriesJson,
      input.active ? 1 : 0,
      now,
      now,
    );
  }
  return tableId;
}

/* ---------------------------------------------------------------- rounding */

export type RoundingInput = {
  name: string;
  mode: string;
  increment: string;
  bandsJson: string;
  active: boolean;
};

export type RoundingValues = {
  name: string;
  mode: string;
  increment: string | null;
  bandsJson: string;
  active: boolean;
};

const ROUNDING_MODES = new Set([
  "none",
  "up_unit",
  "nearest_unit",
  "up_increment",
  "nearest_increment",
  "bands",
]);

type Band = { upTo: string | null; increment: string; direction: "up" | "nearest" };

function parseBands(value: unknown): { value: Band[]; errors: string[] } {
  if (!Array.isArray(value)) {
    return { value: [], errors: ["الشرائح يجب أن تكون قائمة"] };
  }
  if (value.length > 100) {
    return { value: [], errors: ["الشرائح أكثر من 100 صف"] };
  }
  const errors: string[] = [];
  const bands: Band[] = [];
  value.forEach((raw, index) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      errors.push(`الشريحة ${index + 1} غير صالحة`);
      return;
    }
    const item = raw as Record<string, unknown>;
    const upTo = numeric(String(item.upTo ?? ""), {
      label: `حتى (شريحة ${index + 1})`,
      min: "0.0001",
    });
    const increment = numeric(String(item.increment ?? ""), {
      label: `مقدار التقريب (شريحة ${index + 1})`,
      required: true,
      min: "0.0001",
    });
    const direction = String(item.direction ?? "up").trim();
    if (upTo.error) errors.push(upTo.error);
    if (increment.error) errors.push(increment.error);
    if (!["up", "nearest"].includes(direction)) {
      errors.push(`اتجاه التقريب في الشريحة ${index + 1} غير صالح`);
    }
    if (increment.value) {
      bands.push({
        upTo: upTo.value,
        increment: increment.value,
        direction: direction as Band["direction"],
      });
    }
  });
  return { value: bands, errors };
}

export function validateRounding(
  input: RoundingInput,
): Validation<RoundingValues> {
  const errors: FieldErrors = {};
  const name = text(input.name, "الاسم", 160, true);
  if (name.error) errors.name = name.error;
  const mode = input.mode.trim();
  if (!ROUNDING_MODES.has(mode)) {
    errors.mode = "اختر سياسة تقريب صحيحة";
  }

  const needsIncrement = mode === "up_increment" || mode === "nearest_increment";
  const increment = numeric(input.increment, {
    label: "مقدار التقريب",
    required: needsIncrement,
    min: "0.0001",
  });
  if (increment.error) errors.increment = increment.error;

  const parsed = parseJsonValue(input.bandsJson, "شرائح التقريب");
  let bandsJson = "[]";
  if (parsed.error) {
    errors.bandsJson = parsed.error;
  } else if (parsed.value !== undefined) {
    const bands = parseBands(parsed.value);
    if (bands.errors.length) {
      errors.bandsJson = bands.errors[0];
    } else {
      bandsJson = JSON.stringify(bands.value);
      if (mode === "bands" && bands.value.length === 0) {
        errors.bandsJson = "أضف شريحة تقريب واحدة على الأقل";
      }
    }
  } else if (mode === "bands") {
    errors.bandsJson = "أضف شريحة تقريب واحدة على الأقل";
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name: name.value,
      mode,
      increment: increment.value,
      bandsJson,
      active: input.active,
    },
  };
}

export function saveRounding(
  id: string | null,
  input: RoundingValues,
): string {
  const now = nowIso();
  const roundingId = id ?? crypto.randomUUID();
  if (id) {
    run(
      `UPDATE rounding_policies
       SET name = ?, mode = ?, increment = ?, bands_json = ?, active = ?, updated_at = ?
       WHERE id = ?`,
      input.name,
      input.mode,
      input.increment,
      input.bandsJson,
      input.active ? 1 : 0,
      now,
      id,
    );
  } else {
    run(
      `INSERT INTO rounding_policies
        (id, name, mode, increment, bands_json, active, is_sample, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      roundingId,
      input.name,
      input.mode,
      input.increment,
      input.bandsJson,
      input.active ? 1 : 0,
      now,
      now,
    );
  }
  return roundingId;
}

/* ------------------------------------------------------------------- misc */

export function countActivePublishedRulesUsing(
  kind: PricingDataKind,
  id: string,
): number {
  const column: Record<PricingDataKind, string> = {
    papers: "paperId",
    machines: "machineId",
    finishing: "finishing",
    tables: "tableId",
    rounding: "roundingPolicyId",
  };
  const rows = all<{ id: string; config_json: string }>(
    "SELECT id, config_json FROM pricing_rules WHERE status = 'published'",
  );
  return rows.filter((row) => {
    try {
      const config = JSON.parse(row.config_json) as Record<string, unknown>;
      if (kind === "finishing") {
        const product = (config.product ?? {}) as Record<string, unknown>;
        const list = [
          ...((product.allowedFinishing as string[] | undefined) ?? []),
          ...((product.requiredFinishing as string[] | undefined) ?? []),
        ];
        return list.includes(id);
      }
      if (kind === "papers" || kind === "machines" || kind === "tables" || kind === "rounding") {
        return config[column[kind]] === id;
      }
      return false;
    } catch {
      return false;
    }
  }).length;
}
