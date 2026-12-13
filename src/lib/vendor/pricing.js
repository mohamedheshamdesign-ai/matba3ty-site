/* Print Calc Pro — Pricing Engine v2.0.0 (+ Phase 5 extensions, v3.0.0)
 * UMD: works in Node (module.exports) and in browsers (window.PricingEngine).
 * Uses Decimal.js (shared/decimal.js). Money: Decimal throughout, round ONCE
 * half-up at the end, display whole Egyptian pounds only. NEVER invents costs:
 * a missing paper price or machine returns { ok:false, warnings:[...] }.
 *
 * Phase 5 additions (engine version stays 2.0.0 — additive only):
 *  - waste model: make-ready sheets + running waste % + finishing waste %
 *    (per machine, via machine.waste or flat fields) flow into pressSheets;
 *  - quantity price breaks (spec.priceBreaks) + compareQuantities();
 *  - best-fit parent sheet (spec.sheetCandidates; explicit sheetW/sheetH
 *    is the owner's override) via chooseBestSheet();
 *  - digital-vs-offset crossover suggestion (spec.suggestComparison;
 *    suggestion only, never switches the job type) via compareDigitalOffset().
 *
 * Spec shapes are documented in vendor-docs/PRICING-INTEGRATION.md.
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
  if (!Decimal) throw new Error('PricingEngine: Decimal.js is required (load shared/decimal.js first)');
  var api = factory(Decimal);
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  else { root.PricingEngine = api; }
})(typeof self !== 'undefined' ? self : this, function (Decimal) {
  'use strict';

  Decimal.set({ precision: 50, rounding: Decimal.ROUND_HALF_UP });

  var VERSION = '2.0.0';

  /* ---------------- helpers ---------------- */

  function D(x) {
    if (x instanceof Decimal) return x;
    if (x === null || x === undefined || x === '') return new Decimal(0);
    return new Decimal(String(x));
  }
  function isMissing(x) { return x === null || x === undefined || x === ''; }
  function num(x, dflt) { var n = Number(x); return isFinite(n) ? n : (dflt || 0); }
  function ceilDec(x) { return D(x).ceil(); }
  /** Round ONCE, half-up, to whole pounds (display). Returns a JS integer. */
  function roundMoney(x) { return D(x).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber(); }
  function decStr(x) { return D(x).toString(); }
  function warn(code, message, field) {
    var w = { code: code, message: message };
    if (field) w.field = field;
    return w;
  }
  function clone(o) { return JSON.parse(JSON.stringify(o === undefined ? null : o)); }
  function isoNow() { return new Date().toISOString(); }

  /* ---------------- sheet layout (mm) ----------------
   * Grid pack + mixed-orientation rows, rotation 0/90, gripper/tail/side margins.
   * Returns { ok, ups, placements:[{x,y,w,h,rot}], method, rotated, utilizationPct,
   *           printableW, printableH, itemBoxW, itemBoxH }.
   */
  function gridPack(W, H, w, h, gap) {
    var cols = Math.floor((W + gap) / (w + gap));
    var rows = Math.floor((H + gap) / (h + gap));
    if (cols < 1 || rows < 1) return null;
    var pl = [];
    for (var r = 0; r < rows; r++)
      for (var c = 0; c < cols; c++)
        pl.push({ x: c * (w + gap), y: r * (h + gap), w: w, h: h, rot: false });
    return { count: cols * rows, placements: pl, method: 'grid' };
  }

  function layoutOnSheet(p) {
    var bleed = num(p.bleed, 0), gap = num(p.gap, 0);
    var m = p.margins || {};
    var left = num(m.left, 0), right = num(m.right, 0), top = num(m.top, 0), bottom = num(m.bottom, 0);
    var W = num(p.sheetW) - left - right;
    var H = num(p.sheetH) - top - bottom;
    if (!(num(p.sheetW) > 0) || !(num(p.sheetH) > 0))
      return { ok: false, ups: 0, placements: [], method: '—', rotated: 0, utilizationPct: 0, error: 'sheet size missing' };
    if (W <= 0 || H <= 0)
      return { ok: false, ups: 0, placements: [], method: '—', rotated: 0, utilizationPct: 0, error: 'margins larger than sheet' };
    var w = num(p.itemW) + 2 * bleed, h = num(p.itemH) + 2 * bleed;
    if (w <= 0 || h <= 0)
      return { ok: false, ups: 0, placements: [], method: '—', rotated: 0, utilizationPct: 0, error: 'item size missing' };
    var orients = [{ w: w, h: h, rot: false }];
    if (p.allowRotate !== false && w !== h) orients.push({ w: h, h: w, rot: true });
    var best = null;
    orients.forEach(function (o) {
      var r = gridPack(W, H, o.w, o.h, gap);
      if (r) {
        r.placements.forEach(function (q) { q.rot = o.rot; });
        if (!best || r.count > best.count) best = { count: r.count, placements: r.placements, method: o.rot ? 'grid (rotated 90°)' : 'grid' };
      }
    });
    // Mixed orientations: split height between the two orientations.
    if (orients.length > 1) {
      var a = orients[0], b = orients[1];
      var colsA = Math.floor((W + gap) / (a.w + gap));
      var colsB = Math.floor((W + gap) / (b.w + gap));
      for (var rowsA = 0; rowsA * (a.h + gap) <= H; rowsA++) {
        var remH = H - rowsA * (a.h + gap);
        var rowsB = Math.max(0, Math.floor((remH + gap) / (b.h + gap)));
        var cnt = rowsA * colsA + rowsB * colsB;
        if (cnt > (best ? best.count : 0)) {
          var pl = [];
          for (var r = 0; r < rowsA; r++)
            for (var c = 0; c < colsA; c++)
              pl.push({ x: c * (a.w + gap), y: r * (a.h + gap), w: a.w, h: a.h, rot: a.rot });
          for (var rb = 0; rb < rowsB; rb++)
            for (var cb = 0; cb < colsB; cb++)
              pl.push({ x: cb * (b.w + gap), y: rowsA * (a.h + gap) + rb * (b.h + gap), w: b.w, h: b.h, rot: b.rot });
          best = { count: cnt, placements: pl, method: 'mixed (portrait/landscape rows)' };
        }
      }
    }
    var itemArea = num(p.itemW) * num(p.itemH);
    var sheetArea = num(p.sheetW) * num(p.sheetH);
    if (!best) {
      return { ok: true, ups: 0, placements: [], method: '—', rotated: 0, utilizationPct: 0,
        printableW: W, printableH: H, itemBoxW: w, itemBoxH: h,
        theoretical: Math.floor(sheetArea / itemArea) };
    }
    var pl2 = best.placements.map(function (q) {
      return { x: q.x + left, y: q.y + top, w: q.w, h: q.h, rot: q.rot };
    });
    return {
      ok: true, ups: best.count, placements: pl2, method: best.method,
      rotated: best.placements.filter(function (q) { return q.rot; }).length,
      utilizationPct: Math.round(10000 * best.count * itemArea / sheetArea) / 100,
      printableW: W, printableH: H, itemBoxW: w, itemBoxH: h,
      theoretical: Math.floor(sheetArea / itemArea)
    };
  }

  /* ---------------- paper price ----------------
   * paper = { itemId, pricePerUnit, unit:'sheet'|'ream'|'kg',
   *           sheetsPerReam, sheetWeightKg, sizeCm:'70x100', gsm }
   * Returns { ok, pricePerSheet: Decimal } or { ok:false, warning }.
   */
  function sheetWeightKg(paper) {
    if (!isMissing(paper.sheetWeightKg)) return D(paper.sheetWeightKg);
    if (paper.gsm && paper.sizeCm) {
      var parts = String(paper.sizeCm).toLowerCase().split('x');
      var w = num(parts[0]) / 100, h = num(parts[1]) / 100; // cm -> m
      if (w > 0 && h > 0) return D(paper.gsm).times(w).times(h).div(1000);
    }
    return null;
  }
  function pricePerSheet(paper) {
    if (!paper || isMissing(paper.pricePerUnit))
      return { ok: false, warning: warn('MISSING_PAPER_PRICE', 'Paper has no effective price — enter a price before quoting', 'paper.pricePerUnit') };
    var unit = paper.unit || 'sheet';
    if (unit === 'sheet') return { ok: true, pricePerSheet: D(paper.pricePerUnit) };
    if (unit === 'ream') {
      if (!num(paper.sheetsPerReam)) return { ok: false, warning: warn('MISSING_PAPER_PRICE', 'Paper priced per ream but sheetsPerReam is missing', 'paper.sheetsPerReam') };
      return { ok: true, pricePerSheet: D(paper.pricePerUnit).div(num(paper.sheetsPerReam)) };
    }
    if (unit === 'kg') {
      var wkg = sheetWeightKg(paper);
      if (!wkg) return { ok: false, warning: warn('MISSING_PAPER_PRICE', 'Paper priced per kg but sheet weight cannot be derived (need sheetWeightKg or gsm + sizeCm)', 'paper.sheetWeightKg') };
      return { ok: true, pricePerSheet: D(paper.pricePerUnit).times(wkg) };
    }
    return { ok: false, warning: warn('MISSING_PAPER_PRICE', 'Unknown paper unit: ' + unit, 'paper.unit') };
  }

  /* ---------------- pricing core ----------------
   * priceFromCosts({ material, machine, plates, finishing, labor, outsourced,
   *   overheadPct, pricing:{method, markupPct|marginPct|factor|fixedUnit}, qty })
   * Golden check: 0.15+0.15+0.15, 10% overhead, 10% markup -> raw 0.5445 -> 0.54 at 2dp.
   * Returns raw (unrounded) Decimals as strings; caller rounds ONCE at the end.
   */
  function priceFromCosts(inp) {
    var warnings = [];
    var material = D(inp.material || 0), machine = D(inp.machine || 0),
        plates = D(inp.plates || 0), finishing = D(inp.finishing || 0),
        labor = D(inp.labor || 0), outsourced = D(inp.outsourced || 0);
    var direct = material.plus(machine).plus(plates).plus(finishing).plus(labor).plus(outsourced);
    var overhead = direct.times(D(inp.overheadPct || 0)).div(100);
    var cost = direct.plus(overhead);
    var pricing = inp.pricing || {};
    var method = pricing.method || 'markup';
    var price;
    if (method === 'markup') {
      price = cost.times(D(1).plus(D(pricing.markupPct || 0).div(100)));
    } else if (method === 'target_margin') {
      var mg = D(pricing.marginPct || 0).div(100);
      if (mg.gte(1)) return { ok: false, warnings: [warn('INVALID_SPEC', 'Target margin must be below 100%', 'pricing.marginPct')] };
      price = cost.div(D(1).minus(mg));
    } else if (method === 'fixed') {
      price = D(pricing.fixedUnit || 0).times(D(inp.qty || 1));
    } else { // multiplier
      price = cost.times(D(pricing.factor == null ? 1 : pricing.factor));
    }
    var profit = price.minus(cost);
    var marginPct = price.gt(0) ? profit.div(price).times(100) : D(0);
    var markupPct = cost.gt(0) ? profit.div(cost).times(100) : D(0);
    return {
      ok: true, warnings: warnings,
      breakdown: {
        material: decStr(material), machine: decStr(machine), plates: decStr(plates),
        finishing: decStr(finishing), labor: decStr(labor), outsourced: decStr(outsourced),
        direct: decStr(direct), overhead: decStr(overhead), cost: decStr(cost)
      },
      totals: {
        cost: decStr(cost), priceRaw: decStr(price),
        price: roundMoney(price), // whole pounds, display
        profit: decStr(profit), marginPct: decStr(marginPct), markupPct: decStr(markupPct),
        unitPrice: decStr(inp.qty ? price.div(D(inp.qty)) : D(0))
      }
    };
  }

  /* ---------------- finishing ----------------
   * ops: [{ opId, name, basis:'per-sheet'|'per-piece'|'per-book'|'per-meter'|'per-m2'|'per-batch'|'fixed',
   *         price, setupCost, minCharge, breaks:[{minQty, price}], itemId? }]
   * ctx: { sheets, pieces, books, meters, sqm, batches }
   * Quantity breaks: highest break whose minQty <= base qty wins (per-op price replaced).
   */
  function calculateFinishing(ops, ctx) {
    ops = ops || []; ctx = ctx || {};
    var warnings = [], items = [], total = new Decimal(0), materials = [];
    var baseFor = function (basis) {
      switch (basis) {
        case 'per-sheet': return num(ctx.sheets, 0);
        case 'per-piece': return num(ctx.pieces, 0);
        case 'per-book': return num(ctx.books, 0);
        case 'per-meter': return num(ctx.meters, 0);
        case 'per-m2': return num(ctx.sqm, 0);
        case 'per-batch': return num(ctx.batches, 1);
        case 'fixed': return 1;
        default: return num(ctx.pieces, 0);
      }
    };
    for (var i = 0; i < ops.length; i++) {
      var op = ops[i];
      if (isMissing(op.price) && isMissing(op.setupCost)) {
        warnings.push(warn('MISSING_FINISHING_PRICE', 'Finishing op "' + (op.name || op.opId) + '" has no price', 'finishing[' + i + '].price'));
        return { ok: false, warnings: warnings, total: decStr(total), items: items, materials: materials };
      }
      var baseQty = baseFor(op.basis || 'per-piece');
      var unitPrice = D(op.price || 0);
      if (op.breaks && op.breaks.length) {
        var sorted = op.breaks.slice().sort(function (a, b) { return num(a.minQty) - num(b.minQty); });
        sorted.forEach(function (br) { if (baseQty >= num(br.minQty) && !isMissing(br.price)) unitPrice = D(br.price); });
      }
      var amount = unitPrice.times(baseQty).plus(D(op.setupCost || 0));
      var minApplied = false;
      if (!isMissing(op.minCharge) && amount.lt(D(op.minCharge))) { amount = D(op.minCharge); minApplied = true; }
      total = total.plus(amount);
      items.push({
        opId: op.opId || null, name: op.name || '', basis: op.basis || 'per-piece',
        qty: baseQty, unitPrice: decStr(unitPrice), setupCost: decStr(op.setupCost || 0),
        amount: decStr(amount), minApplied: minApplied
      });
      if (op.itemId) materials.push({ itemId: op.itemId, qty: baseQty, unit: 'piece' });
    }
    return { ok: true, warnings: warnings, total: decStr(total), items: items, materials: materials };
  }

  /* ---------------- shared validation ---------------- */
  function baseCheck(spec) {
    var warnings = [];
    if (!spec || typeof spec !== 'object') return { ok: false, warnings: [warn('INVALID_SPEC', 'spec is required')] };
    if (!num(spec.qty) || num(spec.qty) <= 0) {
      if (spec.method !== 'outdoor')
        return { ok: false, warnings: [warn('INVALID_SPEC', 'qty must be a positive number', 'qty')] };
    }
    return { ok: true, warnings: warnings };
  }
  function machineCheck(spec) {
    if (!spec.machine) return warn('MISSING_MACHINE', 'No machine selected for this job', 'machine');
    return null;
  }
  function finishResult(res, spec, extra) {
    // res: {ok, warnings, breakdown, totals, layout, materials}
    var out = {
      ok: res.ok, warnings: res.warnings || [], method: spec.method,
      breakdown: res.breakdown || {}, totals: res.totals || {},
      layout: res.layout || null, materials: res.materials || []
    };
    if (extra) Object.keys(extra).forEach(function (k) { out[k] = extra[k]; });
    return out;
  }
  function wasteSheets(goodSheets, runWastePct) {
    return ceilDec(D(goodSheets).times(D(runWastePct || 0)).div(100)).toNumber();
  }
  function sheetsForQty(qty, ups) {
    return Math.ceil(num(qty) / ups);
  }

  /* ---------------- Phase 5: waste model, price breaks, best-fit sheet,
   * digital-vs-offset comparison ----------------
   * Waste: every press run consumes good sheets + make-ready sheets
   * (setup) + running waste (a % of GOOD sheets) + finishing waste
   * (a % of good sheets — pieces spoiled in finishing must be reprinted).
   * All four flow into pressSheets, so materials reserve the real count.
   * The engine NEVER invents waste defaults: a missing component is 0.
   * Editable per-machine defaults live in the machine record
   * (machine.waste, or the flat setupSheets / runWastePct /
   * finishingWastePct fields); defaultWasteFor(method) only suggests
   * values for the UI and the machine seed — it is not applied silently.
   */
  var DEFAULT_WASTE = {
    offset: { makeReadySheets: 25, runWastePct: 3, finishingWastePct: 2 },
    digital: { makeReadySheets: 5, runWastePct: 2, finishingWastePct: 1 },
    books: { makeReadySheets: 25, runWastePct: 3, finishingWastePct: 2 }
  };
  function defaultWasteFor(method) {
    var d = DEFAULT_WASTE[method] || { makeReadySheets: 0, runWastePct: 0, finishingWastePct: 0 };
    return { makeReadySheets: d.makeReadySheets, runWastePct: d.runWastePct, finishingWastePct: d.finishingWastePct };
  }
  function resolveWaste(machine, spec) {
    machine = machine || {}; spec = spec || {};
    var w = spec.waste || machine.waste || {};
    function pick() {
      for (var i = 0; i < arguments.length; i++) {
        var v = arguments[i];
        if (v !== null && v !== undefined && v !== '') return num(v, 0);
      }
      return 0;
    }
    return {
      makeReadySheets: pick(w.makeReadySheets, spec.setupSheets, machine.setupSheets, spec.makeReadySheets, machine.makeReadySheets),
      runWastePct: pick(w.runWastePct, spec.runWastePct, machine.runWastePct),
      finishingWastePct: pick(w.finishingWastePct, spec.finishingWastePct, machine.finishingWastePct)
    };
  }
  /* Good sheets + waste -> the real press-sheet count. */
  function pressSheetsFor(goodSheets, waste) {
    var runWaste = wasteSheets(goodSheets, waste.runWastePct);
    var finishingWaste = wasteSheets(goodSheets, waste.finishingWastePct);
    return {
      makeReadySheets: waste.makeReadySheets, runWasteSheets: runWaste,
      finishingWasteSheets: finishingWaste,
      pressSheets: goodSheets + waste.makeReadySheets + runWaste + finishingWaste
    };
  }
  function wasteSummary(waste, ps) {
    return {
      makeReadySheets: waste.makeReadySheets, runWastePct: waste.runWastePct,
      finishingWastePct: waste.finishingWastePct,
      runWasteSheets: ps.runWasteSheets, finishingWasteSheets: ps.finishingWasteSheets
    };
  }

  /* ---------------- quantity price breaks ----------------
   * spec.priceBreaks: [{ minQty, markupPct | marginPct | factor | unitPrice }]
   * Highest minQty <= qty wins. A break replaces the pricing method for
   * that quantity only (unitPrice -> fixed per-unit price). The applied
   * break is recorded on the result/snapshot so a re-run reproduces it.
   */
  function resolvePriceBreak(breaks, qty) {
    if (!breaks || !breaks.length) return null;
    var q = num(qty, 0), best = null;
    breaks.forEach(function (b) {
      if (!b || isMissing(b.minQty)) return;
      if (q >= num(b.minQty) && (!best || num(b.minQty) > num(best.minQty))) best = b;
    });
    return best;
  }
  function applyPriceBreaks(pricing, breaks, qty) {
    var br = resolvePriceBreak(breaks, qty);
    if (!br) return { pricing: pricing, applied: null };
    var p = null;
    if (!isMissing(br.unitPrice)) p = { method: 'fixed', fixedUnit: br.unitPrice };
    else if (!isMissing(br.marginPct)) p = { method: 'target_margin', marginPct: br.marginPct };
    else if (!isMissing(br.markupPct)) p = { method: 'markup', markupPct: br.markupPct };
    else if (!isMissing(br.factor)) p = { method: 'multiplier', factor: br.factor };
    if (!p) return { pricing: pricing, applied: null };
    var applied = { minQty: num(br.minQty) };
    if (p.method === 'fixed') applied.unitPrice = decStr(br.unitPrice);
    if (p.method === 'target_margin') applied.marginPct = decStr(br.marginPct);
    if (p.method === 'markup') applied.markupPct = decStr(br.markupPct);
    if (p.method === 'multiplier') applied.factor = decStr(br.factor);
    return { pricing: p, applied: applied };
  }
  /* Price the same job at several quantities and compare per-unit prices.
   * Default quantities: the job qty, twice it, five times it. Never mutates
   * the spec. Rows that cannot be priced are reported with ok:false.
   */
  function compareQuantities(spec, quantities) {
    var qty = num(spec.qty, 0);
    var qs = (quantities && quantities.length ? quantities.slice() : [qty, qty * 2, qty * 5])
      .map(function (q) { return Math.floor(num(q, 0)); })
      .filter(function (q, i, a) { return q > 0 && a.indexOf(q) === i; })
      .sort(function (a, b) { return a - b; });
    var rows = qs.map(function (q) {
      var r = calculateQuote(Object.assign({}, spec, { qty: q }));
      if (!r.ok) return { qty: q, ok: false, price: null, unitPrice: null, priceBreak: null, warning: (r.warnings && r.warnings[0]) || null };
      return { qty: q, ok: true, price: r.totals.price, unitPrice: r.totals.unitPrice, priceBreak: r.priceBreak || null };
    });
    var best = null;
    rows.forEach(function (row) {
      if (!row.ok) return;
      if (!best || D(row.unitPrice).lt(D(best.unitPrice))) best = row;
    });
    return { ok: true, rows: rows, bestUnitQty: best ? best.qty : null, bestUnitPrice: best ? best.unitPrice : null };
  }

  /* ---------------- best-fit parent sheet ----------------
   * chooseBestSheet(spec, candidates): prices the same job on each
   * candidate parent sheet ({ name, sheetW, sheetH, paper? }) and picks
   * the cheapest by TOTAL MATERIAL COST including waste. Returns the
   * ranked list plus the saving of the best sheet vs the next-best one.
   * The caller (calculateQuote) applies the pick; an explicit sheetW /
   * sheetH on the spec is the owner's override and always wins.
   */
  function chooseBestSheet(spec, candidates) {
    if (!spec || (spec.method !== 'offset' && spec.method !== 'digital'))
      return { ok: false, warnings: [warn('UNSUPPORTED_METHOD', 'Best-fit sheet choice needs offset or digital', 'method')] };
    if (!candidates || !candidates.length)
      return { ok: false, warnings: [warn('INVALID_SPEC', 'No candidate sheets given', 'sheetCandidates')] };
    var ranked = [];
    candidates.forEach(function (c) {
      if (!c || !(num(c.sheetW) > 0) || !(num(c.sheetH) > 0)) return;
      var s = clone(spec);
      delete s.sheetCandidates; delete s.suggestComparison; delete s.selectedSheet;
      s.sheetW = num(c.sheetW); s.sheetH = num(c.sheetH);
      if (c.paper) s.paper = c.paper;
      var r = calculateQuote(s);
      if (!r.ok) return;
      ranked.push({
        name: c.name || (c.sheetW + 'x' + c.sheetH),
        sheetW: num(c.sheetW), sheetH: num(c.sheetH),
        paperId: (c.paper && c.paper.itemId) || (spec.paper && spec.paper.itemId) || null,
        paper: c.paper || null,
        materialCost: r.breakdown.material, price: r.totals.price, unitPrice: r.totals.unitPrice,
        pressSheets: r.sheets ? r.sheets.pressSheets : null, ups: r.layout ? r.layout.ups : null
      });
    });
    if (!ranked.length)
      return { ok: false, warnings: [warn('SHEET_CHOICE_FAILED', 'No candidate sheet fits this job', 'sheetCandidates')] };
    ranked.sort(function (a, b) {
      var d = D(a.materialCost).minus(D(b.materialCost));
      if (!d.isZero()) return d.isNegative() ? -1 : 1;
      if (a.price !== b.price) return a.price - b.price;
      return (b.ups || 0) - (a.ups || 0);
    });
    var best = ranked[0];
    var saving = ranked.length > 1 ? D(ranked[1].materialCost).minus(D(best.materialCost)) : D(0);
    var savingPct = ranked.length > 1 && D(ranked[1].materialCost).gt(0)
      ? saving.div(D(ranked[1].materialCost)).times(100) : D(0);
    return { ok: true, best: best, ranked: ranked, savingVsNextBest: decStr(saving), savingPct: decStr(savingPct) };
  }

  /* ---------------- digital-vs-offset crossover ----------------
   * Compares the two methods on the PRE-TAX price (priceRaw) so tax and
   * discounts cannot move the crossover. Returns the smallest quantity
   * where offset becomes cheaper (1 when it already is, null when it
   * never is within 1,000,000 pieces). This is a SUGGESTION only:
   * nothing here ever changes the job's method.
   */
  function priceRawAt(spec, qty) {
    var r = calculateQuote(Object.assign({}, spec, { qty: qty }));
    if (!r.ok) return null;
    return D(r.totals.priceRaw);
  }
  function crossoverQuantity(offsetSpec, digitalSpec) {
    var off1 = priceRawAt(offsetSpec, 1), dig1 = priceRawAt(digitalSpec, 1);
    if (off1 === null || dig1 === null)
      return { ok: false, crossoverQty: null, warnings: [warn('INVALID_SPEC', 'Cannot compare: one side cannot be priced', 'suggestComparison')] };
    if (off1.lte(dig1)) return { ok: true, crossoverQty: 1, alreadyCheaper: true };
    var lo = 1, hi = 2, offHi, digHi;
    while (hi <= 1000000) {
      offHi = priceRawAt(offsetSpec, hi); digHi = priceRawAt(digitalSpec, hi);
      if (offHi === null || digHi === null)
        return { ok: false, crossoverQty: null, warnings: [warn('INVALID_SPEC', 'Cannot compare at quantity ' + hi, 'suggestComparison')] };
      if (offHi.lte(digHi)) break;
      lo = hi; hi *= 2;
    }
    if (hi > 1000000) return { ok: true, crossoverQty: null, alreadyCheaper: false };
    while (hi - lo > 1) {
      var mid = Math.floor((lo + hi) / 2);
      var offM = priceRawAt(offsetSpec, mid), digM = priceRawAt(digitalSpec, mid);
      if (offM === null || digM === null)
        return { ok: false, crossoverQty: null, warnings: [warn('INVALID_SPEC', 'Cannot compare at quantity ' + mid, 'suggestComparison')] };
      if (offM.lte(digM)) hi = mid; else lo = mid;
    }
    return { ok: true, crossoverQty: hi, alreadyCheaper: false };
  }
  /* One base job + two machines -> both prices at the current quantity,
   * the crossover quantity, and which side is cheaper right now.
   * base: { qty, itemW, itemH, bleed, gap, sides, colorsFront, paper,
   *   finishing, laborCost, overheadPct, pricing, tax, priceBreaks,
   *   offsetMachine, digitalMachine,
   *   offsetSheetW/H, digitalSheetW/H (optional; machine sheet otherwise),
   *   offsetPaper, digitalPaper (optional; each side's own paper — a
   *   best-sheet switch must never price the other side's full machine
   *   sheet at the small sheet's price) }
   */
  function compareDigitalOffset(base) {
    if (!base || !base.offsetMachine || !base.digitalMachine)
      return { ok: false, warnings: [warn('INVALID_SPEC', 'compareDigitalOffset needs offsetMachine and digitalMachine', 'offsetMachine')] };
    var qty = num(base.qty, 0);
    if (qty <= 0) return { ok: false, warnings: [warn('INVALID_SPEC', 'qty must be positive', 'qty')] };
    var shared = {
      itemW: base.itemW, itemH: base.itemH, bleed: base.bleed, gap: base.gap,
      sides: base.sides, colorsFront: base.colorsFront != null ? base.colorsFront : 4,
      colorsBack: base.colorsBack,
      paper: base.paper, finishing: base.finishing, laborCost: base.laborCost,
      outsourcedCost: base.outsourcedCost, overheadPct: base.overheadPct,
      pricing: base.pricing, tax: base.tax, discount: base.discount,
      priceBreaks: base.priceBreaks, allowRotate: base.allowRotate
    };
    var offsetSpec = Object.assign({}, shared, {
      method: 'offset', qty: qty, machine: base.offsetMachine,
      paper: base.offsetPaper || base.paper,
      sheetW: base.offsetSheetW, sheetH: base.offsetSheetH
    });
    var digitalSpec = Object.assign({}, shared, {
      method: 'digital', qty: qty, machine: base.digitalMachine,
      paper: base.digitalPaper || base.paper,
      sheetW: base.digitalSheetW, sheetH: base.digitalSheetH
    });
    var off = calculateQuote(offsetSpec), dig = calculateQuote(digitalSpec);
    if (!off.ok) return { ok: false, warnings: off.warnings };
    if (!dig.ok) return { ok: false, warnings: dig.warnings };
    var cross = crossoverQuantity(offsetSpec, digitalSpec);
    if (!cross.ok) return { ok: false, warnings: cross.warnings };
    var cheaper = off.totals.price < dig.totals.price ? 'offset'
      : (dig.totals.price < off.totals.price ? 'digital' : 'tie');
    return {
      ok: true, qty: qty,
      atQty: {
        offsetPrice: off.totals.price, digitalPrice: dig.totals.price,
        offsetUnitPrice: off.totals.unitPrice, digitalUnitPrice: dig.totals.unitPrice,
        cheaper: cheaper
      },
      crossoverQty: cross.crossoverQty, offsetCheaperFromStart: !!cross.alreadyCheaper,
      suggestion: cheaper === 'tie' ? null : cheaper
    };
  }


  /* ---------------- OFFSET ----------------
   * spec: { qty, itemW, itemH (mm), bleed=3, gap=2, sides=1|2,
   *   colorsFront, colorsBack, grain, allowRotate,
   *   sheetW, sheetH (parent/press sheet mm) — or machine.sheetW/sheetH,
   *   paper, machine:{ sheetW, sheetH, margins:{gripper,tail,side},
   *     costPerImpression, plateCost, setupSheets, setupCost, runWastePct,
   *     finishingWastePct, waste:{ makeReadySheets, runWastePct, finishingWastePct } },
   *   finishing:[...], laborCost, overheadPct, pricing:{...} }
   */
  function calculateOffset(spec) {
    var chk = baseCheck(spec); if (!chk.ok) return finishResult(chk, spec);
    var mw = machineCheck(spec); if (mw) return finishResult({ ok: false, warnings: [mw] }, spec);
    var pp = pricePerSheet(spec.paper);
    if (!pp.ok) return finishResult({ ok: false, warnings: [pp.warning] }, spec);
    var m = spec.machine;
    if (isMissing(m.costPerImpression))
      return finishResult({ ok: false, warnings: [warn('MISSING_MACHINE', 'Machine has no cost per impression', 'machine.costPerImpression')] }, spec);
    var sheetW = num(spec.sheetW) || num(m.sheetW), sheetH = num(spec.sheetH) || num(m.sheetH);
    var margins = m.margins || {};
    var layout = layoutOnSheet({
      sheetW: sheetW, sheetH: sheetH,
      itemW: num(spec.itemW), itemH: num(spec.itemH),
      bleed: num(spec.bleed, 3), gap: num(spec.gap, 2),
      margins: {
        left: num(margins.side, 0), right: num(margins.side, 0),
        top: num(margins.gripper, 0), bottom: num(margins.tail, 0)
      },
      allowRotate: spec.allowRotate
    });
    if (!layout.ok || layout.ups < 1)
      return finishResult({ ok: false, warnings: [warn('LAYOUT_ZERO_UP', layout.error || 'Artwork does not fit on the sheet', 'itemW/itemH')] }, spec);
    var sides = num(spec.sides, 1) === 2 ? 2 : 1;
    var colorsFront = num(spec.colorsFront, 0), colorsBack = sides === 2 ? num(spec.colorsBack, 0) : 0;
    var plates = colorsFront + colorsBack;
    if (plates > 0 && isMissing(m.plateCost) && isMissing(spec.plateCost) && !spec.platesIncludedInPrint)
      return finishResult({ ok: false, warnings: [warn('MISSING_PLATE_PRICE', 'Plates needed but no plate price given', 'machine.plateCost')] }, spec);
    var goodSheets = sheetsForQty(spec.qty, layout.ups);
    var waste = resolveWaste(m, spec);
    var ps = pressSheetsFor(goodSheets, waste);
    var setupSheets = ps.makeReadySheets;
    var runWaste = ps.runWasteSheets;
    var pressSheets = ps.pressSheets;
    var impressions = pressSheets * sides;
    var material = pp.pricePerSheet.times(pressSheets);
    var machineCost = D(m.costPerImpression).times(impressions);
    var platesCost = D(m.plateCost || spec.plateCost || 0).times(plates);
    var setupCost = D(m.setupCost || 0);
    var fin = calculateFinishing(spec.finishing, { sheets: pressSheets, pieces: num(spec.qty), books: 0, meters: 0, sqm: 0, batches: 1 });
    if (!fin.ok) return finishResult({ ok: false, warnings: fin.warnings }, spec);
    var priced = priceFromCosts({
      material: material, machine: machineCost.plus(setupCost), plates: platesCost,
      finishing: D(fin.total), labor: D(spec.laborCost || 0), outsourced: D(spec.outsourcedCost || 0),
      overheadPct: spec.overheadPct, pricing: spec.pricing, qty: spec.qty
    });
    if (!priced.ok) return finishResult(priced, spec);
    var materials = [{ itemId: spec.paper.itemId, qty: pressSheets, unit: spec.paper.unit === 'ream' ? 'ream' : 'sheet' }];
    if (spec.paper.unit === 'ream' && num(spec.paper.sheetsPerReam))
      materials[0].qty = D(pressSheets).div(num(spec.paper.sheetsPerReam)).toNumber();
    if (spec.paper.unit === 'kg') {
      var wkg = sheetWeightKg(spec.paper);
      materials[0] = { itemId: spec.paper.itemId, qty: D(pressSheets).times(wkg).toNumber(), unit: 'kg' };
    }
    if (spec.plateItemId && plates > 0) materials.push({ itemId: spec.plateItemId, qty: plates, unit: 'piece' });
    materials = materials.concat(fin.materials);
    return finishResult({
      ok: true, warnings: fin.warnings, breakdown: priced.breakdown, totals: priced.totals,
      layout: layout,
      materials: materials
    }, spec, {
      sheets: { goodSheets: goodSheets, setupSheets: setupSheets, makeReadySheets: setupSheets, runWasteSheets: runWaste, finishingWasteSheets: ps.finishingWasteSheets, pressSheets: pressSheets },
      waste: wasteSummary(waste, ps),
      impressions: impressions, plates: plates, sides: sides,
      grain: spec.grain || null
    });
  }

  /* ---------------- DIGITAL ----------------
   * spec: { qty, itemW, itemH (mm), bleed=3, gap=2, sides=1|2,
   *   sheetW, sheetH (machine sheet mm, default 320x450),
   *   paper, machine:{ clickCostPerSheet, setupCost, setupSheets, runWastePct, coverageFactor },
   *   coverageFactor (1 = normal; >1 heavy coverage), finishing, laborCost, overheadPct, pricing }
   * Click cost is per printed side per sheet; coverage factor scales it.
   */
  function calculateDigital(spec) {
    var chk = baseCheck(spec); if (!chk.ok) return finishResult(chk, spec);
    var mw = machineCheck(spec); if (mw) return finishResult({ ok: false, warnings: [mw] }, spec);
    var pp = pricePerSheet(spec.paper);
    if (!pp.ok) return finishResult({ ok: false, warnings: [pp.warning] }, spec);
    var m = spec.machine;
    if (isMissing(m.clickCostPerSheet))
      return finishResult({ ok: false, warnings: [warn('MISSING_MACHINE', 'Machine has no click cost per sheet', 'machine.clickCostPerSheet')] }, spec);
    var margins = m.margins || { left: 5, right: 5, top: 5, bottom: 5 };
    var layout = layoutOnSheet({
      sheetW: num(spec.sheetW) || num(m.sheetW, 320), sheetH: num(spec.sheetH) || num(m.sheetH, 450),
      itemW: num(spec.itemW), itemH: num(spec.itemH),
      bleed: num(spec.bleed, 3), gap: num(spec.gap, 2),
      margins: { left: num(margins.left, 5), right: num(margins.right, 5), top: num(margins.top, 5), bottom: num(margins.bottom, 5) },
      allowRotate: spec.allowRotate
    });
    if (!layout.ok || layout.ups < 1)
      return finishResult({ ok: false, warnings: [warn('LAYOUT_ZERO_UP', layout.error || 'Artwork does not fit on the sheet', 'itemW/itemH')] }, spec);
    var sides = num(spec.sides, 1) === 2 ? 2 : 1;
    var goodSheets = sheetsForQty(spec.qty, layout.ups);
    var waste = resolveWaste(m, spec);
    var ps = pressSheetsFor(goodSheets, waste);
    var setupSheets = ps.makeReadySheets;
    var runWaste = ps.runWasteSheets;
    var pressSheets = ps.pressSheets;
    var clicks = pressSheets * sides;
    var coverage = D(spec.coverageFactor || m.coverageFactor || 1);
    var material = pp.pricePerSheet.times(pressSheets);
    var machineCost = D(m.clickCostPerSheet).times(clicks).times(coverage).plus(D(m.setupCost || 0));
    var fin = calculateFinishing(spec.finishing, { sheets: pressSheets, pieces: num(spec.qty), books: 0, meters: 0, sqm: 0, batches: 1 });
    if (!fin.ok) return finishResult({ ok: false, warnings: fin.warnings }, spec);
    var priced = priceFromCosts({
      material: material, machine: machineCost, plates: 0,
      finishing: D(fin.total), labor: D(spec.laborCost || 0), outsourced: D(spec.outsourcedCost || 0),
      overheadPct: spec.overheadPct, pricing: spec.pricing, qty: spec.qty
    });
    if (!priced.ok) return finishResult(priced, spec);
    var materials = [{ itemId: spec.paper.itemId, qty: pressSheets, unit: spec.paper.unit === 'ream' ? 'ream' : 'sheet' }];
    if (spec.paper.unit === 'ream' && num(spec.paper.sheetsPerReam))
      materials[0].qty = D(pressSheets).div(num(spec.paper.sheetsPerReam)).toNumber();
    if (spec.paper.unit === 'kg') {
      var wkg = sheetWeightKg(spec.paper);
      materials[0] = { itemId: spec.paper.itemId, qty: D(pressSheets).times(wkg).toNumber(), unit: 'kg' };
    }
    materials = materials.concat(fin.materials);
    return finishResult({
      ok: true, warnings: fin.warnings, breakdown: priced.breakdown, totals: priced.totals,
      layout: layout, materials: materials
    }, spec, {
      sheets: { goodSheets: goodSheets, setupSheets: setupSheets, makeReadySheets: setupSheets, runWasteSheets: runWaste, finishingWasteSheets: ps.finishingWasteSheets, pressSheets: pressSheets },
      waste: wasteSummary(waste, ps),
      clicks: clicks, sides: sides, coverageFactor: decStr(coverage)
    });
  }

  /* ---------------- OUTDOOR ----------------
   * spec: { qty, widthM, heightM (finished size, metres),
   *   rollWidthM, media:{ itemId, pricePerSqm | pricePerRoll + rollLengthM },
   *   printCostPerSqm, inkCostPerSqm, lamination:{ apply, perSqm },
   *   install:{ apply, perSqm | fixed }, finishing, laborCost, overheadPct, pricing }
   * Media consumed = full roll width x length actually used (utilization reported).
   */
  function calculateOutdoor(spec) {
    var warnings = [];
    if (!spec || typeof spec !== 'object') return finishResult({ ok: false, warnings: [warn('INVALID_SPEC', 'spec is required')] }, spec);
    if (!num(spec.qty) || num(spec.qty) <= 0) return finishResult({ ok: false, warnings: [warn('INVALID_SPEC', 'qty must be positive', 'qty')] }, spec);
    if (!(num(spec.widthM) > 0) || !(num(spec.heightM) > 0))
      return finishResult({ ok: false, warnings: [warn('INVALID_SPEC', 'widthM and heightM must be positive', 'widthM/heightM')] }, spec);
    if (!spec.media || isMissing(spec.media.pricePerSqm) && isMissing(spec.media.pricePerRoll))
      return finishResult({ ok: false, warnings: [warn('MISSING_PAPER_PRICE', 'Outdoor media has no price (pricePerSqm or pricePerRoll)', 'media.pricePerSqm')] }, spec);
    if (isMissing(spec.printCostPerSqm))
      return finishResult({ ok: false, warnings: [warn('MISSING_MACHINE', 'No print cost per m² given', 'printCostPerSqm')] }, spec);
    var w = num(spec.widthM), h = num(spec.heightM), qty = num(spec.qty);
    var rollW = num(spec.rollWidthM, w);
    var across = Math.max(1, Math.floor(rollW / w));
    var rows = Math.ceil(qty / across);
    var lengthUsedM = rows * h;
    var mediaSqm = D(lengthUsedM).times(rollW);
    var finishedSqm = D(w).times(h).times(qty);
    var utilizationPct = mediaSqm.gt(0) ? finishedSqm.div(mediaSqm).times(100) : D(0);
    var pricePerSqm;
    if (!isMissing(spec.media.pricePerSqm)) pricePerSqm = D(spec.media.pricePerSqm);
    else {
      if (!num(spec.media.rollLengthM)) return finishResult({ ok: false, warnings: [warn('MISSING_PAPER_PRICE', 'Media priced per roll but rollLengthM is missing', 'media.rollLengthM')] }, spec);
      pricePerSqm = D(spec.media.pricePerRoll).div(D(spec.media.rollLengthM).times(rollW));
    }
    var material = pricePerSqm.times(mediaSqm);
    var machineCost = D(spec.printCostPerSqm).times(finishedSqm).plus(D(spec.inkCostPerSqm || 0).times(finishedSqm));
    var lamCost = D(0);
    if (spec.lamination && spec.lamination.apply) lamCost = D(spec.lamination.perSqm || 0).times(finishedSqm);
    var installCost = D(0);
    if (spec.install && spec.install.apply) {
      installCost = !isMissing(spec.install.fixed) ? D(spec.install.fixed) : D(spec.install.perSqm || 0).times(finishedSqm);
    }
    var fin = calculateFinishing(spec.finishing, { sheets: 0, pieces: qty, books: 0, meters: lengthUsedM, sqm: num(finishedSqm.toString()), batches: 1 });
    if (!fin.ok) return finishResult({ ok: false, warnings: fin.warnings }, spec);
    var priced = priceFromCosts({
      material: material, machine: machineCost, plates: 0,
      finishing: D(fin.total).plus(lamCost).plus(installCost),
      labor: D(spec.laborCost || 0), outsourced: D(spec.outsourcedCost || 0),
      overheadPct: spec.overheadPct, pricing: spec.pricing, qty: qty
    });
    if (!priced.ok) return finishResult(priced, spec);
    var materials = [{ itemId: spec.media.itemId, qty: mediaSqm.toNumber(), unit: 'sqm' }].concat(fin.materials);
    return finishResult({
      ok: true, warnings: warnings, breakdown: priced.breakdown, totals: priced.totals,
      layout: { ups: across, method: 'roll-across', utilizationPct: Math.round(num(utilizationPct.toString()) * 100) / 100, rollWidthM: rollW, piecesAcross: across, rows: rows, lengthUsedM: lengthUsedM },
      materials: materials
    }, spec, {
      finishedSqm: decStr(finishedSqm), mediaSqm: decStr(mediaSqm),
      lamination: decStr(lamCost), install: decStr(installCost)
    });
  }

  /* ---------------- BOOKS ----------------
   * spec: { qty (books), pages (interior pages), pageW, pageH (mm),
   *   signature: 4|8|16|32, interiorPaper, coverPaper,
   *   coverW, coverH (mm, default pageW/pageH + spine allowance via coverExtraMm),
   *   machine (offset: costPerImpression, plateCost, setupSheets, runWastePct, sheetW/H, margins),
   *   binding: finishing op or { perBook } — passed via finishing[] with basis 'per-book',
   *   finishing, laborCost, overheadPct, pricing }
   */
  function calculateBooks(spec) {
    var chk = baseCheck(spec); if (!chk.ok) return finishResult(chk, spec);
    var mw = machineCheck(spec); if (mw) return finishResult({ ok: false, warnings: [mw] }, spec);
    var pages = num(spec.pages, 0);
    if (pages <= 0) return finishResult({ ok: false, warnings: [warn('INVALID_SPEC', 'pages must be positive', 'pages')] }, spec);
    var sig = [4, 8, 16, 32].indexOf(num(spec.signature, 16)) >= 0 ? num(spec.signature, 16) : 16;
    var ip = pricePerSheet(spec.interiorPaper);
    if (!ip.ok) return finishResult({ ok: false, warnings: [ip.warning] }, spec);
    var cp = pricePerSheet(spec.coverPaper);
    if (!cp.ok) return finishResult({ ok: false, warnings: [cp.warning] }, spec);
    var m = spec.machine;
    if (isMissing(m.costPerImpression))
      return finishResult({ ok: false, warnings: [warn('MISSING_MACHINE', 'Machine has no cost per impression', 'machine.costPerImpression')] }, spec);
    var qty = num(spec.qty);
    // Interior: each signature sheet holds `sig` pages (printed both sides).
    var sigSheetsPerBook = Math.ceil(pages / sig);
    var blankPages = sigSheetsPerBook * sig - pages;
    var interiorGood = qty * sigSheetsPerBook;
    var waste = resolveWaste(m, spec);
    var ips = pressSheetsFor(interiorGood, waste);
    var setupSheets = ips.makeReadySheets;
    var runWaste = ips.runWasteSheets;
    var interiorPress = ips.pressSheets;
    var interiorImpressions = interiorPress * 2; // both sides of each signature sheet
    // Plates: one set per signature sheet per side-set (front/back), per color set.
    var colors = num(spec.colorsFront, 4);
    var plates = sigSheetsPerBook * colors * 2;
    if (plates > 0 && isMissing(m.plateCost) && isMissing(spec.plateCost) && !spec.platesIncludedInPrint)
      return finishResult({ ok: false, warnings: [warn('MISSING_PLATE_PRICE', 'Plates needed but no plate price given', 'machine.plateCost')] }, spec);
    // Cover: one cover sheet per book, laid out on the cover sheet size.
    var coverLayout = layoutOnSheet({
      sheetW: num(spec.coverSheetW) || num(m.sheetW), sheetH: num(spec.coverSheetH) || num(m.sheetH),
      itemW: num(spec.coverW) || num(spec.pageW), itemH: num(spec.coverH) || num(spec.pageH),
      bleed: num(spec.bleed, 3), gap: num(spec.gap, 2),
      margins: { left: 8, right: 8, top: 12, bottom: 8 }, allowRotate: spec.allowRotate
    });
    if (!coverLayout.ok || coverLayout.ups < 1)
      return finishResult({ ok: false, warnings: [warn('LAYOUT_ZERO_UP', 'Cover does not fit on the sheet', 'coverW/coverH')] }, spec);
    var coverGood = sheetsForQty(qty, coverLayout.ups);
    var cps = pressSheetsFor(coverGood, waste);
    var coverWaste = cps.runWasteSheets;
    var coverPress = cps.pressSheets;
    var coverImpressions = coverPress * num(spec.coverSides, 1);
    var material = ip.pricePerSheet.times(interiorPress).plus(cp.pricePerSheet.times(coverPress));
    var machineCost = D(m.costPerImpression).times(interiorImpressions + coverImpressions).plus(D(m.setupCost || 0));
    var platesCost = D(m.plateCost || spec.plateCost || 0).times(plates);
    var fin = calculateFinishing(spec.finishing, { sheets: interiorPress + coverPress, pieces: qty, books: qty, meters: 0, sqm: 0, batches: 1 });
    if (!fin.ok) return finishResult({ ok: false, warnings: fin.warnings }, spec);
    var priced = priceFromCosts({
      material: material, machine: machineCost, plates: platesCost,
      finishing: D(fin.total), labor: D(spec.laborCost || 0), outsourced: D(spec.outsourcedCost || 0),
      overheadPct: spec.overheadPct, pricing: spec.pricing, qty: qty
    });
    if (!priced.ok) return finishResult(priced, spec);
    var materials = [
      { itemId: spec.interiorPaper.itemId, qty: interiorPress, unit: 'sheet' },
      { itemId: spec.coverPaper.itemId, qty: coverPress, unit: 'sheet' }
    ].concat(fin.materials);
    return finishResult({
      ok: true, warnings: fin.warnings, breakdown: priced.breakdown, totals: priced.totals,
      layout: { interior: { ups: sig, sigSheetsPerBook: sigSheetsPerBook, blankPages: blankPages }, cover: coverLayout },
      materials: materials
    }, spec, {
      sheets: { interiorGood: interiorGood, interiorPress: interiorPress, coverGood: coverGood, coverPress: coverPress,
        setupSheets: setupSheets, runWasteSheets: runWaste + coverWaste,
        finishingWasteSheets: ips.finishingWasteSheets + cps.finishingWasteSheets,
        pressSheets: interiorPress + coverPress },
      waste: { makeReadySheets: waste.makeReadySheets, runWastePct: waste.runWastePct,
        finishingWastePct: waste.finishingWastePct,
        runWasteSheets: runWaste + coverWaste,
        finishingWasteSheets: ips.finishingWasteSheets + cps.finishingWasteSheets },
      impressions: interiorImpressions + coverImpressions, plates: plates, signature: sig
    });
  }

  /* ---------------- SILKSCREEN ----------------
   * spec: { qty, colors, darkFabric (adds underbase screen + cost),
   *   setupPerScreen, setupFlat, pullPrice (per piece per color),
   *   tiers:[{minQty, pullPrice}], underbasePerPiece,
   *   ink:{itemId, gramsPerPiecePerColor}, finishing, laborCost, overheadPct, pricing }
   */
  function calculateSilkscreen(spec) {
    var chk = baseCheck(spec); if (!chk.ok) return finishResult(chk, spec);
    var qty = num(spec.qty), colors = num(spec.colors, 0);
    if (colors <= 0) return finishResult({ ok: false, warnings: [warn('INVALID_SPEC', 'colors must be positive', 'colors')] }, spec);
    if (isMissing(spec.pullPrice) && !(spec.tiers && spec.tiers.length))
      return finishResult({ ok: false, warnings: [warn('MISSING_MACHINE', 'No pull price given', 'pullPrice')] }, spec);
    var screens = colors + (spec.darkFabric ? 1 : 0);
    var pullPrice = D(spec.pullPrice || 0);
    if (spec.tiers && spec.tiers.length) {
      var sorted = spec.tiers.slice().sort(function (a, b) { return num(a.minQty) - num(b.minQty); });
      sorted.forEach(function (t) { if (qty >= num(t.minQty) && !isMissing(t.pullPrice)) pullPrice = D(t.pullPrice); });
    }
    var setup = D(spec.setupFlat || 0).plus(D(spec.setupPerScreen || 0).times(screens));
    var underbase = spec.darkFabric ? D(spec.underbasePerPiece || 0).times(qty) : D(0);
    var printCost = pullPrice.times(qty).times(colors).plus(underbase);
    var fin = calculateFinishing(spec.finishing, { sheets: 0, pieces: qty, books: 0, meters: 0, sqm: 0, batches: 1 });
    if (!fin.ok) return finishResult({ ok: false, warnings: fin.warnings }, spec);
    var priced = priceFromCosts({
      material: D(0), machine: printCost.plus(setup), plates: 0,
      finishing: D(fin.total), labor: D(spec.laborCost || 0), outsourced: D(spec.outsourcedCost || 0),
      overheadPct: spec.overheadPct, pricing: spec.pricing, qty: qty
    });
    if (!priced.ok) return finishResult(priced, spec);
    var materials = [];
    if (spec.ink && spec.ink.itemId)
      materials.push({ itemId: spec.ink.itemId, qty: D(spec.ink.gramsPerPiecePerColor || 0).times(qty).times(colors).toNumber(), unit: 'gram' });
    materials = materials.concat(fin.materials);
    return finishResult({
      ok: true, warnings: fin.warnings, breakdown: priced.breakdown, totals: priced.totals,
      layout: { ups: 1, method: 'per-piece' }, materials: materials
    }, spec, { screens: screens, pullPrice: decStr(pullPrice), underbase: decStr(underbase), setup: decStr(setup) });
  }

  /* ---------------- LASER ----------------
   * spec: { qty, itemW, itemH (mm), cutLengthMm (per piece; default perimeter),
   *   material:{ itemId, pricePerUnit, unit:'sheet'|'piece', sheetW, sheetH },
   *   machine:{ ratePerMin, speedMmPerMin, setupCost },
   *   thicknessMm, finishing, laborCost, overheadPct, pricing }
   */
  function calculateLaser(spec) {
    var chk = baseCheck(spec); if (!chk.ok) return finishResult(chk, spec);
    var mw = machineCheck(spec); if (mw) return finishResult({ ok: false, warnings: [mw] }, spec);
    var mat = spec.material || {};
    if (isMissing(mat.pricePerUnit))
      return finishResult({ ok: false, warnings: [warn('MISSING_PAPER_PRICE', 'Laser material has no price', 'material.pricePerUnit')] }, spec);
    var m = spec.machine;
    if (isMissing(m.ratePerMin) || isMissing(m.speedMmPerMin))
      return finishResult({ ok: false, warnings: [warn('MISSING_MACHINE', 'Laser machine needs ratePerMin and speedMmPerMin', 'machine.ratePerMin')] }, spec);
    var qty = num(spec.qty);
    var cutLength = num(spec.cutLengthMm) || 2 * (num(spec.itemW) + num(spec.itemH));
    var layout = null, materialSheets = qty, materialCost;
    if (num(mat.sheetW) && num(mat.sheetH) && num(spec.itemW) && num(spec.itemH)) {
      layout = layoutOnSheet({
        sheetW: num(mat.sheetW), sheetH: num(mat.sheetH),
        itemW: num(spec.itemW), itemH: num(spec.itemH),
        bleed: 0, gap: num(spec.gap, 3), margins: { left: 5, right: 5, top: 5, bottom: 5 },
        allowRotate: spec.allowRotate
      });
      if (layout.ups < 1)
        return finishResult({ ok: false, warnings: [warn('LAYOUT_ZERO_UP', 'Item does not fit on the material sheet', 'itemW/itemH')] }, spec);
      materialSheets = sheetsForQty(qty, layout.ups);
      materialCost = D(mat.pricePerUnit).times(materialSheets);
    } else {
      materialCost = D(mat.pricePerUnit).times(qty);
    }
    var timeMin = D(cutLength).times(qty).div(D(m.speedMmPerMin));
    // Thicker material cuts slower: linear factor, 1x at <=3mm, +10% per extra mm.
    var thick = num(spec.thicknessMm, 0);
    if (thick > 3) timeMin = timeMin.times(D(1).plus(D(thick - 3).times('0.1')));
    var machineCost = D(m.setupCost || 0).plus(timeMin.times(D(m.ratePerMin)));
    var fin = calculateFinishing(spec.finishing, { sheets: materialSheets, pieces: qty, books: 0, meters: 0, sqm: 0, batches: 1 });
    if (!fin.ok) return finishResult({ ok: false, warnings: fin.warnings }, spec);
    var priced = priceFromCosts({
      material: materialCost, machine: machineCost, plates: 0,
      finishing: D(fin.total), labor: D(spec.laborCost || 0), outsourced: D(spec.outsourcedCost || 0),
      overheadPct: spec.overheadPct, pricing: spec.pricing, qty: qty
    });
    if (!priced.ok) return finishResult(priced, spec);
    var materials = [{ itemId: mat.itemId, qty: (mat.unit === 'piece' ? qty : materialSheets), unit: mat.unit === 'piece' ? 'piece' : 'sheet' }].concat(fin.materials);
    return finishResult({
      ok: true, warnings: fin.warnings, breakdown: priced.breakdown, totals: priced.totals,
      layout: layout || { ups: 1, method: 'per-piece', utilizationPct: 0 }, materials: materials
    }, spec, {
      materialSheets: materialSheets, cutLengthMm: cutLength,
      machineMinutes: decStr(timeMin), thicknessMm: thick
    });
  }

  /* ---------------- calculateQuote ----------------
   * Dispatches by spec.method, then applies discount (permission flags),
   * tax profile, minimum price + minimum margin checks.
   * Discount rules (spec.discount):
   *   { type:'percent'|'amount', value, allowed:boolean, maxPercent, approvedBy }
   *   - allowed === false and value > 0 -> discount ignored, warning DISCOUNT_NOT_ALLOWED,
   *     requiresApproval = true.
   *   - percent > maxPercent -> applied but flagged DISCOUNT_EXCEEDS_LIMIT, requiresApproval.
   * Manual price: spec.manualPrice + spec.manualReason (reason required) overrides
   * the computed price; still checked against cost/margin.
   */
  var METHODS = {
    offset: calculateOffset,
    digital: calculateDigital,
    outdoor: calculateOutdoor,
    books: calculateBooks,
    silkscreen: calculateSilkscreen,
    laser: calculateLaser
  };

  function calculateQuote(spec) {
    var warnings = [];
    if (!spec || typeof spec !== 'object')
      return { ok: false, warnings: [warn('INVALID_SPEC', 'spec is required')], method: null };
    var fn = METHODS[spec.method];
    if (!fn)
      return { ok: false, warnings: [warn('UNSUPPORTED_METHOD', 'Unknown method: ' + spec.method, 'method')], method: spec.method || null };

    // Quantity price breaks: the tier for this qty replaces the pricing
    // method (markup/margin/factor/fixed unit price) for this quote only.
    var effSpec = spec;
    var appliedBreak = null;
    if (spec.priceBreaks && spec.priceBreaks.length) {
      var br = applyPriceBreaks(spec.pricing || {}, spec.priceBreaks, num(spec.qty));
      if (br.applied) {
        effSpec = clone(spec);
        effSpec.pricing = br.pricing;
        appliedBreak = br.applied;
      }
    }

    // Best-fit parent sheet: when candidates are given and the caller did
    // not pin a sheet, price with the cheapest candidate (by total
    // material cost incl. waste). An explicit sheetW/sheetH is the
    // owner's override — it wins, and the comparison only reports what
    // the override costs extra vs the cheapest sheet.
    var sheetChoice = null;
    var explicitSheet = !isMissing(spec.sheetW) && !isMissing(spec.sheetH);
    if (spec.sheetCandidates && spec.sheetCandidates.length &&
        (spec.method === 'offset' || spec.method === 'digital')) {
      var choice = chooseBestSheet(effSpec, spec.sheetCandidates);
      if (choice.ok) {
        if (!explicitSheet) {
          effSpec = clone(effSpec);
          effSpec.sheetW = choice.best.sheetW;
          effSpec.sheetH = choice.best.sheetH;
          if (choice.best.paper) effSpec.paper = choice.best.paper;
          sheetChoice = {
            auto: true, overridden: false, chosen: choice.best,
            savingVsNextBest: choice.savingVsNextBest, savingPct: choice.savingPct,
            ranked: choice.ranked
          };
        } else {
          var chosenRow = null;
          choice.ranked.forEach(function (row) {
            if (row.sheetW === num(spec.sheetW) && row.sheetH === num(spec.sheetH)) chosenRow = row;
          });
          var extra = chosenRow ? D(chosenRow.materialCost).minus(D(choice.best.materialCost)) : null;
          sheetChoice = {
            auto: false, overridden: true,
            chosen: chosenRow || { sheetW: num(spec.sheetW), sheetH: num(spec.sheetH) },
            best: choice.best, extraVsBest: extra === null ? null : decStr(extra),
            savingVsNextBest: choice.savingVsNextBest, savingPct: choice.savingPct,
            ranked: choice.ranked
          };
        }
      } else {
        warnings.push(warn('SHEET_CHOICE_FAILED', 'No candidate sheet fits — using the machine sheet'));
      }
    }

    var res = fn(effSpec);
    if (!res.ok) return res;
    warnings = warnings.concat(res.warnings || []);
    if (sheetChoice) res.sheetChoice = sheetChoice;

    // Method-specific extras (screens, media sqm, machine minutes, ...) are
    // frozen into the snapshot under `details` and exposed on the result.
    var details = {};
    ['finishedSqm', 'mediaSqm', 'lamination', 'install', 'screens', 'pullPrice',
     'underbase', 'setup', 'materialSheets', 'cutLengthMm', 'machineMinutes',
     'thicknessMm', 'signature', 'grain', 'waste', 'sheetChoice'].forEach(function (k) {
      if (res[k] !== undefined && res[k] !== null) details[k] = res[k];
    });

    // Digital-vs-offset suggestion (SUGGESTION ONLY — the job's method
    // never changes). Needs the other method's machine on
    // spec.suggestComparison = { otherMethod, otherMachine,
    // otherSheetW?, otherSheetH? }.
    var comparison = null;
    var sc = spec.suggestComparison;
    if (sc && sc.otherMachine && (spec.method === 'offset' || spec.method === 'digital')) {
      var otherMethod = sc.otherMethod === 'offset' ? 'offset' : 'digital';
      if (otherMethod !== spec.method) {
        var cmpBase = {
          qty: num(spec.qty), itemW: spec.itemW, itemH: spec.itemH,
          bleed: spec.bleed, gap: spec.gap, sides: spec.sides,
          // Offset needs a colour count for plates; a digital job carries
          // none, so the comparison assumes the standard 4 colours.
          colorsFront: spec.colorsFront != null ? spec.colorsFront : 4,
          colorsBack: spec.colorsBack,
          paper: effSpec.paper, finishing: spec.finishing,
          laborCost: spec.laborCost, outsourcedCost: spec.outsourcedCost,
          overheadPct: spec.overheadPct, pricing: effSpec.pricing, tax: spec.tax,
          priceBreaks: spec.priceBreaks, allowRotate: spec.allowRotate,
          // Per-side paper: the CURRENT side keeps the resolved paper
          // (best-sheet choice — its price is the one on screen), but the
          // OTHER side is priced on its own machine sheet, so it must use
          // the CHOSEN paper. Before this, a best-sheet switch priced the
          // offset side's full 70×100 sheets at the small sheet's price
          // (offset 388 instead of 1083, crossover 135 instead of 257).
          // Residual approximation, documented: the other side does not get
          // its own best-sheet optimisation — it is shown slightly dearer
          // than its best case, never cheaper than it really is.
          offsetPaper: spec.method === 'offset' ? effSpec.paper : spec.paper,
          digitalPaper: spec.method === 'digital' ? effSpec.paper : spec.paper,
          offsetMachine: spec.method === 'offset' ? effSpec.machine : sc.otherMachine,
          digitalMachine: spec.method === 'digital' ? effSpec.machine : sc.otherMachine,
          offsetSheetW: spec.method === 'offset' ? effSpec.sheetW : sc.otherSheetW,
          offsetSheetH: spec.method === 'offset' ? effSpec.sheetH : sc.otherSheetH,
          digitalSheetW: spec.method === 'digital' ? effSpec.sheetW : sc.otherSheetW,
          digitalSheetH: spec.method === 'digital' ? effSpec.sheetH : sc.otherSheetH
        };
        var cmp = compareDigitalOffset(cmpBase);
        if (cmp.ok) {
          comparison = {
            currentMethod: spec.method, otherMethod: otherMethod,
            atQty: cmp.atQty, crossoverQty: cmp.crossoverQty,
            offsetCheaperFromStart: cmp.offsetCheaperFromStart,
            suggestion: cmp.suggestion
          };
          details.comparison = comparison;
        }
      }
    }

    var cost = D(res.totals.cost);
    var priceRaw = D(res.totals.priceRaw);
    var requiresApproval = false;

    // Manual override (reason mandatory).
    var manual = false;
    if (!isMissing(spec.manualPrice)) {
      if (!spec.manualReason)
        return { ok: false, warnings: [warn('INVALID_SPEC', 'Manual price requires a written reason', 'manualReason')], method: spec.method };
      priceRaw = D(spec.manualPrice);
      manual = true;
    }

    // Discount.
    var discount = D(0), discountDetail = null;
    var disc = spec.discount || {};
    var discValue = D(disc.value || 0);
    if (discValue.gt(0)) {
      if (disc.allowed === false) {
        warnings.push(warn('DISCOUNT_NOT_ALLOWED', 'Discount not permitted for this user — discount ignored'));
        requiresApproval = true;
      } else {
        if (disc.type === 'percent') {
          if (!isMissing(disc.maxPercent) && discValue.gt(D(disc.maxPercent))) {
            warnings.push(warn('DISCOUNT_EXCEEDS_LIMIT', 'Discount ' + decStr(discValue) + '% exceeds the allowed maximum ' + decStr(disc.maxPercent) + '%'));
            requiresApproval = true;
          }
          discount = priceRaw.times(discValue).div(100);
        } else {
          discount = discValue;
        }
        if (discount.gt(priceRaw)) discount = priceRaw;
        discountDetail = { type: disc.type || 'amount', value: decStr(discValue), amount: decStr(discount), approvedBy: disc.approvedBy || null };
      }
    }

    var afterDiscount = priceRaw.minus(discount);

    // Minimum price (applied AFTER discount, before tax).
    var minPriceApplied = false;
    if (!isMissing(spec.minPrice) && afterDiscount.lt(D(spec.minPrice))) {
      afterDiscount = D(spec.minPrice);
      minPriceApplied = true;
      warnings.push(warn('MIN_PRICE_APPLIED', 'Minimum price applied'));
    }

    // Tax.
    var tax = spec.tax || {};
    var taxRate = D(tax.ratePct == null ? 14 : tax.ratePct);
    var taxAmount = D(0);
    if (tax.apply !== false) taxAmount = afterDiscount.times(taxRate).div(100);

    // Round ONCE at the very end, half-up, whole pounds.
    var finalPrice = roundMoney(afterDiscount.plus(taxAmount));
    var finalDec = D(finalPrice);
    var profit = finalDec.minus(cost);
    var marginPct = finalDec.gt(0) ? profit.div(finalDec).times(100) : D(0);

    if (finalDec.lt(cost)) {
      warnings.push(warn('BELOW_COST', 'Final price is below cost'));
      requiresApproval = true;
    }
    if (!isMissing(spec.minMarginPct) && marginPct.lt(D(spec.minMarginPct))) {
      warnings.push(warn('MIN_MARGIN_BELOW', 'Margin ' + decStr(marginPct.toDecimalPlaces(2)) + '% is below the minimum ' + decStr(spec.minMarginPct) + '%'));
      requiresApproval = true;
    }

    var totals = {
      cost: decStr(cost),
      priceRaw: decStr(priceRaw),
      priceBeforeDiscount: decStr(priceRaw),
      discount: decStr(discount),
      priceAfterDiscount: decStr(afterDiscount),
      taxRatePct: decStr(taxRate),
      tax: decStr(taxAmount),
      price: finalPrice, // whole pounds (integer)
      priceDecimal: decStr(finalDec),
      profit: decStr(profit),
      marginPct: decStr(marginPct),
      markupPct: decStr(cost.gt(0) ? profit.div(cost).times(100) : D(0)),
      unitPrice: decStr(num(spec.qty) ? finalDec.div(num(spec.qty)) : D(0))
    };

    var snapshot = {
      version: VERSION,
      engineVersion: VERSION,
      spec: clone(spec),
      method: spec.method,
      qty: num(spec.qty),
      dims: {
        itemW: spec.itemW != null ? num(spec.itemW) : null,
        itemH: spec.itemH != null ? num(spec.itemH) : null,
        widthM: spec.widthM != null ? num(spec.widthM) : null,
        heightM: spec.heightM != null ? num(spec.heightM) : null,
        pages: spec.pages != null ? num(spec.pages) : null
      },
      paper: effSpec.paper ? { itemId: effSpec.paper.itemId, name: effSpec.paper.name || null, pricePerUnit: effSpec.paper.pricePerUnit != null ? decStr(effSpec.paper.pricePerUnit) : null, unit: effSpec.paper.unit || 'sheet' } : null,
      coverPaper: spec.coverPaper ? { itemId: spec.coverPaper.itemId, pricePerUnit: spec.coverPaper.pricePerUnit != null ? decStr(spec.coverPaper.pricePerUnit) : null, unit: spec.coverPaper.unit || 'sheet' } : null,
      interiorPaper: spec.interiorPaper ? { itemId: spec.interiorPaper.itemId, pricePerUnit: spec.interiorPaper.pricePerUnit != null ? decStr(spec.interiorPaper.pricePerUnit) : null, unit: spec.interiorPaper.unit || 'sheet' } : null,
      media: spec.media ? clone(spec.media) : null,
      machine: effSpec.machine ? clone(effSpec.machine) : null,
      route: spec.route || null,
      layout: clone(res.layout),
      sheets: res.sheets ? clone(res.sheets) : null,
      materials: clone(res.materials), // exact quantities inventory reserves on convert
      impressions: res.impressions != null ? res.impressions : null,
      clicks: res.clicks != null ? res.clicks : null,
      setupWasteSheets: res.sheets ? num(res.sheets.setupSheets, 0) : 0,
      runWasteSheets: res.sheets ? num(res.sheets.runWasteSheets, 0) : 0,
      finishingWasteSheets: res.sheets ? num(res.sheets.finishingWasteSheets, 0) : 0,
      plates: res.plates != null ? res.plates : null,
      priceBreak: appliedBreak,
      sheetChoice: sheetChoice,
      comparison: comparison,
      costs: {
        material: res.breakdown.material, machine: res.breakdown.machine,
        plates: res.breakdown.plates, finishing: res.breakdown.finishing,
        labor: res.breakdown.labor, outsourced: res.breakdown.outsourced,
        overhead: res.breakdown.overhead, total: res.breakdown.cost
      },
      markup: { method: (effSpec.pricing || {}).method || 'markup', markupPct: (effSpec.pricing || {}).markupPct != null ? decStr((effSpec.pricing || {}).markupPct) : null, marginPct: (effSpec.pricing || {}).marginPct != null ? decStr((effSpec.pricing || {}).marginPct) : null, factor: (effSpec.pricing || {}).factor != null ? decStr((effSpec.pricing || {}).factor) : null },
      marginPct: decStr(marginPct),
      discount: discountDetail,
      tax: { apply: tax.apply !== false, ratePct: decStr(taxRate), amount: decStr(taxAmount) },
      finalPrice: finalPrice,
      unitPrice: decStr(totals.unitPrice),
      minPriceApplied: minPriceApplied,
      manual: manual,
      details: details,
      requiresApproval: requiresApproval,
      engineVersionAtQuote: VERSION,
      date: isoNow(),
      issuedBy: spec.issuedBy || spec.userId || null
    };

    return {
      ok: true, warnings: warnings, method: spec.method,
      breakdown: res.breakdown, totals: totals,
      layout: res.layout, materials: res.materials,
      sheets: res.sheets || null, impressions: res.impressions != null ? res.impressions : null,
      details: details, priceBreak: appliedBreak, sheetChoice: sheetChoice, comparison: comparison,
      requiresApproval: requiresApproval, snapshot: snapshot
    };
  }

  /* ---------------- recalculate / verify ----------------
   * recalculateQuote(snapshot): re-runs the engine from snapshot.spec
   * deterministically. Compares against the stored snapshot and returns diffs.
   * NEVER re-adds saved totals — the engine recomputes everything.
   */
  function compareSnapshots(stored, fresh) {
    var diffs = [];
    var fields = [
      ['finalPrice', stored.finalPrice, fresh.snapshot.finalPrice],
      ['cost', stored.costs && stored.costs.total, fresh.snapshot.costs.total],
      ['material', stored.costs && stored.costs.material, fresh.snapshot.costs.material],
      ['machine', stored.costs && stored.costs.machine, fresh.snapshot.costs.machine],
      ['plates', stored.costs && stored.costs.plates, fresh.snapshot.costs.plates],
      ['finishing', stored.costs && stored.costs.finishing, fresh.snapshot.costs.finishing],
      ['overhead', stored.costs && stored.costs.overhead, fresh.snapshot.costs.overhead],
      ['tax', stored.tax && stored.tax.amount, fresh.snapshot.tax.amount],
      ['discount', stored.discount ? stored.discount.amount : '0', fresh.snapshot.discount ? fresh.snapshot.discount.amount : '0'],
      ['impressions', stored.impressions, fresh.snapshot.impressions]
    ];
    fields.forEach(function (f) {
      var a = f[1], b = f[2];
      if (a == null && b == null) return;
      if (String(a) !== String(b)) diffs.push({ field: f[0], snapshot: a, recalculated: b });
    });
    return diffs;
  }

  function recalculateQuote(snapshot) {
    if (!snapshot || typeof snapshot !== 'object' || !snapshot.spec)
      return { ok: false, warnings: [warn('INVALID_SPEC', 'Snapshot has no spec to re-run', 'snapshot.spec')], diffs: [] };
    var warnings = [];
    if (snapshot.engineVersion && snapshot.engineVersion !== VERSION) {
      warnings.push(warn('ENGINE_VERSION_MISMATCH', 'Snapshot was priced with engine ' + snapshot.engineVersion + '; current engine is ' + VERSION + ' — re-run uses the current engine'));
    }
    var fresh = calculateQuote(snapshot.spec);
    if (!fresh.ok) return { ok: false, warnings: warnings.concat(fresh.warnings || []), diffs: [] };
    var diffs = compareSnapshots(snapshot, fresh);
    return { ok: true, warnings: warnings, totals: fresh.totals, snapshot: fresh.snapshot, diffs: diffs };
  }

  function verifyQuote(snapshot) {
    var r = recalculateQuote(snapshot);
    if (!r.ok) return { ok: false, warnings: r.warnings, match: false, diffs: r.diffs || [] };
    return { ok: true, warnings: r.warnings, match: r.diffs.length === 0, diffs: r.diffs, totals: r.totals, snapshot: r.snapshot };
  }

  /* ---------------- public API ---------------- */
  return {
    version: VERSION,
    Decimal: Decimal,
    layoutOnSheet: layoutOnSheet,
    pricePerSheet: pricePerSheet,
    priceFromCosts: priceFromCosts,
    calculateFinishing: calculateFinishing,
    calculateOffset: calculateOffset,
    calculateDigital: calculateDigital,
    calculateOutdoor: calculateOutdoor,
    calculateBooks: calculateBooks,
    calculateSilkscreen: calculateSilkscreen,
    calculateLaser: calculateLaser,
    calculateQuote: calculateQuote,
    recalculateQuote: recalculateQuote,
    verifyQuote: verifyQuote,
    roundMoney: roundMoney,
    // Phase 5 (v3.0.0): waste model, quantity price breaks, best-fit
    // parent sheet, digital-vs-offset crossover suggestion.
    defaultWasteFor: defaultWasteFor,
    resolveWaste: resolveWaste,
    resolvePriceBreak: resolvePriceBreak,
    applyPriceBreaks: applyPriceBreaks,
    compareQuantities: compareQuantities,
    chooseBestSheet: chooseBestSheet,
    crossoverQuantity: crossoverQuantity,
    compareDigitalOffset: compareDigitalOffset
  };
});
