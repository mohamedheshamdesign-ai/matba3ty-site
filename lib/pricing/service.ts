import Decimal from "decimal.js";
import { all, get, nowIso } from "@/lib/db";
import { parseProductOptions } from "@/lib/product-options";
import { getSettings } from "@/lib/settings";
import { safeJson } from "@/lib/validation";
import { pricingEngine } from "./engine";
import type {
  EngineConfig,
  FinishingOp,
  Machine,
  Paper,
  PriceTable,
  PricingInput,
  PricingProduct,
  PricingResult,
  PricingRuleConfig,
  PublicPriceResult,
  RoundingPolicy,
} from "./types";

type ProductRow = {
  id: string;
  slug: string;
  name_ar: string;
  unit_label: string;
  pricing_mode: "direct" | "quote";
  pricing_rule_id: string | null;
  active: number;
  options_json: string;
};

export type PricingRuleRow = {
  id: string;
  name: string;
  strategy: string;
  status: "draft" | "published";
  version: number;
  config_json: string;
  notes: string | null;
  updated_at: string;
  published_at: string | null;
};

export function listPricingRules(): PricingRuleRow[] {
  return all<PricingRuleRow>(
    "SELECT * FROM pricing_rules ORDER BY updated_at DESC",
  );
}

type PaperRow = {
  id: string;
  name: string;
  type: string | null;
  gsm: string | null;
  width_cm: string | null;
  height_cm: string | null;
  unit: "sheet" | "ream" | "kg" | null;
  sheets_per_unit: string | null;
  supplier: string | null;
  active: number;
  is_sample: number;
};

type MachineRow = {
  id: string;
  name: string;
  method: string | null;
  plate_rule_json: string;
  print_rule_json: string;
  active: number;
  is_sample: number;
};

type FinishingRow = {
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
};

type TableRow = {
  id: string;
  name: string;
  price_type: "total" | "per_unit";
  value_type: "selling" | "cost";
  entries_json: string;
  active: number;
  is_sample: number;
};

type RoundingRow = {
  id: string;
  name: string;
  mode: RoundingPolicy["mode"];
  increment: string | null;
  bands_json: string;
  active: number;
  is_sample: number;
};

export function mapPaper(row: PaperRow): Paper {
  const prices = all<{
    price: string;
    effectiveFrom: string;
    createdAt: string;
  }>(
    `SELECT price, effective_from AS effectiveFrom, created_at AS createdAt
     FROM paper_prices WHERE paper_id = ? ORDER BY effective_from DESC, created_at DESC`,
    row.id,
  );
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    gsm: row.gsm,
    widthCm: row.width_cm,
    heightCm: row.height_cm,
    unit: row.unit ?? "",
    sheetsPerUnit: row.sheets_per_unit,
    supplier: row.supplier,
    active: Boolean(row.active),
    isSample: Boolean(row.is_sample),
    prices,
  };
}

export function mapMachine(row: MachineRow): Machine {
  return {
    id: row.id,
    name: row.name,
    method: row.method,
    active: Boolean(row.active),
    isSample: Boolean(row.is_sample),
    plateRule: safeJson(row.plate_rule_json, null),
    printRule: safeJson(row.print_rule_json, null),
  };
}

export function mapFinishing(row: FinishingRow): FinishingOp {
  return {
    id: row.id,
    name: row.name,
    method: row.method,
    fixed: row.fixed,
    perSheet: row.per_sheet,
    perUnit: row.per_unit,
    perOperation: row.per_operation,
    minCharge: row.min_charge,
    repeatMode: row.repeat_mode,
    tierBasis: row.tier_basis,
    tierPriceType: row.tier_price_type,
    tiers: safeJson(row.tiers_json, []),
    active: Boolean(row.active),
    isSample: Boolean(row.is_sample),
  };
}

export function mapPriceTable(row: TableRow): PriceTable {
  return {
    id: row.id,
    name: row.name,
    priceType: row.price_type,
    valueType: row.value_type,
    entries: safeJson(row.entries_json, []),
    active: Boolean(row.active),
    isSample: Boolean(row.is_sample),
  };
}

