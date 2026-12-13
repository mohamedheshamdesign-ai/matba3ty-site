/* Print Calc Pro — Commercial Pricing Rules v1.0.0 (Phase 5, v3.0.0)
 * UMD: works in Node (module.exports) and in browsers (window.PricingRules).
 * Wraps/extends shared/pricing.js — it NEVER changes the engine: it takes
 * an engine result (cost + pre-tax selling price) and applies the shop's
 * commercial rules ONCE, in this fixed order:
 *   1. rush surcharge (% of the base price, per-quote toggle; % is the
 *      owner's setting)  2. delivery fee (flat amount, per quote)
 *   3. minimum job price floor (owner setting, on the pre-VAT subtotal)
 *   4. VAT 14% (per-quote toggle, OFF by default)
 *   5. rounding to 5 / 10 / 25 EGP (owner setting, applied ONCE at the end)
 *   6. re-check the minimum: a rounded total is never below the minimum
 *      job price (rounded UP to the next step multiple when needed), and
 *      never 0 when the pre-round total is positive.
 * Money: Decimal throughout, round ONCE at the end (half-up), display whole
 * Egyptian pounds only. This module never invents a price: a missing cost
 * or base price returns { ok:false } and the caller must refuse to price.
 *
 * Margin guardrail: the owner sets a minimum margin % in Settings. The
 * margin is (final price - cost) / final price. Below the minimum — or
 * below cost at all — the quote needs the owner's approval. The guardrail
 * is evaluated server-side; the salesperson only ever sees the boolean
 * `needsApproval` plus the plain words "محتاج موافقة", never any cost.
 *
 * Buy-out lines: an outsourced item is priced from the supplier's cost +
 * a markup %. The supplier cost lives on the line under `supplierCost`
 * (a server SENSITIVE_KEYS entry — stripped from every non-owner
 * response) and is also recorded on the supplier as an invoice.
 */
