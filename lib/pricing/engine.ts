/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Faithful TypeScript port of the Matba3ty Print Calc pricing engine v1.0.0.
 *
 * Source of truth: `reference/Print-Calc.html` (makePricingEngine, script block 6).
 * The order of operations, tier rules, rounding and profit methodology are kept
 * identical on purpose. Do not "clean up" formulas without a business decision
 * and parity tests.
 */
import Decimal from "decimal.js";
import type {
  EngineConfig,
  PricingComponent,
  PricingError,
  PricingInput,
  PricingResult,
  PricingWarning,
} from "./types";

type Ctx = { errors: PricingError[]; warnings: PricingWarning[] };

export function makePricingEngine(DecimalLib: typeof Decimal) {
  const D = DecimalLib.clone({
    precision: 50,
    rounding: DecimalLib.ROUND_HALF_UP,
  });
  const ENGINE_VERSION = "1.0.0";
  const AR = "٠١٢٣٤٥٦٧٨٩";
  const FA = "۰۱۲۳۴۵۶۷۸۹";

  const ERROR_LABELS: Record<string, string> = {
    INVALID_INPUT: "مدخل غير صالح",
    NON_POSITIVE_QTY: "كمية صفر أو سالبة",
    MISSING_CONFIG: "إعداد ناقص",
    INVALID_CONFIG: "إعداد غير صالح",
    UNSUPPORTED_RULE: "قاعدة غير مدعومة",
    CONFLICTING_RULE: "قواعد متعارضة",
    MISSING_TABLE_ENTRY: "لا يوجد سعر في الجدول",
    INVALID_UNIT: "وحدة قياس غير صالحة",
    DIVISION_BY_ZERO: "قسمة على صفر",
    INVALID_PRICE: "سعر بيع غير مقبول",
  };

  function norm(v: any): string {
    if (v === null || v === undefined) return "";
    if (typeof v === "number") return Number.isFinite(v) ? String(v) : "x";
    let s = String(v).trim();
    s = s
      .replace(/[٠-٩]/g, (c) => String(AR.indexOf(c)))
      .replace(/[۰-۹]/g, (c) => String(FA.indexOf(c)));
    s = s.replace(/٫/g, ".").replace(/[,،٬\s\u00a0]/g, "");
    return s;
  }

  type Parsed =
    | { state: "empty" }
    | { state: "invalid"; raw: string }
    | { state: "ok"; d: Decimal };

  function parse(v: any): Parsed {
    const s = norm(v);
    if (s === "") return { state: "empty" };
    if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) {
      return { state: "invalid", raw: String(v) };
    }
    return { state: "ok", d: new D(s) };
  }

  const isEmpty = (v: any) => parse(v).state === "empty";

  function newCtx(): Ctx {
    return { errors: [], warnings: [] };
  }

  function err(ctx: Ctx, code: string, message: string, field?: string): void {
    if (!ctx.errors.some((e) => e.code === code && e.message === message)) {
      ctx.errors.push({ code, message, field: field || null });
    }
  }

  function warn(ctx: Ctx, code: string, message: string): void {
    ctx.warnings.push({ code, message });
  }

  function num(
    ctx: Ctx,
    v: any,
    label: string,
    field?: string | null,
    o: any = {},
  ): Decimal | null {
    const p = parse(v);
    const cfg = o.kind === "config";
    if (p.state === "empty") {
      if (o.optional) return null;
      err(
        ctx,
        cfg ? "MISSING_CONFIG" : "INVALID_INPUT",
        `${label}: القيمة مطلوبة`,
        field || undefined,
      );
      return null;
    }
    if (p.state === "invalid") {
      err(
        ctx,
        cfg ? "INVALID_CONFIG" : "INVALID_INPUT",
        `${label}: «${p.raw}» ليس رقماً صالحاً`,
        field || undefined,
      );
      return null;
    }
    const d = p.d;
    if (o.int && !d.isInteger()) {
      err(
        ctx,
        cfg ? "INVALID_CONFIG" : "INVALID_INPUT",
        `${label}: يجب أن يكون عدداً صحيحاً`,
        field || undefined,
      );
      return null;
    }
    if (o.positive && d.lte(0)) {
      err(
        ctx,
        o.qty
          ? "NON_POSITIVE_QTY"
          : cfg
            ? "INVALID_CONFIG"
            : "INVALID_INPUT",
        `${label}: يجب أن يكون أكبر من صفر`,
        field || undefined,
      );
      return null;
    }
    if (o.nonNeg && d.lt(0)) {
      err(
        ctx,
        cfg ? "INVALID_CONFIG" : "INVALID_INPUT",
        `${label}: لا يمكن أن يكون سالباً`,
        field || undefined,
      );
      return null;
    }
    if (o.max !== undefined && d.gt(o.max)) {
      err(
        ctx,
        cfg ? "INVALID_CONFIG" : "INVALID_INPUT",
        `${label}: الحد الأقصى ${o.max}`,
        field || undefined,
      );
      return null;
    }
    return d;
  }

  const m2 = (d: Decimal) => d.toDecimalPlaces(2).toFixed(2);
  const fmt = (d: Decimal, cur?: string) => m2(d) + (cur ? " " + cur : "");
  const plain = (d: Decimal) => d.toDecimalPlaces(6).toString();

  /* ---------- tiers ---------- */
  function validateTiers(tiers: any, label: string): Ctx {
    const ctx = newCtx();
    const list: any[] = [];
    (tiers || []).forEach((t: any, i: number) => {
      const r = `${label} — الشريحة ${i + 1}`;
      const from = num(ctx, t.from, `${r}: من`, null, {
        kind: "config",
        nonNeg: true,
      });
      const to = num(ctx, t.to, `${r}: إلى`, null, {
        kind: "config",
        optional: true,
        nonNeg: true,
      });
      const value = num(ctx, t.value, `${r}: القيمة`, null, {
        kind: "config",
        nonNeg: true,
      });
      if (from && to && to.lt(from)) {
        err(ctx, "INVALID_CONFIG", `${r}: «إلى» أصغر من «من»`);
      }
      if (from !== null && value !== null) list.push({ from, to, value, i });
    });
    if (!(tiers || []).length) return ctx;
    list.sort((a, b) => a.from.cmp(b.from));
    for (let k = 0; k < list.length; k++) {
      const a = list[k];
      const b = list[k + 1];
      if (!b) break;
      if (a.to === null) {
        err(
          ctx,
          "CONFLICTING_RULE",
          `${label}: الشريحة ${a.i + 1} مفتوحة النهاية ويجب أن تكون الأخيرة`,
        );
        continue;
      }
      if (b.from.lte(a.to)) {
        err(
          ctx,
          "CONFLICTING_RULE",
          `${label}: الشريحتان ${a.i + 1} و${b.i + 1} متداخلتان`,
        );
      } else if (b.from.gt(a.to.plus(1))) {
        warn(
          ctx,
          "TIER_GAP",
          `${label}: توجد فجوة بين ${plain(a.to)} و${plain(b.from)} — أي كمية داخلها ستُرفض`,
        );
      }
    }
    return ctx;
  }

  function findTier(ctx: Ctx, tiers: any, q: Decimal, label: string) {
    const v = validateTiers(tiers, label);
    if (v.errors.length) {
      v.errors.forEach((e) => err(ctx, e.code, e.message));
      return null;
    }
    if (!(tiers || []).length) {
      err(ctx, "MISSING_CONFIG", `${label}: لا توجد شرائح معرّفة`);
      return null;
    }
    const hits = tiers.filter((t: any) => {
      const f = new D(norm(t.from));
      const to = isEmpty(t.to) ? null : new D(norm(t.to));
      return q.gte(f) && (to === null || q.lte(to));
    });
    if (!hits.length) {
      err(
        ctx,
        "MISSING_CONFIG",
        `${label}: لا توجد شريحة تغطي الكمية ${plain(q)}`,
      );
      return null;
    }
    const t = hits[0];
    return {
      from: new D(norm(t.from)),
      to: isEmpty(t.to) ? null : new D(norm(t.to)),
      value: new D(norm(t.value)),
    };
  }

  const tierText = (t: any) =>
    `${plain(t.from)} – ${t.to === null ? "فأكثر" : plain(t.to)}`;

  /* ---------- paper ---------- */
  function effectivePaperPrice(paper: any, onDate: string) {
    const list = (paper.prices || []).filter(
      (p: any) => p.effectiveFrom && p.effectiveFrom <= onDate,
    );
    list.sort(
      (a: any, b: any) =>
        b.effectiveFrom.localeCompare(a.effectiveFrom) ||
        String(b.createdAt || "").localeCompare(String(a.createdAt || "")),
    );
    return list[0] || null;
  }

  const UNIT_LABEL: Record<string, string> = {
    sheet: "فرخ",
    ream: "رزمة",
    kg: "كيلوجرام",
  };

  function paperComponent(
    ctx: Ctx,
    paper: any,
    sheets: Decimal | null,
    input: PricingInput,
    onDate: string,
    cur: string,
  ): { amount: Decimal; explain: string[] } | null {
    const ex: string[] = [];
    if (!paper) {
      err(ctx, "INVALID_INPUT", "اختر نوع الورق", "paperId");
      return null;
    }
    if (paper.active === false) {
      err(ctx, "INVALID_INPUT", `الورق «${paper.name}» موقوف`, "paperId");
    }
    if (!UNIT_LABEL[paper.unit]) {
      err(
        ctx,
        "INVALID_UNIT",
        `الورق «${paper.name}»: وحدة السعر غير محددة أو غير صالحة`,
      );
      return null;
    }
    let price: Decimal | null = null;
    if (!isEmpty(input.paperPriceOverride)) {
      price = num(
        ctx,
        input.paperPriceOverride,
        "سعر الورق الخاص بهذا الطلب",
        "paperPriceOverride",
        { positive: true },
      );
      if (!String(input.paperOverrideReason || "").trim()) {
        err(
          ctx,
          "INVALID_INPUT",
          "اكتب سبب استخدام سعر ورق خاص بهذا الطلب",
          "paperOverrideReason",
        );
      }
      if (price) {
        ex.push(
          `سعر خاص بهذا الطلب: ${fmt(price, cur)} لكل ${UNIT_LABEL[paper.unit]} (السعر المركزي لم يتغير)`,
        );
      }
    } else {
      const p = effectivePaperPrice(paper, onDate);
      if (!p) {
        err(
          ctx,
          "MISSING_CONFIG",
          `لا يوجد سعر ساري للورق «${paper.name}» بتاريخ ${onDate}`,
          "paperId",
        );
        return null;
      }
      price = num(ctx, p.price, `سعر الورق «${paper.name}»`, null, {
        kind: "config",
        positive: true,
      });
      if (price) {
        ex.push(
          `السعر المعتمد الساري من ${p.effectiveFrom}: ${fmt(price, cur)} لكل ${UNIT_LABEL[paper.unit]}`,
        );
      }
    }
    if (!price || !sheets) return null;
    let perSheet: Decimal;
    if (paper.unit === "sheet") {
      perSheet = price;
    } else if (paper.unit === "ream") {
      const n = num(
        ctx,
        paper.sheetsPerUnit,
        `الورق «${paper.name}»: عدد الأفرخ في الرزمة`,
        null,
        { kind: "config", positive: true, int: true },
      );
      if (!n) return null;
      perSheet = price.div(n);
      ex.push(
        `سعر الفرخ = ${fmt(price)} ÷ ${plain(n)} فرخ = ${plain(perSheet.toDecimalPlaces(4))}`,
      );
    } else {
      const g = num(
        ctx,
        paper.gsm,
        `الورق «${paper.name}»: الجرام`,
        null,
        { kind: "config", positive: true },
      );
      const w = num(
        ctx,
        paper.widthCm,
        `الورق «${paper.name}»: العرض (سم)`,
        null,
        { kind: "config", positive: true },
      );
      const h = num(
        ctx,
        paper.heightCm,
        `الورق «${paper.name}»: الطول (سم)`,
        null,
        { kind: "config", positive: true },
      );
      if (!g || !w || !h) return null;
      const kg = g.times(w.div(100)).times(h.div(100)).div(1000);
      perSheet = price.times(kg);
      ex.push(
        `وزن الفرخ = ${plain(g)} جم/م² × ${plain(w)}×${plain(h)} سم = ${plain(kg.toDecimalPlaces(5))} كجم`,
      );
      ex.push(
        `سعر الفرخ = ${fmt(price)} × ${plain(kg.toDecimalPlaces(5))} = ${plain(perSheet.toDecimalPlaces(4))}`,
      );
    }
    const amount = perSheet.times(sheets);
    ex.push(
      `${plain(sheets)} فرخ × ${plain(perSheet.toDecimalPlaces(4))} = ${fmt(amount, cur)}`,
    );
    return { amount, explain: ex };
  }

  /* ---------- plates ---------- */
  const PLATE_MODES: Record<string, string> = {
    per_color_per_side: "زنك لكل لون في كل وجه",
    per_color: "زنك لكل لون (نفس الزنكات للوجهين)",
    fixed: "عدد ثابت من الزنكات",
    none: "لا تستخدم زنكات",
  };

  function plateComponent(
    ctx: Ctx,
    machine: any,
    sides: Decimal | null,
    cF: Decimal | null,
    cB: Decimal | null,
    cur: string,
  ): { amount: Decimal; explain: string[]; meta?: any } | null {
    const r = machine && machine.plateRule;
    const ex: string[] = [];
    if (!r || !r.mode) {
      err(
        ctx,
        "MISSING_CONFIG",
        `الماكينة «${machine ? machine.name : ""}»: قاعدة الزنكات غير معرّفة`,
      );
      return null;
    }
    if (!PLATE_MODES[r.mode]) {
      err(ctx, "UNSUPPORTED_RULE", `قاعدة زنكات غير مدعومة: ${r.mode}`);
      return null;
    }
    ex.push(`القاعدة: ${PLATE_MODES[r.mode]}`);
    if (r.mode === "none") {
      ex.push("لا توجد تكلفة زنكات");
      return { amount: new D(0), explain: ex };
    }
    let count: Decimal | null;
    if (r.mode === "fixed") {
      count = num(ctx, r.fixedCount, "عدد الزنكات الثابت", null, {
        kind: "config",
        positive: true,
        int: true,
      });
    } else {
      if (!cF || !sides || (sides.eq(2) && !cB)) return null;
      if (r.mode === "per_color_per_side") {
        count = sides.eq(2) ? cF.plus(cB!) : cF;
        ex.push(
          `عدد الزنكات = ${plain(cF)}${sides.eq(2) ? " + " + plain(cB!) : ""} = ${plain(count)}`,
        );
      } else {
        count = sides.eq(2) ? D.max(cF, cB!) : cF;
        ex.push(`عدد الزنكات = ${plain(count)} (أكبر عدد ألوان)`);
      }
    }
    const per = num(ctx, r.perPlate, "سعر الزنك الواحد", null, {
      kind: "config",
      nonNeg: true,
    });
    const setup = num(ctx, r.setup, "رسوم تجهيز الزنكات", null, {
      kind: "config",
      nonNeg: true,
      optional: true,
    });
    if (!count || per === null) return null;
    let amount = count.times(per);
    ex.push(`${plain(count)} زنك × ${fmt(per)} = ${fmt(amount, cur)}`);
    if (setup && setup.gt(0)) {
      amount = amount.plus(setup);
      ex.push(`+ رسوم تجهيز ثابتة ${fmt(setup, cur)}`);
    }
    return { amount, explain: ex, meta: { plates: plain(count) } };
  }

  /* ---------- printing ---------- */
  const PRINT_BASES: Record<string, string> = {
    per_sheet: "لكل فرخ طباعة",
    per_1000_sheets: "لكل 1000 فرخ طباعة",
    per_unit: "لكل وحدة منتجة",
    per_1000_units: "لكل 1000 وحدة",
    tiered_sheets: "شرائح حسب عدد الأفرخ",
    tiered_units: "شرائح حسب الكمية",
  };

  function countBlocks(ctx: Ctx, count: Decimal, r: any) {
    if (r.thousandRounding === "ceil") {
      return {
        b: count.div(1000).ceil(),
        t: `${plain(count)} ÷ 1000 مقرّبة لأعلى = ${plain(count.div(1000).ceil())} ألف`,
      };
    }
    if (r.thousandRounding === "exact") {
      return {
        b: count.div(1000),
        t: `${plain(count)} ÷ 1000 = ${plain(count.div(1000))} ألف`,
      };
    }
    err(
      ctx,
      "MISSING_CONFIG",
      "قاعدة الطباعة: حدّد طريقة حساب الألف (فعلي أم مقرّب لأعلى)",
    );
    return null;
  }

  function printComponent(
    ctx: Ctx,
    machine: any,
    q: any,
    sides: Decimal | null,
    cF: Decimal | null,
    cB: Decimal | null,
    cur: string,
  ): { amount: Decimal; explain: string[] } | null {
    const r = machine && machine.printRule;
    const ex: string[] = [];
    if (!r || !r.basis) {
      err(
        ctx,
        "MISSING_CONFIG",
        `الماكينة «${machine ? machine.name : ""}»: قاعدة الطباعة غير معرّفة`,
      );
      return null;
    }
    if (!PRINT_BASES[r.basis]) {
      err(ctx, "UNSUPPORTED_RULE", `أساس طباعة غير مدعوم: ${r.basis}`);
      return null;
    }
    ex.push(`الأساس: ${PRINT_BASES[r.basis]}`);
    const bySheets = /sheets/.test(r.basis);
    const count: Decimal | null = bySheets ? q.printSheets() : q.units;
    if (!count) return null;
    let base: Decimal;
    if (r.basis.startsWith("tiered")) {
      const t: any = findTier(ctx, r.tiers, count, "شرائح الطباعة");
      if (!t) return null;
      if (r.tierPriceType === "flat") {
        base = t.value;
        ex.push(`الشريحة ${tierText(t)}: مبلغ ثابت ${fmt(base)}`);
      } else if (r.tierPriceType === "rate") {
        base = count.times(t.value);
        ex.push(
          `الشريحة ${tierText(t)}: ${plain(count)} × ${fmt(t.value)} = ${fmt(base)}`,
        );
      } else {
        err(
          ctx,
          "MISSING_CONFIG",
          "شرائح الطباعة: حدّد هل القيمة سعر للوحدة أم مبلغ ثابت للشريحة",
        );
        return null;
      }
    } else {
      const rate = num(ctx, r.rate, "سعر الطباعة", null, {
        kind: "config",
        nonNeg: true,
      });
      if (rate === null) return null;
      if (r.basis.startsWith("per_1000")) {
        const bl = countBlocks(ctx, count, r);
        if (!bl) return null;
        base = bl.b.times(rate);
        ex.push(`${bl.t} × ${fmt(rate)} = ${fmt(base)}`);
      } else {
        base = count.times(rate);
        ex.push(`${plain(count)} × ${fmt(rate)} = ${fmt(base)}`);
      }
    }
    let front = base;
    let back = new D(0);
    if (r.perColor) {
      if (!cF) return null;
      front = base.times(cF);
      ex.push(`الوجه: × ${plain(cF)} لون = ${fmt(front)}`);
    }
    if (sides && sides.eq(2)) {
      if (r.perColor && !cB) return null;
      const bf = num(ctx, r.backFactor, "معامل طباعة الظهر", null, {
        kind: "config",
        nonNeg: true,
      });
      if (bf === null) return null;
      back = (r.perColor ? base.times(cB!) : base).times(bf);
      ex.push(
        `الظهر: ${
          r.perColor
            ? fmt(base) + " × " + plain(cB!) + " لون × "
            : fmt(base) + " × "
        }معامل ${plain(bf)} = ${fmt(back)}`,
      );
    }
    let amount = front.plus(back);
    const setup = num(ctx, r.setup, "رسوم تجهيز الطباعة", null, {
      kind: "config",
      nonNeg: true,
      optional: true,
    });
    if (setup && setup.gt(0)) {
      amount = amount.plus(setup);
      ex.push(`+ تجهيز ${fmt(setup)}`);
    }
    (r.extras || []).forEach((x: any, i: number) => {
      const a = num(ctx, x.amount, `رسم إضافي ${i + 1} في الطباعة`, null, {
        kind: "config",
        nonNeg: true,
      });
      if (a && a.gt(0)) {
        amount = amount.plus(a);
        ex.push(`+ ${x.name || "رسم إضافي"} ${fmt(a)}`);
      }
    });
    const min = num(ctx, r.minCharge, "الحد الأدنى للطباعة", null, {
      kind: "config",
      nonNeg: true,
      optional: true,
    });
    if (min && amount.lt(min)) {
      ex.push(
        `الإجمالي ${fmt(amount)} أقل من الحد الأدنى؛ يُطبق ${fmt(min)}`,
      );
      amount = min;
    }
    ex.push(`إجمالي الطباعة = ${fmt(amount, cur)}`);
    return { amount, explain: ex };
  }

  /* ---------- finishing ---------- */
  function finishingComponent(
    ctx: Ctx,
    op: any,
    sel: any,
    q: any,
    cur: string,
  ): { amount: Decimal; explain: string[] } | null {
    const ex: string[] = [];
    const L = `«${op.name}»`;
    if (op.active === false) {
      err(ctx, "INVALID_INPUT", `عملية التشطيب ${L} موقوفة`);
    }
    const reps = num(
      ctx,
      isEmpty(sel.repeats) ? "1" : sel.repeats,
      `${L}: عدد مرات التكرار`,
      null,
      { positive: true, int: true },
    );
    const sheets = !isEmpty(sel.sheets)
      ? num(ctx, sel.sheets, `${L}: عدد الأفرخ`, null, {
          positive: true,
          int: true,
          qty: true,
        })
      : null;
    const units = !isEmpty(sel.units)
      ? num(ctx, sel.units, `${L}: الكمية`, null, {
          positive: true,
          int: true,
          qty: true,
        })
      : null;
    if (!reps) return null;
    const fixed = num(ctx, op.fixed, `${L}: رسم ثابت`, null, {
      kind: "config",
      nonNeg: true,
      optional: true,
    });
    const perSheet = num(ctx, op.perSheet, `${L}: لكل فرخ`, null, {
      kind: "config",
      nonNeg: true,
      optional: true,
    });
    const perUnit = num(ctx, op.perUnit, `${L}: لكل وحدة`, null, {
      kind: "config",
      nonNeg: true,
      optional: true,
    });
    const perOp = num(ctx, op.perOperation, `${L}: لكل مرة تشغيل`, null, {
      kind: "config",
      nonNeg: true,
      optional: true,
    });
    const hasTiers = (op.tiers || []).length > 0;
    if (
      fixed === null &&
      perSheet === null &&
      perUnit === null &&
      perOp === null &&
      !hasTiers
    ) {
      err(ctx, "MISSING_CONFIG", `${L}: لم يُعرّف أي بند تسعير`);
      return null;
    }
    let variable = new D(0);
    if (perSheet !== null) {
      const s = sheets || q.printSheets();
      if (!s) return null;
      const a = s.times(perSheet);
      variable = variable.plus(a);
      ex.push(`${plain(s)} فرخ × ${fmt(perSheet)} = ${fmt(a)}`);
    }
    if (perUnit !== null) {
      const u = units || q.units;
      if (!u) return null;
      const a = u.times(perUnit);
      variable = variable.plus(a);
      ex.push(`${plain(u)} وحدة × ${fmt(perUnit)} = ${fmt(a)}`);
    }
    if (hasTiers) {
      const basis =
        op.tierBasis === "sheets"
          ? sheets || q.printSheets()
          : op.tierBasis === "units"
            ? units || q.units
            : null;
      if (!op.tierBasis) {
        err(ctx, "MISSING_CONFIG", `${L}: حدّد أساس الشرائح (أفرخ أم كمية)`);
        return null;
      }
      if (!basis) return null;
      const t = findTier(ctx, op.tiers, basis, `شرائح ${L}`);
      if (!t) return null;
      if (op.tierPriceType === "flat") {
        variable = variable.plus(t.value);
        ex.push(`شريحة ${tierText(t)}: مبلغ ثابت ${fmt(t.value)}`);
      } else if (op.tierPriceType === "rate") {
        const a = basis.times(t.value);
        variable = variable.plus(a);
        ex.push(
          `شريحة ${tierText(t)}: ${plain(basis)} × ${fmt(t.value)} = ${fmt(a)}`,
        );
      } else {
        err(ctx, "MISSING_CONFIG", `${L}: حدّد نوع قيمة الشريحة`);
        return null;
      }
    }
    const fx = fixed || new D(0);
    let amount: Decimal;
    const mode = op.repeatMode || "variable";
    if (reps.gt(1)) {
      if (mode === "none") {
        warn(
          ctx,
          "REPEAT_IGNORED",
          `${L}: عدد التكرار ${plain(reps)} لا يؤثر لأن العملية مضبوطة على عدم التكرار`,
        );
        amount = fx.plus(variable);
      } else if (mode === "all") {
        amount = fx.plus(variable).times(reps);
        ex.push(`(ثابت ${fmt(fx)} + متغير ${fmt(variable)}) × ${plain(reps)} مرات`);
      } else {
        amount = fx.plus(variable.times(reps));
        ex.push(
          `ثابت ${fmt(fx)} مرة واحدة + متغير ${fmt(variable)} × ${plain(reps)} مرات`,
        );
      }
    } else {
      amount = fx.plus(variable);
      if (fixed) ex.push(`+ رسم ثابت للطلب ${fmt(fx)}`);
    }
    if (perOp !== null) {
      const a = perOp.times(reps);
      amount = amount.plus(a);
      ex.push(`+ ${fmt(perOp)} لكل مرة تشغيل × ${plain(reps)} = ${fmt(a)}`);
    }
    const min = num(ctx, op.minCharge, `${L}: الحد الأدنى`, null, {
      kind: "config",
      nonNeg: true,
      optional: true,
    });
    if (min && amount.lt(min)) {
      ex.push(`أقل من الحد الأدنى؛ يُطبق ${fmt(min)}`);
      amount = min;
    }
    ex.push(`الإجمالي = ${fmt(amount, cur)}`);
    return { amount, explain: ex };
  }

  /* ---------- price tables ---------- */
  function tableComponent(
    ctx: Ctx,
    table: any,
    qty: Decimal,
    variant: string | null | undefined,
    cur: string,
  ): { amount: Decimal; explain: string[] } | null {
    if (!table) {
      err(ctx, "MISSING_CONFIG", "المنتج غير مرتبط بجدول أسعار");
      return null;
    }
    if (!["total", "per_unit"].includes(table.priceType)) {
      err(
        ctx,
        "MISSING_CONFIG",
        `الجدول «${table.name}»: حدّد هل السعر إجمالي أم للوحدة`,
      );
      return null;
    }
    const v = String(variant || "").trim();
    const matches = (table.entries || []).filter((e: any) => {
      const p = parse(e.qty);
      return (
        p.state === "ok" &&
        p.d.eq(qty) &&
        String(e.variant || "").trim() === v
      );
    });
    if (matches.length > 1) {
      err(
        ctx,
        "CONFLICTING_RULE",
        `الجدول «${table.name}»: يوجد أكثر من سعر للكمية ${plain(qty)}${v ? " و«" + v + "»" : ""}`,
      );
      return null;
    }
    if (!matches.length) {
      const avail = (table.entries || [])
        .filter((e: any) => String(e.variant || "").trim() === v)
        .map((e: any) => norm(e.qty))
        .filter(Boolean)
        .sort((a: string, b: string) => Number(a) - Number(b));
      err(
        ctx,
        "MISSING_TABLE_ENTRY",
        `الجدول «${table.name}» لا يحتوي سعراً للكمية ${plain(qty)}${v ? " مع «" + v + "»" : ""}.` +
          (avail.length
            ? ` الكميات المتاحة: ${avail.join("، ")}`
            : " لا توجد كميات لهذا الاختيار."),
        "quantity",
      );
      return null;
    }
    const price = num(
      ctx,
      matches[0].price,
      `سعر الجدول للكمية ${plain(qty)}`,
      null,
      { kind: "config", nonNeg: true },
    );
    if (price === null) return null;
    const amount = table.priceType === "per_unit" ? price.times(qty) : price;
    const ex = [
      `جدول «${table.name}» — الكمية ${plain(qty)}${v ? " — " + v : ""}`,
      table.priceType === "per_unit"
        ? `${fmt(price)} للوحدة × ${plain(qty)} = ${fmt(amount, cur)}`
        : `سعر إجمالي ${fmt(amount, cur)}`,
      table.valueType === "selling"
        ? "قيمة الجدول سعر بيع (لا يُطبق عليها معامل الربح)"
        : "قيمة الجدول تكلفة (يُطبق عليها معامل الربح)",
    ];
    return { amount, explain: ex };
  }

  /* ---------- rounding ---------- */
  const ROUND_MODES: Record<string, string> = {
    none: "بدون تقريب",
    up_unit: "لأعلى لأقرب وحدة عملة",
    nearest_unit: "لأقرب وحدة عملة",
    up_increment: "لأعلى لمضاعف محدد",
    nearest_increment: "لأقرب مضاعف محدد",
    bands: "حسب شرائح القيمة",
  };

  function roundTo(v: Decimal, inc: Decimal, dir: "up" | "nearest") {
    const q = v.div(inc);
    return (
      dir === "up" ? q.ceil() : q.toDecimalPlaces(0, D.ROUND_HALF_UP)
    ).times(inc);
  }

  function applyRounding(
    ctx: Ctx,
    policy: any,
    value: Decimal,
  ): { value: Decimal; text: string } | null {
    if (!policy) {
      return { value, text: "لا توجد سياسة تقريب: السعر بدون تقريب" };
    }
    const m = policy.mode;
    if (!ROUND_MODES[m]) {
      err(ctx, "UNSUPPORTED_RULE", `سياسة تقريب غير مدعومة: ${m}`);
      return null;
    }
    if (m === "none") return { value, text: `«${policy.name}»: بدون تقريب` };
    if (m === "up_unit") {
      return { value: value.ceil(), text: `«${policy.name}»: لأعلى لأقرب وحدة` };
    }
    if (m === "nearest_unit") {
      return {
        value: value.toDecimalPlaces(0, D.ROUND_HALF_UP),
        text: `«${policy.name}»: لأقرب وحدة`,
      };
    }
    if (m === "up_increment" || m === "nearest_increment") {
      const inc = num(
        ctx,
        policy.increment,
        `سياسة «${policy.name}»: مقدار التقريب`,
        null,
        { kind: "config", positive: true },
      );
      if (!inc) return null;
      const dir = m === "up_increment" ? "up" : "nearest";
      return {
        value: roundTo(value, inc, dir),
        text: `«${policy.name}»: ${dir === "up" ? "لأعلى" : "لأقرب"} مضاعف ${plain(inc)}`,
      };
    }
    const bands = (policy.bands || []).map((b: any, i: number) => ({
      upTo: num(ctx, b.upTo, `شريحة التقريب ${i + 1}: حتى`, null, {
        kind: "config",
        optional: true,
        positive: true,
      }),
      inc: num(ctx, b.increment, `شريحة التقريب ${i + 1}: المقدار`, null, {
        kind: "config",
        positive: true,
      }),
      dir: b.direction === "nearest" ? "nearest" : "up",
      i,
    }));
    if (ctx.errors.length) return null;
    if (!bands.length) {
      err(ctx, "MISSING_CONFIG", `سياسة «${policy.name}»: لا توجد شرائح`);
      return null;
    }
    for (let k = 0; k < bands.length; k++) {
      const b = bands[k];
      if (b.upTo === null && k !== bands.length - 1) {
        err(
          ctx,
          "CONFLICTING_RULE",
          `سياسة «${policy.name}»: الشريحة المفتوحة يجب أن تكون الأخيرة`,
        );
        return null;
      }
      if (
        k > 0 &&
        b.upTo !== null &&
        bands[k - 1].upTo !== null &&
        b.upTo.lte(bands[k - 1].upTo!)
      ) {
        err(
          ctx,
          "CONFLICTING_RULE",
          `سياسة «${policy.name}»: حدود الشرائح يجب أن تكون تصاعدية`,
        );
        return null;
      }
    }
    const b = bands.find((x: any) => x.upTo === null || value.lte(x.upTo));
    if (!b) {
      err(
        ctx,
        "MISSING_CONFIG",
        `سياسة «${policy.name}»: لا توجد شريحة تقريب للقيمة ${m2(value)}`,
      );
      return null;
    }
    return {
      value: roundTo(value, b.inc!, b.dir as "up" | "nearest"),
      text: `«${policy.name}»: ${
        b.upTo === null ? "أعلى من آخر حد" : "حتى " + plain(b.upTo)
      } ← ${b.dir === "up" ? "لأعلى" : "لأقرب"} مضاعف ${plain(b.inc!)}`,
    };
  }

  function validateRounding(policy: any): Ctx {
    const ctx = newCtx();
    applyRounding(ctx, policy, new D(1));
    return ctx;
  }

  /* ---------- full calculation ---------- */
  const STRATEGIES: Record<string, string> = {
    detailed: "تفصيلي حسب التكلفة",
    table: "جدول أسعار",
    hybrid: "مختلط",
  };
  const COMP_LABELS: Record<string, string> = {
    table: "سعر الجدول",
    paper: "الورق",
    plates: "الزنكات",
    printing: "الطباعة",
    finishing: "التشطيب",
    extra: "تكاليف أخرى",
  };

  function calculate(input: PricingInput, cfg: EngineConfig): PricingResult {
    const ctx = newCtx();
    const cur = (cfg.settings && cfg.settings.currency) || "";
    const onDate = cfg.calcDate;
    const product: any = cfg.product;
    const comps: {
      key: string;
      label: string;
      amount: Decimal;
      explain: string[];
    }[] = [];
    const out = () => finalize(ctx, comps, input, cfg, null);
    if (!onDate) {
      err(ctx, "INVALID_INPUT", "تاريخ الحساب مطلوب");
      return out();
    }
    if (!product) {
      err(ctx, "INVALID_INPUT", "اختر منتجاً", "productId");
      return out();
    }
    if (product.active === false) {
      err(ctx, "INVALID_INPUT", `المنتج «${product.name}» موقوف`, "productId");
    }
    if (!STRATEGIES[product.strategy]) {
      err(ctx, "UNSUPPORTED_RULE", "نظام التسعير للمنتج غير محدد أو غير مدعوم");
      return out();
    }
    const strategy = product.strategy;
    const C = strategy === "table" ? {} : product.components || {};
    const qty = num(
      ctx,
      input.quantity,
      `الكمية (${product.unitLabel || "وحدة"})`,
      "quantity",
      { positive: true, int: true, qty: true },
    );

    let paperSheets: Decimal | null = null;
    let printSheets: Decimal | null = null;
    let sheetsNoteAdded = false;
    let askedPrint = false;
    if (C.paper) {
      paperSheets = num(
        ctx,
        input.paperSheets,
        "عدد أفرخ الورق",
        "paperSheets",
        { positive: true, int: true, qty: true },
      );
    }
    if (!isEmpty(input.printSheets)) {
      printSheets = num(
        ctx,
        input.printSheets,
        "عدد أفرخ الطباعة",
        "printSheets",
        { positive: true, int: true, qty: true },
      );
    }
    const q = {
      units: qty,
      printSheets(): Decimal | null {
        if (printSheets) return printSheets;
        if (paperSheets) {
          if (!sheetsNoteAdded) {
            warn(
              ctx,
              "PRINT_SHEETS_DEFAULTED",
              "لم يُدخل عدد أفرخ الطباعة؛ استُخدم عدد أفرخ الورق نفسه",
            );
            sheetsNoteAdded = true;
          }
          return paperSheets;
        }
        if (!askedPrint) {
          err(
            ctx,
            "INVALID_INPUT",
            "أدخل عدد أفرخ الطباعة",
            "printSheets",
          );
          askedPrint = true;
        }
        return null;
      },
    };

    let sides: Decimal | null = null;
    let cF: Decimal | null = null;
    let cB: Decimal | null = null;
    let machine: any = null;
    if (C.plates || C.printing) {
      machine = cfg.machine;
      if (!machine) {
        err(ctx, "INVALID_INPUT", "اختر ماكينة الطباعة", "machineId");
      } else {
        if (machine.active === false) {
          err(
            ctx,
            "INVALID_INPUT",
            `الماكينة «${machine.name}» موقوفة`,
            "machineId",
          );
        }
        if (
          (product.allowedMachines || []).length &&
          !product.allowedMachines.includes(machine.id)
        ) {
          err(
            ctx,
            "INVALID_INPUT",
            `الماكينة «${machine.name}» غير مسموحة لهذا المنتج`,
            "machineId",
          );
        }
      }
      sides = num(ctx, input.sides, "عدد الأوجه", "sides", {
        int: true,
        positive: true,
      });
      if (sides && !(sides.eq(1) || sides.eq(2))) {
        err(ctx, "INVALID_INPUT", "عدد الأوجه يجب أن يكون 1 أو 2", "sides");
        sides = null;
      }
      cF = num(ctx, input.colorsFront, "عدد ألوان الوجه", "colorsFront", {
        int: true,
        positive: true,
        max: 12,
      });
      if (sides && sides.eq(2)) {
        cB = num(ctx, input.colorsBack, "عدد ألوان الظهر", "colorsBack", {
          int: true,
          positive: true,
          max: 12,
        });
      }
    }

    const push = (
      key: string,
      label: string,
      r: { amount: Decimal; explain: string[] } | null,
    ) => {
      if (r) comps.push({ key, label, amount: r.amount, explain: r.explain });
    };

    if (strategy !== "detailed" && qty) {
      push(
        "table",
        COMP_LABELS.table,
        tableComponent(ctx, cfg.table, qty, input.variant, cur),
      );
    }
    if (C.paper) {
      push(
        "paper",
        COMP_LABELS.paper,
        paperComponent(ctx, cfg.paper, paperSheets, input, onDate, cur),
      );
    }
    if (C.plates && machine) {
      push(
        "plates",
        COMP_LABELS.plates,
        plateComponent(ctx, machine, sides, cF, cB, cur),
      );
    }
    if (C.printing && machine && qty) {
      push(
        "printing",
        COMP_LABELS.printing,
        printComponent(ctx, machine, q, sides, cF, cB, cur),
      );
    }
    if (C.finishing) {
      const sel: any[] = input.finishing || [];
      const allowed: string[] = product.allowedFinishing || [];
      (product.requiredFinishing || []).forEach((id: string) => {
        if (!sel.some((s) => s.opId === id)) {
          const op = (cfg.finishingOps || {})[id];
          err(
            ctx,
            "INVALID_INPUT",
            `عملية التشطيب «${op ? op.name : id}» إلزامية لهذا المنتج`,
            "finishing",
          );
        }
      });
      sel.forEach((s) => {
        const op = (cfg.finishingOps || {})[s.opId];
        if (!op) {
          err(ctx, "MISSING_CONFIG", "عملية تشطيب محذوفة أو غير موجودة");
          return;
        }
        if (allowed.length && !allowed.includes(s.opId)) {
          err(
            ctx,
            "INVALID_INPUT",
            `«${op.name}» غير مسموحة لهذا المنتج`,
          );
          return;
        }
        if (qty) {
          push(
            "finishing",
            `${COMP_LABELS.finishing}: ${op.name}`,
            finishingComponent(ctx, op, s, q, cur),
          );
        }
      });
    }
    if (strategy !== "table" && qty) {
      (product.extras || []).forEach((x: any, i: number) => {
        const a = num(
          ctx,
          x.amount,
          `${x.name || "تكلفة أخرى " + (i + 1)}: القيمة`,
          null,
          { kind: "config", nonNeg: true },
        );
        if (a === null) return;
        let amount: Decimal;
        let t: string;
        if (x.basis === "fixed") {
          amount = a;
          t = `مبلغ ثابت للطلب ${fmt(a, cur)}`;
        } else if (x.basis === "per_unit") {
          amount = a.times(qty);
          t = `${plain(qty)} × ${fmt(a)} = ${fmt(amount, cur)}`;
        } else if (x.basis === "per_sheet") {
          const s = q.printSheets();
          if (!s) return;
          amount = a.times(s);
          t = `${plain(s)} فرخ × ${fmt(a)} = ${fmt(amount, cur)}`;
        } else {
          err(
            ctx,
            "MISSING_CONFIG",
            `${x.name || "تكلفة أخرى"}: حدّد أساس الحساب`,
          );
          return;
        }
        comps.push({
          key: "extra",
          label: x.name || COMP_LABELS.extra,
          amount,
          explain: [t],
        });
      });
    }
    if (
      strategy === "detailed" &&
      !Object.values(C).some(Boolean) &&
      !(product.extras || []).length
    ) {
      err(ctx, "MISSING_CONFIG", "المنتج لا يحتوي أي بند تكلفة مفعّل");
    }
    return finalize(ctx, comps, input, cfg, qty);
  }

  function finalize(
    ctx: Ctx,
    comps: { key: string; label: string; amount: Decimal; explain: string[] }[],
    input: PricingInput,
    cfg: EngineConfig,
    qty: Decimal | null,
  ): PricingResult {
    const product: any = cfg.product || {};
    const cur = (cfg.settings && cfg.settings.currency) || "";
    const res: PricingResult = {
      engineVersion: ENGINE_VERSION,
      ok: false,
      errors: ctx.errors,
      warnings: ctx.warnings,
      components: comps.map((c) => ({
        key: c.key,
        label: c.label,
        amount: plain(c.amount),
        explain: c.explain,
      })) as PricingComponent[],
      strategy: product.strategy || null,
    };
    if (ctx.errors.length || !qty) return res;
    const sellingTable =
      product.strategy === "table" &&
      cfg.table &&
      cfg.table.valueType === "selling";
    const total = comps.reduce((s, c) => s.plus(c.amount), new D(0));
    let suggested: Decimal;
    if (sellingTable) {
      res.costKnown = false;
      suggested = total;
      res.multiplierText = "سعر الجدول سعر بيع؛ لا يُطبق معامل";
    } else {
      res.costKnown = true;
      res.productionCost = plain(total);
      const m = num(
        ctx,
        product.multiplier,
        `معامل سعر البيع للمنتج «${product.name}»`,
        null,
        { kind: "config", positive: true },
      );
      if (!m) return res;
      if (m.lt(1)) {
        warn(
          ctx,
          "MULTIPLIER_BELOW_ONE",
          `معامل البيع ${plain(m)} أقل من 1 — السعر المقترح أقل من التكلفة`,
        );
      }
      res.multiplier = plain(m);
      suggested = total.times(m);
    }
    res.suggestedBeforeRounding = plain(suggested);
    const r = applyRounding(ctx, cfg.rounding || null, suggested);
    if (product.roundingPolicyId && !cfg.rounding) {
      err(
        ctx,
        "MISSING_CONFIG",
        "سياسة التقريب المرتبطة بالمنتج غير موجودة",
      );
    }
    if (!r || ctx.errors.length) return res;
    res.roundingText = r.text;
    res.suggestedAfterRounding = plain(r.value);
    let finalSuggested = r.value;
    const minP = num(
      ctx,
      product.minPrice,
      "الحد الأدنى لسعر المنتج",
      null,
      { kind: "config", optional: true, nonNeg: true },
    );
    if (minP && finalSuggested.lt(minP)) {
      res.minPriceApplied = true;
      finalSuggested = minP;
      warn(
        ctx,
        "MIN_PRICE_APPLIED",
        `السعر المقترح أقل من الحد الأدنى للمنتج؛ رُفع إلى ${fmt(minP, cur)}`,
      );
    }
    res.finalSuggested = plain(finalSuggested);
    let actual = finalSuggested;
    if (!isEmpty(input.manualPrice)) {
      const mp = num(ctx, input.manualPrice, "سعر البيع اليدوي", "manualPrice", {});
      if (mp !== null) {
        if (!String(input.manualReason || "").trim()) {
          err(
            ctx,
            "INVALID_INPUT",
            "اكتب سبب تعديل سعر البيع يدوياً",
            "manualReason",
          );
        }
        res.manualPrice = plain(mp);
        actual = mp;
      }
    }
    if (actual.lte(0)) {
      err(
        ctx,
        "INVALID_PRICE",
        "سعر البيع يجب أن يكون أكبر من صفر",
        "manualPrice",
      );
    }
    if (ctx.errors.length) return res;
    res.actualPrice = plain(actual);
    res.unitPrice = plain(actual.div(qty));
    if (res.costKnown) {
      const profit = actual.minus(total);
      res.profit = plain(profit);
      res.marginPct = plain(
        profit.div(actual).times(100).toDecimalPlaces(4),
      );
      res.markupPct = total.gt(0)
        ? plain(profit.div(total).times(100).toDecimalPlaces(4))
        : null;
      if (profit.lt(0)) {
        warn(
          ctx,
          "BELOW_COST",
          `سعر البيع أقل من التكلفة بمقدار ${fmt(profit.abs(), cur)}`,
        );
      }
      const low = parse(cfg.settings && cfg.settings.lowMarginPct);
      if (
        low.state === "ok" &&
        profit.gte(0) &&
        profit.div(actual).times(100).lt(low.d)
      ) {
        warn(
          ctx,
          "LOW_MARGIN",
          `هامش الربح أقل من الحد المحدد في الإعدادات (${plain(low.d)}٪)`,
        );
      }
    }
    res.ok = true;
    return res;
  }

  return {
    ENGINE_VERSION,
    ERROR_LABELS,
    STRATEGIES,
    PLATE_MODES,
    PRINT_BASES,
    ROUND_MODES,
    UNIT_LABEL,
    calculate,
    applyRounding: (p: any, v: any) => {
      const c = newCtx();
      const r = applyRounding(c, p, new D(norm(v)));
      return {
        ...c,
        value: r ? plain(r.value) : null,
        text: r ? r.text : null,
      };
    },
    validateTiers,
    validateRounding,
    effectivePaperPrice,
    parse,
    norm,
    isEmpty,
    D,
  };
}

export const pricingEngine = makePricingEngine(Decimal);