export function mapRounding(row: RoundingRow): RoundingPolicy {
  return {
    id: row.id,
    name: row.name,
    mode: row.mode,
    increment: row.increment,
    bands: safeJson(row.bands_json, []),
    active: Boolean(row.active),
    isSample: Boolean(row.is_sample),
  };
}

export function listPapers(): Paper[] {
  return all<PaperRow>("SELECT * FROM papers ORDER BY name COLLATE NOCASE").map(
    mapPaper,
  );
}

export function getPaper(id: string | null | undefined): Paper | null {
  if (!id) return null;
  const row = get<PaperRow>("SELECT * FROM papers WHERE id = ?", id);
  return row ? mapPaper(row) : null;
}

export function listMachines(): Machine[] {
  return all<MachineRow>(
    "SELECT * FROM machines ORDER BY name COLLATE NOCASE",
  ).map(mapMachine);
}

export function getMachine(id: string | null | undefined): Machine | null {
  if (!id) return null;
  const row = get<MachineRow>("SELECT * FROM machines WHERE id = ?", id);
  return row ? mapMachine(row) : null;
}

export function listFinishingOps(): FinishingOp[] {
  return all<FinishingRow>(
    "SELECT * FROM finishing_ops ORDER BY name COLLATE NOCASE",
  ).map(mapFinishing);
}

export function getFinishingMap(): Record<string, FinishingOp> {
  return Object.fromEntries(listFinishingOps().map((op) => [op.id, op]));
}

export function getPriceTable(id: string | null | undefined): PriceTable | null {
  if (!id) return null;
  const row = get<TableRow>("SELECT * FROM price_tables WHERE id = ?", id);
  return row ? mapPriceTable(row) : null;
}

export function listPriceTables(): PriceTable[] {
  return all<TableRow>("SELECT * FROM price_tables ORDER BY name COLLATE NOCASE").map(
    mapPriceTable,
  );
}

export function listRoundingPolicies(): RoundingPolicy[] {
  return all<RoundingRow>(
    "SELECT * FROM rounding_policies ORDER BY name COLLATE NOCASE",
  ).map(mapRounding);
}

export function getRoundingPolicy(
  id: string | null | undefined,
): RoundingPolicy | null {
  if (!id) return null;
  const row = get<RoundingRow>(
    "SELECT * FROM rounding_policies WHERE id = ?",
    id,
  );
  return row ? mapRounding(row) : null;
}

export function getProductRow(id: string): ProductRow | undefined {
  return get<ProductRow>("SELECT * FROM products WHERE id = ?", id);
}

export function getProductBySlug(slug: string): ProductRow | undefined {
  return get<ProductRow>(
    "SELECT * FROM products WHERE slug = ? AND active = 1",
    slug,
  );
}

export function getPricingRule(id: string): PricingRuleRow | undefined {
  return get<PricingRuleRow>("SELECT * FROM pricing_rules WHERE id = ?", id);
}

export function getPublishedRuleForProduct(
  product: ProductRow,
): PricingRuleRow | null {
  if (!product.pricing_rule_id) return null;
  const rule = getPricingRule(product.pricing_rule_id);
  return rule && rule.status === "published" ? rule : null;
}

export function parseRuleConfig(rule: PricingRuleRow): PricingRuleConfig {
  const parsed = safeJson<Partial<PricingRuleConfig>>(rule.config_json, {});
  return {
    product: parsed.product ?? {},
    paperId: parsed.paperId ?? null,
    machineId: parsed.machineId ?? null,
    tableId: parsed.tableId ?? null,
    roundingPolicyId: parsed.roundingPolicyId ?? null,
    notes: parsed.notes,
  };
}

