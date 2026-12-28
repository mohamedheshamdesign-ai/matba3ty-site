import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const host = vi.hoisted(() => ({ state: {} as Record<string, unknown>, prelaunch: false, staging: false }));
vi.mock("../src/lib/storage", async (original) => ({
  ...(await original<object>()),
  isDemo: () => true,
  mutate: async (operation: (state: unknown) => unknown) => {
    const next = structuredClone(host.state);
    const result = await operation(next);
    host.state = next;
    return result;
  },
}));
vi.mock("../src/lib/prelaunch", async (original) => ({ ...(await original<object>()), isPrelaunch: () => host.prelaunch }));
vi.mock("../src/lib/staging", async (original) => ({ ...(await original<object>()), isStaging: () => host.staging }));

import { orderView } from "../src/lib/admin";
import { costMissing, materialState, monthBooks, orderMoney, rollLayout, rollPrice, shopDay, type Material, type Payment, type RollRate } from "../src/lib/books";
import { saveBookEntry, verifiedPayment } from "../src/lib/books-server";
import { publicOrder } from "../src/lib/orders";
import type { Staff } from "../src/lib/schema";
import type { Order, State } from "../src/lib/storage";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const today = shopDay();
const owner: Staff = { id: uuid(900), name: "Fictional owner", role: "owner", permissions: [], active: true };
const seller: Staff = { ...owner, id: uuid(901), role: "sales", permissions: ["orders"] };
const order = (more: Partial<Order> = {}): Order => ({
  id: uuid(1), number: "MT-FAKE1", tokenHash: "", sessionHash: "", idempotencyKey: "",
  customer: { name: "Fictional person", phone: "01000000000", email: "", address: "Fictional street 1" },
  lines: [{ productName: "Cards", options: "", quantity: 100, price: "900", unitPrice: "9", cost: "400", profit: "500", snapshot: {},
    input: { productId: "cards", sizeId: "card", paperId: "p", sides: 1, finishingIds: [], quantity: 100 } }],
  subtotal: "900", shipping: "100", shippingName: "Cairo", discount: "0", total: "1000", payment: "whatsapp", paymentVerified: false,
  status: "new", createdAt: "2026-12-01T10:00:00.000Z", history: [], ...more,
} as unknown as Order);
const state = () => host.state as unknown as State;
const pay = (n: number, amount: string, more: object = {}) => saveBookEntry(owner, {
  action: "payment.add", id: uuid(n), orderId: uuid(1), kind: "in", amount, method: "cash", day: today, note: "", ...more,
});
beforeEach(() => {
  host.prelaunch = host.staging = false;
  host.state = { orders: [order()], staff: [owner, seller], audit: [], uploads: [] };
});

