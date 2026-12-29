import Decimal from "decimal.js";
import { z } from "zod";
import { plainNumber } from "./number-input";

/**
 * The shop's own records: money received on orders, expenses, materials and
 * roll prices. Nothing here takes a payment. It writes down what already
 * happened, so every amount is entered by a person with the finance
 * permission and worked out again on the server.
 */
export const paymentMethods = {
  cash: "كاش",
  wallet: "محفظة موبايل",
  instapay: "إنستاباي",
  bank: "تحويل بنكي",
} as const;
export type PaymentMethod = keyof typeof paymentMethods;

export const expenseCategories = {
  materials: "ورق وخامات",
  ink: "أحبار وصيانة",
  rent: "إيجار",
  bills: "كهرباء ونت",
  wages: "مرتبات",
  delivery: "نقل وشحن",
  ads: "إعلانات",
  other: "حاجات تانية",
} as const;
export type ExpenseCategory = keyof typeof expenseCategories;

export const materialUnits = ["فرخ", "رزمة", "متر", "كيلو", "لتر", "قطعة", "علبة", "رول"] as const;

const keys = <T extends object>(value: T) => Object.keys(value) as [keyof T & string, ...(keyof T & string)[]];
const amount = z.string().transform(plainNumber)
  .pipe(z.string().regex(/^\d{1,8}(\.\d{1,2})?$/, "اكتب المبلغ بالأرقام."))
  .refine((value) => Number(value) > 0, "المبلغ لازم يكون أكبر من صفر.")
  .transform((value) => new Decimal(value).toString());
const optionalAmount = z.union([z.literal(""), amount]);
const quantity = z.string().transform(plainNumber)
  .pipe(z.string().regex(/^\d{1,7}(\.\d{1,3})?$/, "اكتب الكمية بالأرقام."))
  .transform((value) => new Decimal(value).toString());
const day = z.iso.date();
const note = z.string().trim().max(200).default("");
const name = z.string().trim().min(1, "اكتب الاسم.").max(80);

const voided = z.object({ by: z.string(), at: z.string() });
const trace = { by: z.string(), at: z.string(), voided: voided.optional() };

export type Trace = { by: string; at: string; voided?: z.infer<typeof voided> };
export type Payment = Trace & {
  id: string; kind: "in" | "refund"; amount: string; method: PaymentMethod; day: string; note: string;
  /** The whole rest, recorded when staff confirmed a transfer receipt. */
  verified?: true;
};
export type Expense = Trace & {
  id: string; category: ExpenseCategory; amount: string; day: string; note: string;
  /** Set when the expense came from buying a material. */
  materialId?: string;
};
export type StockMove = Trace & {
  id: string; kind: "buy" | "use" | "count"; quantity: string; day: string; note: string;
  /** Total paid for a purchase. Blank means it was not recorded, never zero. */
  cost: string; expenseId?: string;
};
export type Material = { id: string; name: string; unit: string; minimum: string; hidden?: true; moves: StockMove[] };
export type RollRate = {
  id: string; name: string; rollWidth: number;
  /** Per square metre of roll, waste included. Blank means not entered yet. */
  materialCost: string; printCost: string; pricePerMeter: string; minimum: string; margin: number;
};

const stored = z.object({
  payments: z.array(z.object({
    id: z.uuid(), kind: z.enum(["in", "refund"]), amount: z.string(), method: z.enum(keys(paymentMethods)), day, note: z.string(), ...trace,
  })),
  expenses: z.array(z.object({
    id: z.uuid(), category: z.enum(keys(expenseCategories)), amount: z.string(), day, note: z.string(), ...trace,
  })),
  materials: z.array(z.object({
    id: z.uuid(), name: z.string(), unit: z.string(), minimum: z.string(),
    moves: z.array(z.object({ id: z.uuid(), kind: z.enum(["buy", "use", "count"]), quantity: z.string(), day, cost: z.string(), ...trace })),
  })),
  rollRates: z.array(z.object({ id: z.uuid(), name: z.string(), rollWidth: z.number() })),
});
export const storedPayments = stored.shape.payments;
export const storedExpenses = stored.shape.expenses;
export const storedMaterials = stored.shape.materials;
export const storedRollRates = stored.shape.rollRates;

/** Every record carries an id made on the screen, so a retry after a cut
 * connection can never write the same money twice. */