export function buildEngineConfig(input: {
  product: ProductRow;
  rule: PricingRuleRow;
  pricingInput: PricingInput;
  allowDraft?: boolean;
}): { config: EngineConfig; rule: PricingRuleRow; product: ProductRow } {
  const ruleConfig = parseRuleConfig(input.rule);
  const settings = getSettings();
  const paperId = input.pricingInput.paperId || ruleConfig.paperId;
  const machineId = input.pricingInput.machineId || ruleConfig.machineId;
  const productConfig: PricingProduct = {
    ...(ruleConfig.product as PricingProduct),
    id: input.product.id,
    name: input.product.name_ar,
    strategy: input.rule.strategy as PricingProduct["strategy"],
    unitLabel:
      input.product.unit_label || ruleConfig.product.unitLabel || "قطعة",
    active: Boolean(input.product.active),
  };

  const config: EngineConfig = {
    calcDate: new Date().toISOString().slice(0, 10),
    settings: {
      currency: settings.currency || "EGP",
      lowMarginPct: settings.lowMarginPct,
    },
    product: productConfig,
    paper: getPaper(paperId),
    machine: getMachine(machineId),
    finishingOps: getFinishingMap(),
    table: getPriceTable(ruleConfig.tableId),
    rounding: getRoundingPolicy(ruleConfig.roundingPolicyId),
  };
  return { config, rule: input.rule, product: input.product };
}

const CONFIG_ERROR_CODES = new Set([
  "MISSING_CONFIG",
  "INVALID_CONFIG",
  "UNSUPPORTED_RULE",
  "CONFLICTING_RULE",
  "MISSING_TABLE_ENTRY",
  "INVALID_UNIT",
]);

const PUBLIC_WARNING_CODES = new Set([
  "PRINT_SHEETS_DEFAULTED",
  "REPEAT_IGNORED",
]);

export function parsePricingOptions(
  raw: unknown,
): Partial<Omit<PricingInput, "quantity">> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const input = raw as Record<string, unknown>;
  const parsed: Partial<Omit<PricingInput, "quantity">> = {};

  const stringKeys = ["paperId", "machineId", "variant"] as const;
  for (const key of stringKeys) {
    const value = input[key];
    if (typeof value === "string" && value.length > 0 && value.length <= 120) {
      parsed[key] = value;
    }
  }

  const numberKeys = [
    "paperSheets",
    "printSheets",
    "sides",
    "colorsFront",
    "colorsBack",
  ] as const;
  for (const key of numberKeys) {
    const value = input[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      parsed[key] = value;
    } else if (typeof value === "string" && /^\d{1,9}$/.test(value.trim())) {
      parsed[key] = value.trim();
    }
  }

  if (Array.isArray(input.finishing)) {
    parsed.finishing = input.finishing.slice(0, 20).map((selection) => {
      const item =
        selection && typeof selection === "object"
          ? (selection as Record<string, unknown>)
          : {};
      return {
        opId: typeof item.opId === "string" ? item.opId.slice(0, 120) : "",
        repeats:
          typeof item.repeats === "number" || typeof item.repeats === "string"
            ? item.repeats
            : null,
        sheets:
          typeof item.sheets === "number" || typeof item.sheets === "string"
            ? item.sheets
            : null,
        units:
          typeof item.units === "number" || typeof item.units === "string"
            ? item.units
            : null,
      };
    });
  }

  return parsed;
}

type OptionIssue = { field: string; message: string };

const CUSTOMER_OPTION_KEYS = [
  "paperId",
  "paperSheets",
  "printSheets",
  "machineId",
  "sides",
  "colorsFront",
  "colorsBack",
  "variant",
] as const;

function isBlank(value: unknown): boolean {
  return value === undefined || value === null || value === "";
}

/**
 * Checks browser-supplied configuration against the product's own
 * `options_json.fields`. A craft request must not be able to choose papers,
 * machines, quantities, or finishing operations the product never offered.
 */