describe("money on an order", () => {
  it("adds a deposit and the rest, and says what is left each time", async () => {
    await pay(10, "٢٥٠");
    expect(orderMoney(state().orders[0])).toMatchObject({ paid: "250", rest: "750", state: "part" });
    await pay(11, "750", { method: "instapay" });
    expect(orderMoney(state().orders[0])).toMatchObject({ paid: "1000", rest: "0", state: "full" });
    expect(state().audit.map((item) => item.action)).toEqual(["books.payment.add", "books.payment.add"]);
  });
  it("writes a repeated request once", async () => {
    await pay(10, "250"); await pay(10, "250");
    expect(state().orders[0].payments).toHaveLength(1);
  });
  it("refuses more than the rest, a future day, zero and a bad amount", async () => {
    await expect(pay(10, "1000.5")).rejects.toMatchObject({ status: 400 });
    await expect(pay(10, "100", { day: "2099-01-01" })).rejects.toMatchObject({ status: 400 });
    for (const amount of ["0", "-5", "12.345", "abc", ""]) await expect(pay(10, amount)).rejects.toThrow();
    expect(state().orders[0].payments ?? []).toEqual([]);
  });
  it("returns money only up to what was paid, and keeps a cancelled payment in the record", async () => {
    await pay(10, "400");
    await expect(pay(11, "500", { kind: "refund" })).rejects.toMatchObject({ status: 400 });
    await pay(11, "150", { kind: "refund" });
    expect(orderMoney(state().orders[0])).toMatchObject({ paid: "250", rest: "750" });
    // Cancelling the first payment would leave a refund of money never received.
    await expect(saveBookEntry(owner, { action: "payment.void", id: uuid(10), orderId: uuid(1) })).rejects.toMatchObject({ status: 400 });
    await saveBookEntry(owner, { action: "payment.void", id: uuid(11), orderId: uuid(1) });
    await saveBookEntry(owner, { action: "payment.void", id: uuid(10), orderId: uuid(1) });
    expect(orderMoney(state().orders[0])).toMatchObject({ paid: "0", rest: "1000", state: "none" });
    expect(state().orders[0].payments).toHaveLength(2);
  });
  it("a cancelled order owes the customer what they paid and takes nothing new", async () => {
    await pay(10, "400");
    state().orders[0].status = "cancelled";
    expect(orderMoney(state().orders[0])).toMatchObject({ rest: "0", owed: "400", state: "owed" });
    await expect(pay(11, "100")).rejects.toMatchObject({ status: 400 });
    await pay(12, "400", { kind: "refund" });
    expect(orderMoney(state().orders[0]).state).toBe("cancelled");
  });
  it("counts a transfer confirmed before payments existed, and a new one only once", () => {
    expect(orderMoney(order({ paymentVerified: true }))).toMatchObject({ paid: "1000", state: "full" });
    const partly: Payment = { id: uuid(10), kind: "in", amount: "1000", method: "cash", day: today, note: "", by: "x", at: "" };
    for (const before of [[], [partly]]) {
      const current = order({ payments: [...before] });
      const row = verifiedPayment(current, uuid(20), "x");
      expect(orderMoney({ ...current, paymentVerified: true, payments: [...before, row] })).toMatchObject({ paid: "1000", rest: "0" });
    }
    expect(orderMoney(order({ paymentVerified: true, paymentReversed: true })).paid).toBe("0");
  });
  it("is for the finance permission only, and not for review orders or the test copy", async () => {
    const entry = { action: "payment.add", id: uuid(10), orderId: uuid(1), kind: "in", amount: "5", method: "cash", day: today };
    await expect(saveBookEntry(seller, entry)).rejects.toMatchObject({ status: 403 });
    host.staging = true;
    await expect(saveBookEntry(owner, entry)).rejects.toMatchObject({ status: 403 });
    host.staging = false;
    state().orders[0].prelaunch = true;
    await expect(saveBookEntry(owner, entry)).rejects.toMatchObject({ status: 403 });
  });
  it("shows staff what is left, and never shows customers or sales the payment list", async () => {
    await pay(10, "250", { note: "private note" });
    const [current] = state().orders;
    expect(orderView(current, false, true)).toMatchObject({ money: { rest: "750" }, payments: undefined });
    expect(orderView(current, true, false).payments).toHaveLength(1);
    expect(JSON.stringify(publicOrder(current))).not.toMatch(/private note|"payments"|"money"/);
  });
});

describe("the month", () => {
  const delivered = (more: Partial<Order> = {}) => order({ status: "delivered", history: [{ status: "delivered", date: "2026-11-30T22:30:00.000Z" }], ...more });
  const expense = (n: number, amount: string, day: string) => ({ id: uuid(n), category: "rent" as const, amount, day, note: "", by: "x", at: "" });
  it("keeps cash apart from profit and uses the Cairo day", () => {
    const paid = delivered({ payments: [
      { id: uuid(10), kind: "in", amount: "1000", method: "cash", day: "2026-12-02", note: "", by: "x", at: "" },
      { id: uuid(11), kind: "refund", amount: "100", method: "cash", day: "2026-12-03", note: "", by: "x", at: "" }] });
    const [december] = monthBooks([paid], [expense(30, "300", "2026-12-05"), { ...expense(31, "999", "2026-12-05"), voided: { by: "x", at: "" } }]);
    // 22:30 UTC on 30 November is already December in Cairo.
    expect(december).toMatchObject({ month: "2026-12", received: "1000", returned: "100", spent: "300", left: "600", delivered: 1, sales: "900", profit: "500", missing: [] });
  });
  it("hides the profit when one cost was never entered", () => {
    const line = { ...order().lines[0], cost: "900", snapshot: { combination: { price: "900", cost: "" } } } as Order["lines"][number];
    expect(costMissing(line)).toBe(true);
    expect(costMissing({ ...line, cost: "0", snapshot: {} })).toBe(true);
    expect(monthBooks([delivered(), delivered({ number: "MT-FAKE2", lines: [line] })], [])[0]).toMatchObject({ sales: "1800", profit: null, missing: ["MT-FAKE2"] });
  });
});

