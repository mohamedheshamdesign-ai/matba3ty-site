// Automatic pricing engine — the Print Calc logic in plain form, shared by
// the server (customer price) and the dashboard (live worked example) so
// both always show the same number.
//
// تسعير أوتوماتيك: تقسيم المنتج على الفرخ (ups) + تكلفة الورق + الطباعة
// + التشطيب + الهالك + مصاريف عامة + نسبة ربح + تقريب تجاري، والضريبة
// 14% مقفولة إلا لو صاحب المطبعة فعّلها. أي مكوّن سعره ناقص يرجّع
// missing بدل رقم مخترع.
import type { AutoPricing, ShopConfig } from "./schema";

type Paper = ShopConfig["papers"][number];
type Finishing = ShopConfig["finishing"][number];

export interface AutoPriceBreakdown {
  ups: number;
  sheetsGood: number;
  sheetsTotal: number;
  wasteSheets: number;
  paperSheetPrice: number;
  paperFromMaster: boolean;
  paperCost: number;
  printCost: number;
  finishingCost: number;
  finishingFromMaster: boolean;
  directCost: number;
  overhead: number;
  cost: number;
  markup: number;
  tax: number;
  total: number;
  unitPrice: number;
  missing: string[];
}

/** How many pieces fit on one sheet: normal grid, rotated grid, and a
 * mixed layout (rows in one direction, the leftover strip rotated).
 * Printable area = sheet minus gripper (top), tail and side margins. */
export function sheetUps(auto: AutoPricing): number {
  const printableW = auto.sheetW - 10; // 5mm each side
  const printableH = auto.sheetH - auto.gripper - 5; // gripper + tail
  const pieceW = auto.itemW + 2 * auto.bleed;
  const pieceH = auto.itemH + 2 * auto.bleed;
  if (printableW <= 0 || printableH <= 0 || pieceW <= 0 || pieceH <= 0) return 0;
  const fit = (w: number, h: number, pw: number, ph: number) =>
    Math.floor((w + auto.gap) / (pw + auto.gap)) *
    Math.floor((h + auto.gap) / (ph + auto.gap));
  const normal = fit(printableW, printableH, pieceW, pieceH);
  const rotated = fit(printableW, printableH, pieceH, pieceW);
  // Mixed: full rows of normal pieces, rotated pieces in the strip below
  // (and the symmetric variant), like Print Calc's mixed-direction rows.
  const mixed = (pw: number, ph: number, rw: number, rh: number) => {
    const cols = Math.floor((printableW + auto.gap) / (pw + auto.gap));
    const rows = Math.floor((printableH + auto.gap) / (ph + auto.gap));
    if (!cols || !rows) return 0;
    const usedH = rows * ph + (rows - 1) * auto.gap;
    const stripH = printableH - usedH - auto.gap;
    const extra = stripH > 0 ? fit(printableW, stripH, rw, rh) : 0;
    return cols * rows + extra;
  };
  return Math.max(
    normal,
    rotated,
    mixed(pieceW, pieceH, pieceH, pieceW),
    mixed(pieceH, pieceW, pieceW, pieceH),
  );
}

/** Price of one press sheet from master paper data (sheet / ream / kg),
 * or null while the master row is unpriced or missing its specs. */
export function masterSheetPrice(paper: Paper | undefined, auto: AutoPricing): number | null {
  if (!paper || Number(paper.pricePerUnit) <= 0) return null;
  const price = Number(paper.pricePerUnit);
  if (paper.unit === "sheet") return price;
  if (paper.unit === "ream")
    return paper.sheetsPerReam ? price / paper.sheetsPerReam : null;
  // kg: sheet weight = gsm x width(m) x height(m) / 1000
  if (!paper.gsm) return null;
  const [wCm, hCm] = (paper.sizeCm || "").split("x").map(Number);
  const widthM = wCm > 0 ? wCm / 100 : auto.sheetW / 1000;
  const heightM = hCm > 0 ? hCm / 100 : auto.sheetH / 1000;
  return price * ((paper.gsm * widthM * heightM) / 1000);
}