export function validateCustomerOptions(
  product: ProductRow,
  pricingInput: PricingInput,
  rule: PricingRuleRow,
): OptionIssue[] {
  const issues: OptionIssue[] = [];
  const fields = parseProductOptions(product.options_json).fields;
  const declared = new Map(fields.map((field) => [field.key, field]));

  const values: Record<string, unknown> = {
    paperId: pricingInput.paperId,
    paperSheets: pricingInput.paperSheets,
    printSheets: pricingInput.printSheets,
    machineId: pricingInput.machineId,
    sides: pricingInput.sides,
    colorsFront: pricingInput.colorsFront,
    colorsBack: pricingInput.colorsBack,
    variant: pricingInput.variant,
  };

  for (const key of CUSTOMER_OPTION_KEYS) {
    if (isBlank(values[key])) continue;
    if (!declared.has(key)) {
      issues.push({ field: key, message: "هذا الخيار غير متاح لهذا المنتج" });
    }
  }

  for (const field of fields) {
    const value = values[field.key];
    if (isBlank(value)) {
      if (field.required) {
        issues.push({ field: field.key, message: `اختر ${field.label}` });
      }
      continue;
    }
    if (field.type === "select") {
      const allowed = field.options ?? [];
      if (!allowed.some((option) => option.value === String(value))) {
        issues.push({
          field: field.key,
          message: `قيمة غير صحيحة لخيار ${field.label}`,
        });
      }
      continue;
    }
    const number = Number(value);
    if (!Number.isFinite(number)) {
      issues.push({
        field: field.key,
        message: `أدخل رقمًا صحيحًا لـ${field.label}`,
      });
      continue;
    }
    if (field.min !== undefined && number < field.min) {
      issues.push({
        field: field.key,
        message: `${field.label} لا يقل عن ${field.min}`,
      });
    }
    if (field.max !== undefined && number > field.max) {
      issues.push({
        field: field.key,
        message: `${field.label} لا يزيد عن ${field.max}`,
      });
    }
    if (field.step !== undefined && field.step > 0) {
      const base = field.min ?? 0;
      const steps = (number - base) / field.step;
      if (Math.abs(steps - Math.round(steps)) > 1e-9) {
        issues.push({
          field: field.key,
          message: `${field.label} يجب أن يكون بمضاعفات ${field.step}`,
        });
      }
    }
  }

  const finishing = pricingInput.finishing ?? [];
  if (finishing.length > 0) {
    const productConfig = parseRuleConfig(rule).product;
    if (!productConfig.components?.finishing) {
      issues.push({
        field: "finishing",
        message: "التشطيبات غير متاحة لهذا المنتج",
      });
    } else {
      // The engine treats an empty allow-list as "all existing operations are
      // allowed". Only enforce the list when the rule actually declares one.
      const allowed = productConfig.allowedFinishing ?? [];
      if (
        allowed.length > 0 &&
        finishing.some((selection) => !allowed.includes(selection.opId))
      ) {
        issues.push({
          field: "finishing",
          message: "عملية تشطيب غير متاحة لهذا المنتج",
        });
      }
    }
  }

  return issues;
}

export function sanitizeCustomerInput(input: PricingInput): PricingInput {
  return {
    quantity: input.quantity,
    paperId: input.paperId,
    paperSheets: input.paperSheets,
    printSheets: input.printSheets,
    machineId: input.machineId,
    sides: input.sides,
    colorsFront: input.colorsFront,
    colorsBack: input.colorsBack,
    variant: input.variant,
    finishing: (input.finishing || []).map((selection) => ({
      opId: selection.opId,
      repeats: selection.repeats,
      sheets: selection.sheets,
      units: selection.units,
    })),
  };
}

export function calculateProductPrice(input: {
  productId: string;
  pricingInput: PricingInput;
  admin?: boolean;
  ruleId?: string;
}): {
  ok: boolean;
  result: PricingResult;
  rule: PricingRuleRow | null;
  product: ProductRow | null;
  config: EngineConfig | null;
} {
  const product = getProductRow(input.productId);
  if (!product) {
    return {
      ok: false,
      result: emptyResult("INVALID_INPUT", "المنتج غير موجود", "productId"),
      rule: null,
      product: null,
      config: null,
    };
  }
  if (!product.active && !input.admin) {
    return {
      ok: false,
      result: emptyResult("INVALID_INPUT", "المنتج غير متاح", "productId"),
      rule: null,
      product,
      config: null,
    };
  }
  if (product.pricing_mode !== "direct" && !input.admin) {
    return {
      ok: false,
      result: emptyResult(
        "QUOTE_ONLY",
        "هذا المنتج يتطلب طلب عرض سعر",
        "productId",
      ),
      rule: null,
      product,
      config: null,
    };
  }

  let rule: PricingRuleRow | null = null;
  if (input.ruleId && input.admin) {
    rule = getPricingRule(input.ruleId) ?? null;
  } else if (product.pricing_rule_id) {
    rule = getPublishedRuleForProduct(product);
  }
  if (!rule) {
    return {
      ok: false,
      result: emptyResult(
        "PRICING_INCOMPLETE",
        "لا توجد قاعدة تسعير منشورة لهذا المنتج",
        "productId",
      ),
      rule: null,
      product,
      config: null,
    };
  }

  const pricingInput = input.admin
    ? input.pricingInput
    : sanitizeCustomerInput(input.pricingInput);
  if (!input.admin) {
    const issues = validateCustomerOptions(product, pricingInput, rule);
    if (issues.length > 0) {
      const firstName = issues[0].field ?? "options";
      const result = emptyResult("INVALID_INPUT", issues[0].message, firstName);
      result.errors = issues.map((issue) => ({
        code: "INVALID_INPUT",
        message: issue.message,
        field: issue.field,
      }));
      return { ok: false, result, rule, product, config: null };
    }
  }
  const built = buildEngineConfig({
    product,
    rule,
    pricingInput,
    allowDraft: input.admin,
  });
  const result = pricingEngine.calculate(pricingInput, built.config);
  return {
    ok: result.ok,
    result,
    rule,
    product,
    config: built.config,
  };
}

