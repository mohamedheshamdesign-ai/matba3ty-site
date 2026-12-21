// Automatic pricing engine — the Print Calc logic in plain form, shared by
// the server (customer price) and the dashboard (live worked example) so
// both always show the same number.
//
// تسعير أوتوماتيك: تقسيم المنتج على الفرخ (ups) + تكلفة الورق + الطباعة
// + التشطيب + الهالك + مصاريف عامة + نسبة ربح + تقريب تجاري، والضريبة
// 14% مقفولة إلا لو صاحب المطبعة فعّلها. أي مكوّن سعره ناقص يرجّع
// missing بدل رقم مخترع.
import type { AutoPricing, ShopConfig } from "./schema";
import { resolveCustomerChoices } from "./customer-choices";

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
  // A zero (or negative) computed price is "not priced yet", never a
  // sellable price of 0.
  if (!(total > 0)) missing.push("السعر المحسوب صفر — راجع تكاليف الورق والطباعة والحد الأدنى.");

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

type Product = ShopConfig["products"][number];
export type AutoCombination = {
  selections: { groupId: string; valueId: string }[];
  price: string;
};

/**
 * Every customer-visible price of an automatic-pricing product, computed
 * from the real choice combination (paper, protection/finishing, sides,
 * quantity — whatever groups the owner attached), so changing any choice
 * moves the displayed price exactly like the server price does.
 *
 * Delta rule (one rule everywhere): a choice mapped to priced master data
 * is priced by the engine from that mapping and its manual priceDelta is
 * NOT added on top. A choice whose mapping is still unpriced (master price
 * 0) or unmapped uses its manual priceDelta as the fallback addition; a
 * blank delta there means that combination is not priced yet and is left
 * out entirely (never shown as 0).
 *
 * When a product carries so many groups that the full table would bloat
 * the page, only sides x quantity entries are returned (with the default
 * outside choices baked in) and matrixGroupIds says so.
 */
type PickedChoice = {
  group: ReturnType<typeof resolveCustomerChoices>[number];
  value: ReturnType<typeof resolveCustomerChoices>[number]["values"][number];
};

/** Price one real choice combination exactly as the customer sees it:
 * engine cost from the mapped paper/finishing, plus manual deltas only
 * where the mapping is still unpriced. total is null while unpriced. */
export function autoPriceForSelection(
  config: Pick<ShopConfig, "choiceGroups" | "papers" | "finishing">,
  product: Product,
  picked: PickedChoice[],
): { result: AutoPriceBreakdown; delta: number; total: number | null; quantity: number; sides: 1 | 2 } {
  const auto = product.autoPricing;
  const paperById = new Map(config.papers.map((paper) => [paper.id, paper]));
  const finishingById = new Map(config.finishing.map((item) => [item.id, item]));
  const quantity =
    picked.map(({ value }) => value.quantity).find(Boolean) ??
    product.quantities[0] ??
    1;
  const sides = (picked.map(({ value }) => value.sides).find(Boolean) ?? 1) as 1 | 2;
  const mappedPaperId = picked.map(({ value }) => value.paperId).find(Boolean);
  const paper = paperById.get(mappedPaperId || auto.paperId);
  const finishingIds = [
    ...new Set([...auto.finishingIds, ...picked.flatMap(({ value }) => value.finishingIds)]),
  ];
  const finishing = finishingIds
    .map((id) => finishingById.get(id))
    .filter((item): item is Finishing => Boolean(item));
  const result = calculateAutoPrice(auto, { quantity, sides, paper, finishing });
  let delta = 0;
  let unpriced = false;
  for (const { value } of picked) {
    if (value.sides || value.quantity) continue;
    const paperPriced = value.paperId
      ? masterSheetPrice(paperById.get(value.paperId), auto) !== null
      : false;
    const finishingPriced =
      value.finishingIds.length > 0 &&
      value.finishingIds.every((id) => Number(finishingById.get(id)?.price ?? 0) > 0);
    if (paperPriced || finishingPriced) continue;
    if (value.priceDelta === "") { unpriced = true; break; }
    delta += Number(value.priceDelta) || 0;
  }
  const total = !result.missing.length && !unpriced ? result.total + delta : null;
  return { result, delta, total: total !== null && total > 0 ? Math.round(total * 100) / 100 : null, quantity, sides };
}

export function autoCombinationPrices(
  config: Pick<ShopConfig, "choiceGroups" | "papers" | "finishing">,
  product: Product,
): { entries: AutoCombination[]; matrixGroupIds: string[] } {
  const groups = resolveCustomerChoices(config, product);
  const combinations = groups.reduce(
    (total, group) => total * Math.max(1, group.values.length),
    1,
  );
  const full = combinations <= 256;
  const matrixGroups = full
    ? groups
    : groups.filter((group) => group.values.some((value) => value.sides || value.quantity));
  const outsideDefaults = groups
    .filter((group) => !matrixGroups.includes(group))
    .map((group) => ({
      group,
      value: group.values.find((value) => value.id === group.defaultValueId) ?? group.values[0],
    }));

  type Picked = { group: (typeof groups)[number]; value: (typeof groups)[number]["values"][number] }[];
  let rows: Picked[] = [[]];
  for (const group of matrixGroups)
    rows = rows.flatMap((row) => group.values.map((value) => [...row, { group, value }]));
  if (!matrixGroups.length) rows = [[]];

  const entries: AutoCombination[] = [];
  for (const row of rows) {
    const picked = [...outsideDefaults, ...row];
    const { total } = autoPriceForSelection(config, product, picked);
    if (total === null) continue;
    entries.push({
      selections: row.map(({ group, value }) => ({ groupId: group.id, valueId: value.id })),
      price: String(total),
    });
  }
  return { entries, matrixGroupIds: matrixGroups.map((group) => group.id) };
}

/** Cheapest valid automatic price of a product, or null while unpriced. */
export function autoStartingPrice(
  config: Pick<ShopConfig, "choiceGroups" | "papers" | "finishing">,
  product: Product,
): number | null {
  const { entries } = autoCombinationPrices(config, product);
  const prices = entries.map((entry) => Number(entry.price)).filter((price) => price > 0);
  return prices.length ? Math.min(...prices) : null;
}