function finishingMasterCost(
  rows: Finishing[],
  sheetsTotal: number,
  quantity: number,
  sides: 1 | 2 = 1,
): number | null {
  if (!rows.length || rows.some((row) => Number(row.price) <= 0)) return null;
  let total = 0;
  for (const row of rows) {
    // Lamination is applied per printed side (Print Calc lesson).
    const lamination = /س[ي]?لوفان|laminat/i.test(row.name) ? sides : 1;
    const basis =
      row.basis === "per-sheet" ? sheetsTotal * lamination
      : row.basis === "per-piece" ? quantity * lamination
      : 1; // per-batch / fixed
    const amount = Number(row.price) * basis + Number(row.setupCost || 0);
    total += Math.max(amount, Number(row.minCharge || 0));
  }
  return total;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

export function calculateAutoPrice(
  auto: AutoPricing,
  input: { quantity: number; sides: 1 | 2; paper?: Paper; finishing?: Finishing[] },
): AutoPriceBreakdown {
  const missing: string[] = [];
  const ups = sheetUps(auto);
  if (!ups) missing.push("المقاس أكبر من الفرخ — راجع مقاس المنتج والفرخ.");
  const quantity = Math.max(1, Math.floor(input.quantity) || 1);
  // Shared sheet (gang run): fractional sheets, waste % only, no make-ready
  // sheets or setup cost — the job shares the sheet with other jobs.
  const shared = auto.sharedSheet === true;
  const sheetsGood = ups ? (shared ? quantity / ups : Math.ceil(quantity / ups)) : 0;
  const wasteSheets = shared
    ? (sheetsGood * (auto.runWastePct + auto.finishingWastePct)) / 100
    : auto.setupSheets +
      Math.ceil((sheetsGood * auto.runWastePct) / 100) +
      Math.ceil((sheetsGood * auto.finishingWastePct) / 100);
  const sheetsTotal = sheetsGood + wasteSheets;

  const masterPaper = masterSheetPrice(input.paper, auto);
  const paperSheetPrice = masterPaper ?? Number(auto.paperSheetPrice || 0);
  if (paperSheetPrice <= 0) missing.push("سعر فرخ الورق لسه ما اتحددش.");
  const paperCost = paperSheetPrice * sheetsTotal;

  const printCost =
    Number(auto.clickCost || 0) * sheetsTotal * input.sides +
    (shared ? 0 : Number(auto.setupCost || 0));

  const masterFinishing = finishingMasterCost(input.finishing ?? [], sheetsTotal, quantity, input.sides);
  const finishingCost =
    masterFinishing ?? Number(auto.finishingPerSheet || 0) * sheetsTotal;

  const directCost = paperCost + printCost + finishingCost;
  const overhead = (directCost * auto.overheadPct) / 100;
  const cost = directCost + overhead;
  const markup = (cost * auto.markupPct) / 100;
  let total = cost + markup;
  const tax = auto.taxEnabled ? (total * 14) / 100 : 0;
  total += tax;
  total = Math.max(total, Number(auto.minPrice || 0));
  // Commercial rounding once, at the end, never below the minimum.
  const step = auto.roundingStep || 1;
  total = Math.max(Math.round(total / step) * step, Number(auto.minPrice || 0));

  return {
    ups,
    sheetsGood,
    sheetsTotal,
    wasteSheets,
    paperSheetPrice: round2(paperSheetPrice),
    paperFromMaster: masterPaper !== null,
    paperCost: round2(paperCost),
    printCost: round2(printCost),
    finishingCost: round2(finishingCost),
    finishingFromMaster: masterFinishing !== null,
    directCost: round2(directCost),
    overhead: round2(overhead),
    cost: round2(cost),
    markup: round2(markup),
    tax: round2(tax),
    total: round2(total),
    unitPrice: round2(total / quantity),
    missing,
  };
}

/** Worked-example lines in plain Arabic for the dashboard, so the owner
 * sees exactly how the price is formed, step by step. */
export function autoPriceExampleLines(
  auto: AutoPricing,
  input: { quantity: number; sides: 1 | 2; paperName?: string },
  result: AutoPriceBreakdown,
): string[] {
  const egp = (value: number) =>
    `${value.toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 })} جنيه`;
  return [
    `المنتج ${auto.itemW}×${auto.itemH} مم بيتقسم ${result.ups} قطعة في الفرخ ${auto.sheetW}×${auto.sheetH} مم.`,
    `كمية ${input.quantity} ${input.sides === 2 ? "وش وضهر" : "وش واحد"} محتاجة ${round2(result.sheetsGood)} فرخ سليم + ${round2(result.wasteSheets)} هالك وتجهيز = ${round2(result.sheetsTotal)} فرخ${auto.sharedSheet ? " (فرخ مشترك مع شغل تاني)" : ""}.`,
    `الورق${input.paperName ? ` (${input.paperName})` : ""}: ${round2(result.sheetsTotal)} فرخ × ${egp(result.paperSheetPrice)} = ${egp(result.paperCost)}${result.paperFromMaster ? " (من أسعار الورق في الداشبورد)" : " (سعر الفرخ المكتوب هنا — لسه ما اتسعّرش في بيانات الورق)"}.`,
    `الطباعة: ${egp(result.printCost)} (نقرة ${egp(Number(auto.clickCost))} × ${round2(result.sheetsTotal)} فرخ × ${input.sides} وش${auto.sharedSheet ? "" : ` + تجهيز ${egp(Number(auto.setupCost))}`}).`,
    `التشطيب: ${egp(result.finishingCost)}${result.finishingFromMaster ? " (من أسعار التشطيب في الداشبورد)" : ""}.`,
    `التكلفة المباشرة ${egp(result.directCost)} + مصاريف عامة ${auto.overheadPct}٪ (${egp(result.overhead)}) = تكلفة ${egp(result.cost)}.`,
    `نسبة الربح ${auto.markupPct}٪ = ${egp(result.markup)}${auto.taxEnabled ? ` + ضريبة 14٪ = ${egp(result.tax)}` : "، والضريبة مقفولة"}.`,
    `السعر النهائي بعد التقريب لأقرب ${auto.roundingStep} جنيه: ${egp(result.total)} (القطعة ${egp(result.unitPrice)}).`,
  ];
}