function emptyResult(
  code: string,
  message: string,
  field?: string,
): PricingResult {
  return {
    engineVersion: pricingEngine.ENGINE_VERSION,
    ok: false,
    errors: [{ code, message, field }],
    warnings: [],
    components: [],
    strategy: null,
  };
}

export function toPublicPrice(
  result: PricingResult,
  input: { quantity: number; currency: string; ruleVersion?: number },
): PublicPriceResult {
  const errors = result.errors.map((error) =>
    CONFIG_ERROR_CODES.has(error.code)
      ? {
          code: "PRICING_INCOMPLETE",
          message:
            "هذا المنتج يحتاج مراجعة سعرية قبل البيع المباشر. يمكنك طلب عرض سعر.",
        }
      : { code: error.code, message: error.message },
  );
  const warnings = result.warnings
    .filter((warning) => PUBLIC_WARNING_CODES.has(warning.code))
    .map((warning) => ({ code: warning.code, message: warning.message }));

  return {
    ok: result.ok,
    errors,
    price: result.ok ? result.actualPrice : undefined,
    unitPrice: result.ok ? result.unitPrice : undefined,
    quantity: input.quantity,
    currency: input.currency,
    pricingRuleVersion: input.ruleVersion,
    warnings,
    calculatedAt: nowIso(),
  };
}

export type RuleValidationIssue = { field: string; message: string };

function isPositiveNumber(value: unknown): boolean {
  if (value === null || value === undefined || value === "") return false;
  try {
    const amount = new Decimal(String(value));
    return amount.isFinite() && amount.greaterThan(0);
  } catch {
    return false;
  }
}