export const bookEntry = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("payment.add"), id: z.uuid(), orderId: z.uuid(), kind: z.enum(["in", "refund"]),
    amount, method: z.enum(keys(paymentMethods)), day, note,
  }),
  z.strictObject({ action: z.literal("payment.void"), id: z.uuid(), orderId: z.uuid() }),
  z.strictObject({ action: z.literal("expense.add"), id: z.uuid(), category: z.enum(keys(expenseCategories)), amount, day, note }),
  z.strictObject({ action: z.literal("expense.void"), id: z.uuid() }),
  z.strictObject({ action: z.literal("material.save"), id: z.uuid(), name, unit: z.enum(materialUnits), minimum: quantity, hidden: z.boolean().default(false) }),
  z.strictObject({
    action: z.literal("stock.add"), id: z.uuid(), materialId: z.uuid(), kind: z.enum(["buy", "use", "count"]), quantity,
    cost: optionalAmount.default(""), expense: z.boolean().default(false), day, note,
  }),
  z.strictObject({ action: z.literal("stock.void"), id: z.uuid(), materialId: z.uuid() }),
  z.strictObject({
    action: z.literal("roll.save"), id: z.uuid(), name, rollWidth: z.number().min(10).max(600),
    materialCost: optionalAmount, printCost: optionalAmount, pricePerMeter: optionalAmount, minimum: optionalAmount,
    margin: z.number().min(0).max(1000),
  }),
  z.strictObject({ action: z.literal("roll.delete"), id: z.uuid() }),
]);
export type BookEntry = z.input<typeof bookEntry>;

/* ---------- Money on an order ---------- */
type MoneyOrder = { total: string; status: string; paymentVerified: boolean; paymentReversed?: boolean; payments?: Payment[] };
const zero = () => new Decimal(0);
export const live = <T extends { voided?: unknown }>(rows: T[] | undefined) => (rows ?? []).filter((row) => !row.voided);

export function orderMoney(order: MoneyOrder) {
  const rows = live(order.payments);
  // Orders confirmed before payments were recorded carry only a yes or no.
  const confirmed = order.paymentVerified && !order.paymentReversed && !rows.some((row) => row.verified);
  const paid = rows
    .filter((row) => !(row.verified && order.paymentReversed))
    .reduce((sum, row) => row.kind === "in" ? sum.plus(row.amount) : sum.minus(row.amount),
      confirmed ? new Decimal(order.total) : zero());
  const cancelled = order.status === "cancelled";
  const rest = cancelled ? zero() : Decimal.max(0, new Decimal(order.total).minus(paid));
  return {
    paid: paid.toString(),
    rest: rest.toString(),
    /** Money still held for a cancelled order: it goes back to the customer. */
    owed: cancelled ? Decimal.max(0, paid).toString() : "0",
    state: cancelled ? (paid.gt(0) ? "owed" : "cancelled") : paid.lte(0) ? "none" : rest.gt(0) ? "part" : "full",
  } as const;
}
export type OrderMoney = ReturnType<typeof orderMoney>;

/* ---------- The month ---------- */
const cairoDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Cairo" });
export const shopDay = (date: string | Date = new Date()) => cairoDay.format(new Date(date));
/** «Valid until» includes its own day. */
export const dayPassed = (day: string | undefined, today = shopDay()) => !!day && day < today;
export const monthOf = (value: string) => value.slice(0, 7);

type MonthOrder = MoneyOrder & {
  number: string; shipping: string;
  history: { status: string; date: string }[];
  lines: { price: string; cost: string; productName: string; snapshot?: unknown }[];
};
/** A line whose cost nobody entered. The price engine then falls back to the
 * price itself or to zero, and either would lie about the profit. */
export function costMissing(line: MonthOrder["lines"][number]) {
  const cost = new Decimal(line.cost || 0);
  if (cost.lte(0)) return true;
  const combination = (line.snapshot as { combination?: { cost?: string } } | undefined)?.combination;
  return !!combination && !combination.cost;
}

export function monthBooks(orders: MonthOrder[], expenses: Expense[]) {
  const months = new Map<string, {
    received: Decimal; returned: Decimal; spent: Decimal; byCategory: Map<string, Decimal>;
    delivered: number; sales: Decimal; cost: Decimal; missing: string[];
  }>();
  const at = (month: string) => {
    let row = months.get(month);
    if (!row) months.set(month, row = {
      received: zero(), returned: zero(), spent: zero(), byCategory: new Map(), delivered: 0, sales: zero(), cost: zero(), missing: [],
    });
    return row;
  };
  for (const order of orders) {
    for (const payment of live(order.payments)) {
      if (payment.verified && order.paymentReversed) continue;
      const row = at(monthOf(payment.day));
      if (payment.kind === "in") row.received = row.received.plus(payment.amount);
      else row.returned = row.returned.plus(payment.amount);
    }
    const delivered = order.status === "delivered" && !order.paymentReversed
      ? order.history.findLast((step) => step.status === "delivered") : undefined;
    if (!delivered) continue;
    const row = at(monthOf(shopDay(delivered.date)));
    row.delivered++;
    row.sales = row.sales.plus(order.total).minus(order.shipping);
    if (order.lines.some(costMissing)) row.missing.push(order.number);
    row.cost = order.lines.reduce((sum, line) => costMissing(line) ? sum : sum.plus(line.cost), row.cost);
  }
  for (const expense of live(expenses)) {
    const row = at(monthOf(expense.day));
    row.spent = row.spent.plus(expense.amount);
    row.byCategory.set(expense.category, (row.byCategory.get(expense.category) ?? zero()).plus(expense.amount));
  }
  return [...months].sort(([a], [b]) => b.localeCompare(a)).map(([month, row]) => ({
    month,
    received: row.received.toString(), returned: row.returned.toString(), spent: row.spent.toString(),
    left: row.received.minus(row.returned).minus(row.spent).toString(),
    byCategory: [...row.byCategory].sort((a, b) => b[1].cmp(a[1])).map(([category, value]) => ({ category: category as ExpenseCategory, amount: value.toString() })),
    delivered: row.delivered, sales: row.sales.toString(),
    // One order without a cost is enough to make the total profit a guess.
    profit: row.missing.length ? null : row.sales.minus(row.cost).toString(),
    missing: row.missing,
  }));
}
export type Month = ReturnType<typeof monthBooks>[number];