describe("expenses and materials", () => {
  const save = (entry: object) => saveBookEntry(owner, entry);
  const material = () => state().materials![0];
  const move = (n: number, kind: string, quantity: string, more: object = {}) =>
    save({ action: "stock.add", id: uuid(n), materialId: uuid(50), kind, quantity, day: today, ...more });
  beforeEach(() => save({ action: "material.save", id: uuid(50), name: "Fictional coated 300", unit: "فرخ", minimum: "20" }));
  it("records an expense once and can take it back", async () => {
    const entry = { action: "expense.add", id: uuid(40), category: "rent", amount: "3,000", day: today };
    await save(entry); await save(entry);
    expect(state().expenses).toMatchObject([{ amount: "3000" }]);
    await save({ action: "expense.void", id: uuid(40) });
    expect(state().expenses![0].voided).toBeTruthy();
  });
  it("buys, uses and counts, and warns when little is left", async () => {
    await move(51, "count", "100");
    await move(52, "buy", "100", { cost: "500", expense: true });
    await move(53, "buy", "50");
    await move(54, "use", "235");
    // A purchase without a price does not pull the average down to a false cost.
    expect(materialState(material())).toEqual({ balance: "15", low: true, unitCost: "5" });
    expect(state().expenses).toMatchObject([{ category: "materials", amount: "500", materialId: uuid(50) }]);
    await expect(move(55, "use", "16")).rejects.toMatchObject({ status: 400 });
    expect(material().moves).toHaveLength(4);
  });
  it("cancels a purchase with its expense, never one without the other", async () => {
    await move(52, "buy", "100", { cost: "500", expense: true });
    await expect(save({ action: "expense.void", id: uuid(52) })).rejects.toMatchObject({ status: 400 });
    await save({ action: "stock.void", id: uuid(52), materialId: uuid(50) });
    expect(materialState(material()).balance).toBe("0");
    expect(state().expenses![0].voided).toBeTruthy();
  });
  it("a count today outranks a purchase typed later for an earlier day", () => {
    const row = (kind: "buy" | "count", quantity: string, day: string) => ({ id: uuid(1), kind, quantity, day, cost: "", note: "", by: "", at: "" });
    expect(materialState({ minimum: "0", moves: [row("count", "10", "2026-12-20"), row("buy", "5", "2026-12-01")] } as Material).balance).toBe("10");
  });
  it("keeps the unit once a material has movements, and refuses the same name twice", async () => {
    await move(51, "count", "100");
    await expect(save({ action: "material.save", id: uuid(50), name: "Fictional coated 300", unit: "متر", minimum: "0" })).rejects.toMatchObject({ status: 400 });
    await expect(save({ action: "material.save", id: uuid(60), name: "Fictional coated 300", unit: "فرخ", minimum: "0" })).rejects.toMatchObject({ status: 409 });
  });
});

describe("work priced by the metre", () => {
  const rate: RollRate = { id: uuid(1), name: "Fictional banner", rollWidth: 160, materialCost: "50", printCost: "20", pricePerMeter: "", minimum: "", margin: 100 };
  it("turns the piece when that uses less of the roll", () => {
    expect(rollLayout(160, { width: 100, height: 70, copies: 2, gap: 0 })).toMatchObject({ perRow: 2, turned: true, length: 1 });
    expect(rollLayout(160, { width: 50, height: 20, copies: 3, gap: 0 })).toMatchObject({ perRow: 3, length: 0.2 });
    // Three pieces of 50 with 5 cm between them fill the width exactly.
    expect(rollLayout(160, { width: 50, height: 50, copies: 3, gap: 5 })).toMatchObject({ perRow: 3 });
    expect(rollLayout(160, { width: 200, height: 170, copies: 1, gap: 0 })).toBeNull();
  });
  it("charges material for the roll used and printing for the print", () => {
    // 0.7 m of a 1.6 m roll is 1.12 m² at 50, and 0.7 m² printed at 20: 56 + 14, doubled.
    expect(rollPrice(rate, { width: 100, height: 70, copies: 1, gap: 0 })).toMatchObject({ cost: "70", price: "140" });
    expect(rollPrice({ ...rate, pricePerMeter: "120", minimum: "150" }, { width: 100, height: 100, copies: 1, gap: 0 })).toMatchObject({ price: "150", atMinimum: true, profit: "50" });
  });
  it("says a price or cost is missing instead of guessing", () => {
    expect(rollPrice({ ...rate, printCost: "" }, { width: 50, height: 50, copies: 1, gap: 0 })).toMatchObject({ cost: null, price: null, profit: null });
    expect(rollPrice({ ...rate, printCost: "", pricePerMeter: "100" }, { width: 100, height: 100, copies: 1, gap: 0 })).toMatchObject({ price: "100", cost: null, profit: null });
  });
});

it("a backup carries the books and refuses broken money", () => {
  const source = readFileSync("src/lib/backup.ts", "utf8");
  for (const name of ["storedPayments", "storedExpenses", "storedMaterials", "storedRollRates"]) expect(source).toContain(`${name}.optional()`);
});