export function validatePricingRule(ruleId: string): RuleValidationIssue[] {
  const rule = getPricingRule(ruleId);
  if (!rule) return [{ field: "rule", message: "قاعدة التسعير غير موجودة" }];
  const issues: RuleValidationIssue[] = [];
  const cfg = parseRuleConfig(rule);
  const strategy = rule.strategy;
  if (!["detailed", "table", "hybrid"].includes(strategy)) {
    issues.push({ field: "strategy", message: "نظام تسعير غير مدعوم" });
  }
  if (
    !cfg.product ||
    typeof cfg.product !== "object" ||
    Array.isArray(cfg.product)
  ) {
    issues.push({ field: "product", message: "إعدادات المنتج غير صالحة" });
  }
  const product = (cfg.product ?? {}) as PricingProduct;
  const rawComponents = product.components;
  const components =
    rawComponents &&
    typeof rawComponents === "object" &&
    !Array.isArray(rawComponents)
      ? (rawComponents as Record<string, unknown>)
      : {};
  if (
    rawComponents &&
    (typeof rawComponents !== "object" || Array.isArray(rawComponents))
  ) {
    issues.push({ field: "product", message: "إعدادات بنود التكلفة غير صالحة" });
  }
  const optionKeys = new Set<string>();
  for (const linked of all<ProductRow>(
    "SELECT * FROM products WHERE pricing_rule_id = ?",
    ruleId,
  )) {
    for (const field of parseProductOptions(linked.options_json).fields) {
      optionKeys.add(field.key);
    }
  }

  const table = cfg.tableId ? getPriceTable(cfg.tableId) : null;
  if (cfg.tableId) {
    if (!table) {
      issues.push({ field: "tableId", message: "جدول الأسعار غير موجود" });
    } else {
      if (table.active === false) {
        issues.push({ field: "tableId", message: "جدول الأسعار موقوف" });
      }
      if (!table.entries?.length) {
        issues.push({ field: "tableId", message: "جدول الأسعار لا يحتوي شرائح" });
      }
    }
  }
  if (strategy !== "detailed" && !cfg.tableId) {
    issues.push({ field: "tableId", message: "هذا النظام يتطلب جدول أسعار" });
  }

  const sellingTable = strategy === "table" && table?.valueType === "selling";
  if (!sellingTable && !isPositiveNumber(product.multiplier)) {
    issues.push({
      field: "multiplier",
      message:
        strategy === "table"
          ? "جدول التكلفة يتطلب معامل سعر بيع أكبر من صفر"
          : "معامل سعر البيع مطلوب ويجب أن يكون أكبر من صفر",
    });
  }

  if (components.paper) {
    if (!cfg.paperId) {
      if (!optionKeys.has("paperId")) {
        issues.push({
          field: "paperId",
          message: "اختر ورقاً للقاعدة أو أضف خيار paperId للمنتج",
        });
      }
    } else {
      const paper = getPaper(cfg.paperId);
      if (!paper) {
        issues.push({ field: "paperId", message: "الورق المحدد غير موجود" });
      } else {
        if (paper.active === false) {
          issues.push({ field: "paperId", message: "الورق المحدد موقوف" });
        }
        const today = new Date().toISOString().slice(0, 10);
        if (!pricingEngine.effectivePaperPrice(paper, today)) {
          issues.push({
            field: "paperId",
            message: "لا يوجد سعر ساري للورق المحدد اليوم",
          });
        }
      }
    }
  }

  if (components.plates || components.printing) {
    if (!cfg.machineId) {
      if (!optionKeys.has("machineId")) {
        issues.push({
          field: "machineId",
          message: "اختر ماكينة للقاعدة أو أضف خيار machineId للمنتج",
        });
      }
    } else {
      const machine = getMachine(cfg.machineId);
      if (!machine) {
        issues.push({ field: "machineId", message: "الماكينة المحددة غير موجودة" });
      } else {
        if (machine.active === false) {
          issues.push({ field: "machineId", message: "الماكينة المحددة موقوفة" });
        }
        const printRule = machine.printRule;
        if (printRule?.tiers?.length) {
          const tierCheck = pricingEngine.validateTiers(
            printRule.tiers,
            "شرائح الطباعة",
          );
          tierCheck.errors.forEach((e) =>
            issues.push({ field: "machineId", message: e.message }),
          );
        }
      }
    }
  }

  if (components.finishing) {
    const finishingIds = [
      ...(product.allowedFinishing ?? []),
      ...(product.requiredFinishing ?? []),
    ];
    const finishingOps = getFinishingMap();
    for (const id of new Set(finishingIds)) {
      const op = finishingOps[id];
      if (!op) {
        issues.push({
          field: "finishing",
          message: `عملية التشطيب «${id}» غير موجودة`,
        });
      } else if (op.active === false) {
        issues.push({
          field: "finishing",
          message: `عملية التشطيب «${op.name}» موقوفة`,
        });
      }
    }
  }

  if (cfg.roundingPolicyId) {
    const rounding = getRoundingPolicy(cfg.roundingPolicyId);
    if (!rounding) {
      issues.push({ field: "rounding", message: "سياسة التقريب غير موجودة" });
    } else {
      if (rounding.active === false) {
        issues.push({ field: "rounding", message: "سياسة التقريب موقوفة" });
      }
      const check = pricingEngine.validateRounding(rounding);
      check.errors.forEach((e) =>
        issues.push({ field: "rounding", message: e.message }),
      );
    }
  }

  if (strategy === "detailed") {
    const hasComponent = Object.values(components).some(Boolean);
    const hasExtras = (product.extras ?? []).length > 0;
    if (!hasComponent && !hasExtras) {
      issues.push({
        field: "product",
        message: "المنتج لا يحتوي أي بند تكلفة مفعّل",
      });
    }
  }

  return issues;
}