/* ---------- Materials ---------- */
export function materialState(material: Pick<Material, "moves" | "minimum">) {
  let balance = zero();
  let bought = zero();
  let paid = zero();
  // A count covers everything dated before it, whenever it was typed in.
  for (const move of live(material.moves).sort((a, b) => a.day.localeCompare(b.day))) {
    if (move.kind === "count") balance = new Decimal(move.quantity);
    else balance = move.kind === "buy" ? balance.plus(move.quantity) : balance.minus(move.quantity);
    if (move.kind === "buy" && move.cost) {
      bought = bought.plus(move.quantity);
      paid = paid.plus(move.cost);
    }
  }
  return {
    balance: balance.toString(),
    low: new Decimal(material.minimum || 0).gt(0) && balance.lte(material.minimum),
    unitCost: bought.gt(0) ? paid.div(bought).toDecimalPlaces(2).toString() : null,
  };
}

/* ---------- Banner, vinyl and DTF by the metre ---------- */
export type RollJob = { width: number; height: number; copies: number; gap: number };
/** Places the copies on the roll both ways and keeps the shorter length.
 * Sizes are in centimetres. Null means the piece is wider than the roll. */
export function rollLayout(rollWidth: number, job: RollJob) {
  if (![rollWidth, job.width, job.height, job.copies].every((value) => value > 0) || job.gap < 0) return null;
  const place = (across: number, along: number, turned: boolean) => {
    const perRow = Math.floor(new Decimal(rollWidth).plus(job.gap).div(new Decimal(across).plus(job.gap)).toNumber());
    if (perRow < 1) return null;
    const rows = Math.ceil(job.copies / perRow);
    const length = new Decimal(rows).times(along).plus(new Decimal(rows - 1).times(job.gap)).div(100);
    return { perRow, rows, turned, length: length.toDecimalPlaces(3).toNumber() };
  };
  const options = [place(job.width, job.height, false), place(job.height, job.width, true)].filter((item) => item !== null);
  if (!options.length) return null;
  const best = options.reduce((a, b) => b.length < a.length ? b : a);
  const used = new Decimal(best.length).times(rollWidth).div(100);
  const printed = new Decimal(job.width).times(job.height).times(job.copies).div(10000);
  return {
    ...best,
    used: used.toDecimalPlaces(3).toString(),
    printed: printed.toDecimalPlaces(3).toString(),
    waste: used.gt(0) ? used.minus(printed).div(used).times(100).toDecimalPlaces(0).toNumber() : 0,
  };
}
export function rollPrice(rate: RollRate, job: RollJob) {
  const layout = rollLayout(rate.rollWidth, job);
  if (!layout) return null;
  const knownCost = !!rate.materialCost && !!rate.printCost;
  const cost = knownCost
    ? new Decimal(rate.materialCost).times(layout.used).plus(new Decimal(rate.printCost).times(layout.printed)) : null;
  // A price the owner wrote for the metre wins; otherwise cost plus margin.
  const base = rate.pricePerMeter ? new Decimal(rate.pricePerMeter).times(layout.printed)
    : cost ? cost.times(new Decimal(100).plus(rate.margin)).div(100) : null;
  const price = base && Decimal.max(base, rate.minimum || 0).toDecimalPlaces(0, Decimal.ROUND_CEIL);
  return {
    layout,
    cost: cost?.toDecimalPlaces(2).toString() ?? null,
    price: price?.toString() ?? null,
    atMinimum: !!base && !!rate.minimum && base.lt(rate.minimum),
    each: price ? price.div(job.copies).toDecimalPlaces(2).toString() : null,
    profit: price && cost ? price.minus(cost).toDecimalPlaces(2).toString() : null,
  };
}
