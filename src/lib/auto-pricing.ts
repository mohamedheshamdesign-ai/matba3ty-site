// Automatic pricing engine — the Print Calc logic in plain form, shared by
// the server (customer price) and the dashboard (live worked example) so
// both always show the same number.
//
// تسعير أوتوماتيك: تقسيم المنتج على الفرخ (ups) + تكلفة الورق + الطباعة
// + التشطيب + الهالك + مصاريف عامة + نسبة ربح + تقريب تجاري، والضريبة
// 14% مقفولة إلا لو صاحب المطبعة فعّلها. أي مكوّن سعره ناقص يرجّع
// missing بدل رقم مخترع.
import Decimal from "decimal.js";
import type { AutoPricing, ShopConfig } from "./schema";
import { resolveCustomerChoices } from "./customer-choices";

type Paper = ShopConfig["papers"][number];
type Finishing = ShopConfig["finishing"][number];
type Machine = ShopConfig["machines"][number];
/** What the engine needs from the shop. Machines are optional so older
 * callers that only carry paper and finishing keep working. */
type PricingSource = Pick<ShopConfig, "choiceGroups" | "papers" | "finishing"> & Partial<Pick<ShopConfig, "machines">>;

export interface AutoPriceBreakdown {
  ups: number;
  sheetsGood: number;
  sheetsTotal: number;
  wasteSheets: number;
  paperSheetPrice: number;
  paperFromMaster: boolean;
  paperCost: number;
  /** Press sheets cut from one bought sheet (4 when a 70x100 feeds a 35x50 press). */
  sheetsPerParent: number;
  /** Plates + press run + set-up. */
  printCost: number;
  /** The plates' share of printCost (offset only). */
  platesCost: number;
  plates: number;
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
export function sheetUps(auto: SheetInput): number {
  return sheetLayout(auto).pieces.length;
}

type SheetInput = Pick<AutoPricing, "sheetW" | "sheetH" | "gripper" | "bleed" | "gap" | "itemW" | "itemH">;
export interface SheetLayout {
  /** Printable area in mm, measured from the sheet's top-left corner. */
  area: { x: number; y: number; w: number; h: number };
  /** Every piece with its bleed, in mm on the sheet. */
  pieces: { x: number; y: number; w: number; h: number; turned: boolean }[];
  /** Share of the whole sheet covered by finished (trimmed) pieces. */
  usedPct: number;
}

/** Where every piece sits on the sheet. The count that prices the job and
 * the drawing the owner sees come from this one function. */
export function sheetLayout(auto: SheetInput): SheetLayout {
  const area = { x: 5, y: auto.gripper, w: auto.sheetW - 10, h: auto.sheetH - auto.gripper - 5 };
  const pieceW = auto.itemW + 2 * auto.bleed;
  const pieceH = auto.itemH + 2 * auto.bleed;
  const empty: SheetLayout = { area, pieces: [], usedPct: 0 };
  if (area.w <= 0 || area.h <= 0 || pieceW <= 0 || pieceH <= 0) return empty;
  const cut = (space: number, piece: number) => Math.max(0, Math.floor((space + auto.gap) / (piece + auto.gap)));
  type Block = { cols: number; rows: number; w: number; h: number; top: number; turned: boolean };
  const count = (blocks: Block[]) => blocks.reduce((sum, block) => sum + block.cols * block.rows, 0);
  // Full rows one way, then pieces turned 90 degrees in the strip left below.
  const arrange = (turned: boolean): Block[] => {
    const [w, h] = turned ? [pieceH, pieceW] : [pieceW, pieceH];
    const main: Block = { cols: cut(area.w, w), rows: cut(area.h, h), w, h, top: 0, turned };
    if (!main.cols || !main.rows) return [];
    const top = main.rows * (h + auto.gap);
    const strip = area.h - top;
    return strip > 0
      ? [main, { cols: cut(area.w, h), rows: cut(strip, w), w: h, h: w, top, turned: !turned }]
      : [main];
  };
  const straight = arrange(false);
  const turned = arrange(true);
  const best = count(turned) > count(straight) ? turned : straight;
  const pieces = best.flatMap((block) =>
    Array.from({ length: block.cols * block.rows }, (_, index) => ({
      x: area.x + (index % block.cols) * (block.w + auto.gap),
      y: area.y + block.top + Math.floor(index / block.cols) * (block.h + auto.gap),
      w: block.w, h: block.h, turned: block.turned,
    })));
  return {
    area, pieces,
    usedPct: Math.round((pieces.length * auto.itemW * auto.itemH * 100) / (auto.sheetW * auto.sheetH)),
  };
}

/** Money inputs may be blank strings while a cost is still missing. */
const dec = (value: string | number | undefined) => new Decimal(value || 0);

/** How many press sheets one bought sheet is cut into. Stock is usually
 * bought at 70x100 and printed at a quarter or an eighth of it; charging the
 * whole bought sheet per press sheet would multiply the paper cost. */
export function sheetsPerParent(sizeCm: string | undefined, auto: Pick<AutoPricing, "sheetW" | "sheetH">): number {
  const [w, h] = (sizeCm || "").split("x").map((cm) => Math.round(Number(cm) * 10));
  if (!(w > 0) || !(h > 0)) return 1;
  // A few millimetres are lost to trimming in real life, so an "A3+" press
  // sheet of 320x450 still comes out of a 320x450 purchase.
  const fit = (sw: number, sh: number) => Math.floor(w / sw) * Math.floor(h / sh);
  return Math.max(1, fit(auto.sheetW, auto.sheetH), fit(auto.sheetH, auto.sheetW));
}

/** Price of one press sheet from master paper data (sheet / ream / kg),
 * or null while the master row is unpriced or missing its specs. */
export function masterSheetPrice(
  paper: Paper | undefined,
  auto: Pick<AutoPricing, "sheetW" | "sheetH">,
): Decimal | null {
  const bought = boughtSheetPrice(paper, auto);
  return bought && bought.div(sheetsPerParent(paper?.sizeCm, auto));
}

function boughtSheetPrice(
  paper: Paper | undefined,
  auto: Pick<AutoPricing, "sheetW" | "sheetH">,
): Decimal | null {
  if (!paper) return null;
  const price = dec(paper.pricePerUnit);
  if (!price.greaterThan(0)) return null;
  if (paper.unit === "sheet") return price;
  if (paper.unit === "ream")
    return paper.sheetsPerReam ? price.div(paper.sheetsPerReam) : null;
  // kg: sheet weight = gsm x width(m) x height(m) / 1000
  if (!paper.gsm) return null;
  const [wCm, hCm] = (paper.sizeCm || "").split("x").map(Number);
  const widthMm = wCm > 0 ? dec(wCm).times(10) : dec(auto.sheetW);
  const heightMm = hCm > 0 ? dec(hCm).times(10) : dec(auto.sheetH);
  return price.times(paper.gsm).times(widthMm).times(heightMm).div(1_000_000_000);
}

/** Unit cost for this many sheets or pieces: the last band that starts at or
 * below the count, or the normal price before the first band. */
export function finishingUnitPrice(row: Pick<Finishing, "price" | "tiers">, count: number): Decimal {
  const band = (row.tiers ?? []).filter((tier) => tier.from <= count).at(-1);
  return dec(band?.price ?? row.price);
}

function finishingMasterCost(
  rows: Finishing[],
  sheetsTotal: Decimal,
  quantity: number,
  sides: 1 | 2 = 1,
): Decimal | null {
  if (!rows.length || rows.some((row) => !dec(row.price).greaterThan(0) ||
    row.tiers?.some((tier) => !dec(tier.price).greaterThan(0)))) return null;
  let total = new Decimal(0);
  for (const row of rows) {
    // Lamination is applied per printed side (Print Calc lesson).
    const lamination = /س[ي]?لوفان|laminat/i.test(row.name) ? sides : 1;
    const basis =
      row.basis === "per-sheet" ? sheetsTotal.times(lamination)
      : row.basis === "per-piece" ? new Decimal(quantity).times(lamination)
      : new Decimal(1); // per-batch / fixed
    const amount = finishingUnitPrice(row, row.basis === "per-sheet" ? sheetsTotal.toNumber() : quantity)
      .times(basis).plus(dec(row.setupCost));
    total = total.plus(Decimal.max(amount, dec(row.minCharge)));
  }
  return total;
}

const round2 = (value: Decimal | number) =>
  new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
const percentOf = (value: Decimal, percent: number) => value.times(percent).div(100);

/** The product's settings with the linked press's own numbers on top. */
export function withMachine(auto: AutoPricing, machine: Machine | undefined): AutoPricing {
  return machine ? {
    ...auto,
    sheetW: machine.sheetW, sheetH: machine.sheetH,
    clickCost: machine.clickCostPerSheet, setupCost: machine.setupCost, setupSheets: machine.setupSheets,
    runWastePct: machine.runWastePct, finishingWastePct: machine.finishingWastePct,
  } : auto;
}

/** All money and sheet arithmetic is decimal: a float error of 1e-14 is
 * enough to add a whole waste sheet or flip the commercial rounding. */
export function calculateAutoPrice(
  settings: AutoPricing,
  input: { quantity: number; sides: 1 | 2; paper?: Paper; finishing?: Finishing[]; machine?: Machine },
): AutoPriceBreakdown {
  const missing: string[] = [];
  const { machine } = input;
  const auto = withMachine(settings, machine);
  const offset = machine?.method === "offset";
  const ups = sheetUps(auto);
  if (!ups) missing.push("المقاس أكبر من الفرخ — راجع مقاس المنتج والفرخ.");
  const quantity = Math.max(1, Math.floor(input.quantity) || 1);
  // Shared sheet (gang run): fractional sheets, waste % only, no make-ready
  // sheets or setup cost — the job shares the sheet with other jobs.
  // Plates cannot be split that way, so an offset job always pays its own.
  const shared = auto.sharedSheet === true && !offset;
  const zero = new Decimal(0);
  const sheetsGood = !ups ? zero
    : shared ? new Decimal(quantity).div(ups)
    : new Decimal(Math.ceil(quantity / ups));
  const wasteSheets = shared
    ? percentOf(sheetsGood, auto.runWastePct).plus(percentOf(sheetsGood, auto.finishingWastePct))
    : percentOf(sheetsGood, auto.runWastePct).ceil()
        .plus(percentOf(sheetsGood, auto.finishingWastePct).ceil())
        .plus(auto.setupSheets);
  const sheetsTotal = sheetsGood.plus(wasteSheets);

  // Cutting a bought sheet into press sheets applies only once the owner links
  // the product to a press. Without one the paper price counts per press
  // sheet, so an existing price never moves on its own.
  const masterPaper = machine ? masterSheetPrice(input.paper, auto) : boughtSheetPrice(input.paper, auto);
  const paperSheetPrice = masterPaper ?? dec(auto.paperSheetPrice);
  if (!paperSheetPrice.greaterThan(0)) missing.push("سعر فرخ الورق لسه ما اتحددش.");
  const [boughtW, boughtH] = (input.paper?.sizeCm || "").split("x").map((cm) => Number(cm) * 10).sort((x, y) => x - y);
  if (machine && boughtH && (boughtW < Math.min(auto.sheetW, auto.sheetH) || boughtH < Math.max(auto.sheetW, auto.sheetH)))
    missing.push(`فرخ «${input.paper?.name}» أصغر من فرخ ماكينة «${machine.name}».`);
  const paperCost = paperSheetPrice.times(sheetsTotal);

  // Offset: four plates a side (CMYK) + every started thousand sheets a side.
  const plates = offset ? 4 * input.sides : 0;
  const platesCost = dec(machine?.plateCost).times(plates);
  const run = offset
    ? sheetsTotal.div(1000).ceil().times(dec(machine?.thousandCost)).times(input.sides)
    : dec(auto.clickCost).times(sheetsTotal).times(input.sides);
  if (offset && !dec(machine?.plateCost).greaterThan(0)) missing.push(`سعر الزنك على «${machine?.name}» لسه ما اتحددش.`);
  if (machine && !run.greaterThan(0) && ups) missing.push(`تكلفة الطباعة على «${machine.name}» لسه ما اتحددتش.`);
  const printCost = Decimal.max(
    platesCost.plus(run).plus(shared ? 0 : dec(auto.setupCost)),
    dec(machine?.minCharge),
  );

  const masterFinishing = finishingMasterCost(input.finishing ?? [], sheetsTotal, quantity, input.sides);
  const finishingCost = masterFinishing ?? dec(auto.finishingPerSheet).times(sheetsTotal);

  const directCost = paperCost.plus(printCost).plus(finishingCost);
  const overhead = percentOf(directCost, auto.overheadPct);
  const cost = directCost.plus(overhead);
  const markup = percentOf(cost, auto.markupPct);
  const tax = auto.taxEnabled ? percentOf(cost.plus(markup), 14) : zero;
  const minimum = dec(auto.minPrice);
  // Commercial rounding once, at the end, never below the minimum.
  const step = auto.roundingStep || 1;
  const total = Decimal.max(
    Decimal.max(cost.plus(markup).plus(tax), minimum).toNearest(step, Decimal.ROUND_HALF_UP),
    minimum,
  );
  // A zero (or negative) computed price is "not priced yet", never a
  // sellable price of 0.
  if (!total.greaterThan(0)) missing.push("السعر المحسوب صفر — راجع تكاليف الورق والطباعة والحد الأدنى.");

  return {
    ups,
    sheetsGood: sheetsGood.toNumber(),
    sheetsTotal: sheetsTotal.toNumber(),
    wasteSheets: wasteSheets.toNumber(),
    paperSheetPrice: round2(paperSheetPrice),
    paperFromMaster: masterPaper !== null,
    paperCost: round2(paperCost),
    sheetsPerParent: masterPaper && machine ? sheetsPerParent(input.paper?.sizeCm, auto) : 1,
    printCost: round2(printCost),
    platesCost: round2(platesCost),
    plates,
    finishingCost: round2(finishingCost),
    finishingFromMaster: masterFinishing !== null,
    directCost: round2(directCost),
    overhead: round2(overhead),
    cost: round2(cost),
    markup: round2(markup),
    tax: round2(tax),
    total: round2(total),
    unitPrice: round2(total.div(quantity)),
    missing,
  };
}

/** Worked-example lines in plain Arabic for the dashboard, so the owner
 * sees exactly how the price is formed, step by step. */
export function autoPriceExampleLines(
  settings: AutoPricing,
  input: { quantity: number; sides: 1 | 2; paperName?: string; machine?: Machine },
  result: AutoPriceBreakdown,
): string[] {
  const auto = withMachine(settings, input.machine);
  const egp = (value: number) =>
    `${value.toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 })} جنيه`;
  return [
    `المنتج ${auto.itemW}×${auto.itemH} مم بيتقسم ${result.ups} قطعة في الفرخ ${auto.sheetW}×${auto.sheetH} مم.`,
    `كمية ${input.quantity} ${input.sides === 2 ? "وش وضهر" : "وش واحد"} محتاجة ${round2(result.sheetsGood)} فرخ سليم + ${round2(result.wasteSheets)} هالك وتجهيز = ${round2(result.sheetsTotal)} فرخ${auto.sharedSheet ? " (فرخ مشترك مع شغل تاني)" : ""}.`,
    `الورق${input.paperName ? ` (${input.paperName})` : ""}: ${round2(result.sheetsTotal)} فرخ × ${egp(result.paperSheetPrice)} = ${egp(result.paperCost)}${result.sheetsPerParent > 1 ? ` (الفرخ اللي بتشتريه بيتقص ${result.sheetsPerParent})` : ""}${result.paperFromMaster ? " (من أسعار الورق في الداشبورد)" : " (سعر الفرخ المكتوب هنا — لسه ما اتسعّرش في بيانات الورق)"}.`,
    result.plates
      ? `الطباعة: ${egp(result.printCost)} (${result.plates} زنكات بـ ${egp(result.platesCost)}، والباقي تشغيل الماكينة وتجهيزها).`
      : `الطباعة: ${egp(result.printCost)} (نقرة ${egp(Number(auto.clickCost))} × ${round2(result.sheetsTotal)} فرخ × ${input.sides} وش${auto.sharedSheet ? "" : ` + تجهيز ${egp(Number(auto.setupCost))}`}).`,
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
 * the page, only the groups the engine prices (paper, finishing, sides,
 * quantity) stay in the table and matrixGroupIds says so. The remaining
 * groups are plain additions the page adds from their priceDelta.
 */
/** Above this the page shows «السعر على واتساب» and the server still prices. */
const MAX_TABLE_ROWS = 4096;
type PickedChoice = {
  group: ReturnType<typeof resolveCustomerChoices>[number];
  value: ReturnType<typeof resolveCustomerChoices>[number]["values"][number];
};

/** Price one real choice combination. The server price (priceLine), the
 * public price table and the dashboard preview all call this one function,
 * so the price a customer sees is the price the server confirms. Engine
 * cost comes from the mapped paper/finishing; manual deltas are added only
 * where the mapping is still unpriced. total is null while unpriced.
 * `fallback` supplies quantity/sides for lines without such a choice. */
export function autoPriceForSelection(
  config: PricingSource,
  product: Product,
  picked: PickedChoice[],
  fallback: { quantity?: number; sides?: 1 | 2 } = {},
): { result: AutoPriceBreakdown; delta: number; total: number | null; quantity: number; sides: 1 | 2 } {
  const auto = product.autoPricing;
  const paperById = new Map(config.papers.map((paper) => [paper.id, paper]));
  const finishingById = new Map(config.finishing.map((item) => [item.id, item]));
  const quantity =
    picked.map(({ value }) => value.quantity).find(Boolean) ??
    fallback.quantity ??
    product.quantities[0] ??
    1;
  const sides = (picked.map(({ value }) => value.sides).find(Boolean) ??
    fallback.sides ?? product.sides[0] ?? 1) as 1 | 2;
  const mappedPaperId = picked.map(({ value }) => value.paperId).find(Boolean);
  const paper = paperById.get(mappedPaperId || auto.paperId);
  const finishingIds = [
    ...new Set([...auto.finishingIds, ...picked.flatMap(({ value }) => value.finishingIds)]),
  ];
  const finishing = finishingIds
    .map((id) => finishingById.get(id))
    .filter((item): item is Finishing => Boolean(item));
  const machine = config.machines?.find((item) => item.id === auto.machineId);
  const result = calculateAutoPrice(auto, { quantity, sides, paper, finishing, machine });
  let delta = new Decimal(0);
  let unpriced = false;
  for (const { value } of picked) {
    if (value.sides || value.quantity) continue;
    const paperPriced = value.paperId
      ? masterSheetPrice(paperById.get(value.paperId), withMachine(auto, machine)) !== null
      : false;
    const finishingPriced =
      value.finishingIds.length > 0 &&
      value.finishingIds.every((id) => dec(finishingById.get(id)?.price).greaterThan(0));
    if (paperPriced || finishingPriced) continue;
    if (value.priceDelta === "") { unpriced = true; break; }
    delta = delta.plus(value.priceDelta);
  }
  const total = !result.missing.length && !unpriced ? delta.plus(result.total) : null;
  return {
    result,
    delta: delta.toNumber(),
    total: total?.greaterThan(0) ? round2(total) : null,
    quantity,
    sides,
  };
}

const STANDARD_SIZES: [string, number, number][] = [
  ["A3", 297, 420], ["A4", 210, 297], ["A5", 148, 210], ["A6", 105, 148],
];
const cm = (mm: number) => String(Math.round(mm) / 10);

/** The finished size the price is for, in the words a customer uses: «A5
 * (14.8 × 21 سم)». An automatic price is worked out on its own size; for a
 * written price it is what the owner wrote. Empty while nobody wrote one, and
 * when the customer picks the size as a choice. */
export function pricedSize(
  config: Pick<ShopConfig, "choiceGroups">,
  product: Product,
): string {
  if (product.saleMode !== "detailed" || product.sizeless) return "";
  if (resolveCustomerChoices(config, product).some((group) => /مقاس/.test(group.name))) return "";
  if (product.pricingMode !== "auto") return product.statedSize?.trim() ?? "";
  const { itemW, itemH } = product.autoPricing;
  if (!(itemW > 0) || !(itemH > 0)) return "";
  const [short, long] = [Math.min(itemW, itemH), Math.max(itemW, itemH)];
  const named = STANDARD_SIZES.find(([, w, h]) => w === short && h === long)?.[0];
  const measure = `${cm(itemW)} × ${cm(itemH)} سم`;
  return named ? `${named} (${measure})` : measure;
}

export function autoCombinationPrices(
  config: PricingSource,
  product: Product,
): { entries: AutoCombination[]; matrixGroupIds: string[] } {
  const groups = resolveCustomerChoices(config, product);
  const size = (list: typeof groups) =>
    list.reduce((total, group) => total * Math.max(1, group.values.length), 1);
  const matrixGroups = size(groups) <= 256
    ? groups
    : groups.filter((group) => group.values.some((value) =>
        value.sides || value.quantity || value.paperId || value.finishingIds.length));
  const matrixGroupIds = matrixGroups.map((group) => group.id);
  if (size(matrixGroups) > MAX_TABLE_ROWS) return { entries: [], matrixGroupIds };

  let rows: PickedChoice[][] = [[]];
  for (const group of matrixGroups)
    rows = rows.flatMap((row) => group.values.map((value) => [...row, { group, value }]));

  const entries: AutoCombination[] = [];
  for (const row of rows) {
    const { total } = autoPriceForSelection(config, product, row);
    if (total === null) continue;
    entries.push({
      selections: row.map(({ group, value }) => ({ groupId: group.id, valueId: value.id })),
      price: String(total),
    });
  }
  return { entries, matrixGroupIds };
}

/** Cheapest valid automatic price of a product, or null while unpriced. */
export function autoStartingPrice(
  config: PricingSource,
  product: Product,
): number | null {
  const { entries } = autoCombinationPrices(config, product);
  const prices = entries.map((entry) => Number(entry.price)).filter((price) => price > 0);
  return prices.length ? Math.min(...prices) : null;
}