(function (root, factory) {
  function globalDecimal() {
    if (root && root.Decimal) return root.Decimal;
    if (root && root.window && root.window.Decimal) return root.window.Decimal;
    if (typeof window !== 'undefined' && window.Decimal) return window.Decimal;
    if (typeof self !== 'undefined' && self.Decimal) return self.Decimal;
    if (typeof globalThis !== 'undefined' && globalThis.Decimal) return globalThis.Decimal;
    return null;
  }
  var Decimal = null;
  if (typeof module !== 'undefined' && module.exports) {
    try { Decimal = require('./decimal.js'); } catch (e) { Decimal = globalDecimal(); }
  } else {
    Decimal = globalDecimal();
  }
  if (!Decimal) throw new Error('PricingRules: Decimal.js is required (load shared/decimal.js first)');
  var api = factory(Decimal);
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  else { root.PricingRules = api; }
})(typeof self !== 'undefined' ? self : this, function (Decimal) {
  'use strict';

  Decimal.set({ precision: 50, rounding: Decimal.ROUND_HALF_UP });

  var VERSION = '1.0.0';
  var VAT_RATE_PCT = 14;
  var ROUNDING_STEPS = [1, 5, 10, 25];

  function D(x) {
    if (x instanceof Decimal) return x;
    if (x === null || x === undefined || x === '') return new Decimal(0);
    return new Decimal(String(x));
  }
  function isMissing(x) { return x === null || x === undefined || x === ''; }
  function num(x, dflt) { var n = Number(x); return isFinite(n) ? n : (dflt || 0); }
  function decStr(x) { return D(x).toString(); }
  function warn(code, message) { return { code: code, message: message }; }
  function clone(o) { return JSON.parse(JSON.stringify(o === undefined ? null : o)); }

  /* Round half-up to the nearest multiple of `step` (whole pounds).
   * step 1 = plain whole-pound rounding. Never returns 0 for a positive
   * amount: a positive price rounded to a step is at least one step. */
  function roundToStep(value, step) {
    var s = ROUNDING_STEPS.indexOf(num(step, 1)) >= 0 ? num(step, 1) : 1;
    var v = D(value);
    if (v.lte(0)) return 0;
    var rounded = v.div(s).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).times(s).toNumber();
    if (rounded <= 0) rounded = s;
    return rounded;
  }
  /* Smallest multiple of `step` that is >= value (whole pounds). */
  function ceilToStep(value, step) {
    var s = ROUNDING_STEPS.indexOf(num(step, 1)) >= 0 ? num(step, 1) : 1;
    var v = D(value);
    if (v.lte(0)) return 0;
    return v.div(s).ceil().times(s).toNumber();
  }

  /* Owner settings for the commercial rules. Invalid values fall back to
   * the safe default (no guardrail, no rounding, no minimum, no rush)
   * instead of failing the quote. */
  function normalizeCommercialSettings(settings) {
    settings = settings || {};
    var minMarginPct = num(settings.minMarginPct, 0);
    if (minMarginPct < 0 || minMarginPct >= 100) minMarginPct = 0;
    var roundingStep = num(settings.roundingStep, 1);
    if (ROUNDING_STEPS.indexOf(roundingStep) < 0) roundingStep = 1;
    var minJobPrice = num(settings.minJobPrice, 0);
    if (minJobPrice < 0) minJobPrice = 0;
    minJobPrice = Math.floor(minJobPrice);
    var rushSurchargePct = num(settings.rushSurchargePct, 0);
    if (rushSurchargePct < 0 || rushSurchargePct > 100) rushSurchargePct = 0;
    return {
      minMarginPct: minMarginPct,
      roundingStep: roundingStep,
      minJobPrice: minJobPrice,
      rushSurchargePct: rushSurchargePct
    };
  }

  /* Per-quote commercial choices. VAT is OFF unless explicitly on;
   * rush is OFF unless explicitly on; delivery fee defaults to 0. */
  function normalizeCommercialOptions(options) {
    options = options || {};
    var deliveryFee = D(options.deliveryFee || 0);
    if (deliveryFee.lt(0) || !deliveryFee.isFinite()) deliveryFee = D(0);
    return {
      rush: options.rush === true,
      deliveryFee: decStr(deliveryFee),
      vatApply: options.vatApply === true || options.vat === true
    };
  }

  /* Margin guardrail, pure: cost and final price are Decimal-compatible.
   * marginPct = (price - cost) / price * 100 (0 when price is 0).
   * needsApproval when the margin is below the owner's minimum (only
   * when a minimum is set, > 0) or when the price is below cost. */
  function evaluateMargin(cost, price, minMarginPct) {
    var c = D(cost), p = D(price);
    var min = num(minMarginPct, 0);
    var profit = p.minus(c);
    var marginPct = p.gt(0) ? profit.div(p).times(100) : D(0);
    var belowMinMargin = min > 0 && marginPct.lt(D(min));
    var belowCost = p.lt(c);
    return {
      cost: decStr(c),
      price: decStr(p),
      marginPct: decStr(marginPct),
      minMarginPct: min,
      belowMinMargin: belowMinMargin,
      belowCost: belowCost,
      needsApproval: belowMinMargin || belowCost
    };
  }

  /* One outsourced (buy-out) line: supplier cost + markup % -> selling
   * price. Exact Decimal math, rounded ONCE half-up to whole pounds.
   * qty must be a positive integer; supplierCost >= 0; markupPct >= 0. */
  function priceBuyoutLine(input) {
    input = input || {};
    var qty = num(input.qty, 0);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100000)
      return { ok: false, warnings: [warn('INVALID_SPEC', 'qty must be a positive integer')] };
    if (isMissing(input.supplierCost))
      return { ok: false, warnings: [warn('INVALID_SPEC', 'supplierCost is required')] };
    var supplierCost;
    try { supplierCost = D(input.supplierCost); } catch (e) {
      return { ok: false, warnings: [warn('INVALID_SPEC', 'supplierCost is not a number')] };
    }
    if (!supplierCost.isFinite() || supplierCost.lt(0))
      return { ok: false, warnings: [warn('INVALID_SPEC', 'supplierCost must be 0 or more')] };
    var markupPct = num(input.markupPct, 0);
    if (markupPct < 0 || markupPct > 1000)
      return { ok: false, warnings: [warn('INVALID_SPEC', 'markupPct must be between 0 and 1000')] };
    var unitPrice = supplierCost.times(D(1).plus(D(markupPct).div(100)))
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
    var supplierTotalCost = supplierCost.times(qty);
    return {
      ok: true, warnings: [],
      unitPrice: unitPrice,
      total: unitPrice * qty,
      supplierCost: decStr(supplierCost),
      supplierTotalCost: decStr(supplierTotalCost),
      markupPct: markupPct,
      qty: qty
    };
  }

  /* Apply the commercial rules to one quote.
   * input: { basePrice, cost, settings, options }
   *   basePrice — pre-tax selling subtotal: the engine's priceAfterDiscount
   *     PLUS any buy-out line selling totals (whole pounds, Decimal-safe).
   *   cost — full cost: the engine's cost PLUS buy-out supplier costs.
   *   settings — owner settings (normalized here).
   *   options — per-quote choices (normalized here; VAT off by default).
   * Returns the full selling-only breakdown plus the guardrail verdict.
   * The `cost` and `marginPct` fields are owner-only data: the server
   * strips them (marginCheck) from every non-owner response. */
  function applyCommercialRules(input) {
    input = input || {};
    if (isMissing(input.basePrice) || isMissing(input.cost))
      return { ok: false, warnings: [warn('INVALID_SPEC', 'basePrice and cost are required')] };
    var base, cost;
    try {
      base = D(input.basePrice);
      cost = D(input.cost);
    } catch (e) {
      return { ok: false, warnings: [warn('INVALID_SPEC', 'basePrice / cost are not numbers')] };
    }
    if (!base.isFinite() || !cost.isFinite() || base.lt(0) || cost.lt(0))
      return { ok: false, warnings: [warn('INVALID_SPEC', 'basePrice / cost must be 0 or more')] };
    var settings = normalizeCommercialSettings(input.settings);
    var options = normalizeCommercialOptions(input.options);

    var rushAmount = D(0);
    if (options.rush) rushAmount = base.times(D(settings.rushSurchargePct)).div(100);
    var afterRush = base.plus(rushAmount);
    var deliveryFee = D(options.deliveryFee);
    var subtotal = afterRush.plus(deliveryFee);

    var minApplied = false;
    if (settings.minJobPrice > 0 && subtotal.lt(D(settings.minJobPrice))) {
      subtotal = D(settings.minJobPrice);
      minApplied = true;
    }

    var vatAmount = D(0);
    if (options.vatApply) vatAmount = subtotal.times(D(VAT_RATE_PCT)).div(100);
    var preRoundTotal = subtotal.plus(vatAmount);

    var total = roundToStep(preRoundTotal, settings.roundingStep);
    // The rounded total must never fall below the minimum job price:
    // round UP to the next step multiple when it does.
    if (settings.minJobPrice > 0 && total < settings.minJobPrice) {
      total = ceilToStep(settings.minJobPrice, settings.roundingStep);
      minApplied = true;
    }

    var margin = evaluateMargin(cost, D(total), settings.minMarginPct);

    return {
      ok: true, warnings: [],
      basePrice: decStr(base),
      rush: options.rush,
      rushSurchargePct: options.rush ? settings.rushSurchargePct : 0,
      rushAmount: decStr(rushAmount),
      deliveryFee: decStr(deliveryFee),
      minJobPrice: settings.minJobPrice,
      minApplied: minApplied,
      vatApply: options.vatApply,
      vatRatePct: VAT_RATE_PCT,
      vatAmount: decStr(vatAmount),
      preRoundTotal: decStr(preRoundTotal),
      roundingStep: settings.roundingStep,
      total: total,
      marginPct: decStr(margin.marginPct),
      minMarginPct: settings.minMarginPct,
      belowMinMargin: margin.belowMinMargin,
      belowCost: margin.belowCost,
      needsApproval: margin.needsApproval
    };
  }

  return {
    version: VERSION,
    VAT_RATE_PCT: VAT_RATE_PCT,
    ROUNDING_STEPS: ROUNDING_STEPS,
    Decimal: Decimal,
    roundToStep: roundToStep,
    ceilToStep: ceilToStep,
    normalizeCommercialSettings: normalizeCommercialSettings,
    normalizeCommercialOptions: normalizeCommercialOptions,
    evaluateMargin: evaluateMargin,
    priceBuyoutLine: priceBuyoutLine,
    applyCommercialRules: applyCommercialRules
  };
});
