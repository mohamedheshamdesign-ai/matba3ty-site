import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { orderView, report } from "../src/lib/admin";
import { shopBackup, checkBackup } from "../src/lib/backup";
import { monthBooks, orderMoney } from "../src/lib/books";
import { transition, publicOrder } from "../src/lib/orders";
import { reviewOnly } from "../src/lib/prelaunch";
import { decideQuote, offerQuote, requestQuote, withdrawQuote } from "../src/lib/quotations";
import { digest } from "../src/lib/security";
import type { Staff } from "../src/lib/schema";
import { demoConfig } from "../src/lib/seed";
import { createStaffOrder, createStaffQuote, freshPrivateCode } from "../src/lib/staff-orders";
import type { State } from "../src/lib/storage";
import { trackedOrder } from "../src/lib/tracking";

const agent: Staff = { id: randomUUID(), name: "Demo sales", active: true, permissions: ["orders"], role: "sales" };
const desk = digest("staff browser"), buyer = digest("fake buyer");
const today = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);

function shop(): State {
  const config = structuredClone(demoConfig);
  // As the public shop runs today: prices not final and nothing sold directly.
  config.settings.pricesVerified = false;
  config.shipping.forEach((zone) => { zone.enabled = false; });
  config.settings.quoteRequestsEnabled = true;
  return { config, staff: [{ ...agent, role: "owner" }], orders: [], uploads: [], audit: [], priceHistory: [], quotations: [], whatsappLeads: [] };
}
const base = {
  customer: { name: "عميل تجريبي", phone: "01000000000", address: "عنوان تجريبي رقم 12، الدور التالت" },
  governorate: "الجيزة", delivery: "shop" as const, design: "waiting" as const,
};
/** A quote for something the catalogue cannot price: 458 flyers of 12.3 × 22.1 cm and a free-text sign. */
function accepted(state: State, amounts?: string[], total = "1350") {
  const quote = requestQuote(state, {
    key: randomUUID(), name: "عميل تجريبي", phone: "01000000000", destination: "الجيزة",
    items: [
      { product: "flyers", quantity: 458, width: 123, height: 221, notes: "ورق أصفر", files: [] },
      { product: "", quantity: 2, notes: "يافطة قماش للمعرض", files: [] },
    ],
  }, buyer);
  offerQuote(state, { number: quote.number, version: 1, message: "بنود تجريبية", total, amounts }, agent.name);
  decideQuote(state, { number: quote.number, version: 2, decision: "accepted" }, buyer);
  return quote.number;
}
const lines = (first: string, second: string) => [
  { product: "", title: "", options: "", quantity: 1, price: first }, { product: "", title: "", options: "", quantity: 1, price: second },
];

for (const live of [false, true]) describe(live ? "on the public shop" : "in the local demo", () => {
  beforeEach(() => { if (live) vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "true"); });
  afterEach(() => vi.unstubAllEnvs());

  it("turns an accepted quote into a real order at the accepted price", () => {
    const state = shop();
    const number = accepted(state, ["900", "400", "50"]);
    const input = { ...base, key: randomUUID(), quote: { number, version: 3 }, delivery: "paid", shipping: "50.00", deposit: "٥٠٠", due: today, lines: lines("900", "400.0") };
    const made = createStaffOrder(state, input, desk, agent);
    const order = state.orders[0];
    expect(order).toMatchObject({
      number: made.number, total: "1350", subtotal: "1300", shipping: "50", deposit: "500", delivery: "paid", design: "waiting", typedPrice: true,
      shippingName: "الجيزة", sourceQuote: { number, version: 3 }, salesAgent: "Demo sales", status: "new", payment: "whatsapp", job: { due: today },
    });
    // The customer's own size, words and quantity travel with the order.
    expect(order.lines[0]).toMatchObject({ quantity: 458, price: "900" });
    expect(order.lines[0].options).toContain("12.3 × 22.1 سم");
    expect(order.lines[1]).toMatchObject({ productName: "طلب مخصص", quantity: 2, price: "400" });
    expect(order.lines[1].options).toContain("يافطة قماش");
    expect(state.quotations![0].orderNumber).toBe(order.number);
    expect(reviewOnly(order)).toBe(false);
    expect(state.audit.map((entry) => entry.action)).toEqual(expect.arrayContaining(["quotation.converted", "order.recorded"]));
    // The same press after a cut connection, then a second person.
    expect(createStaffOrder(state, input, desk, agent)).toEqual({ id: order.id, number: order.number, total: "1350", existing: true });
    expect(() => createStaffOrder(state, input, desk, { ...agent, id: randomUUID() })).toThrow();
    expect(() => createStaffOrder(state, { ...input, key: randomUUID() }, desk, agent)).toThrow(/قبل كده/);
    expect(state.orders).toHaveLength(1);
    expect(checkBackup(JSON.parse(JSON.stringify(shopBackup({ ...state, staff: [] }))))).toMatchObject({ orders: 1, quotations: 1 });
  });

  it("refuses any amount the customer did not accept", () => {
    const state = shop();
    const number = accepted(state);
    const input = { ...base, key: randomUUID(), quote: { number, version: 3 }, lines: lines("900", "400") };
    expect(() => createStaffOrder(state, input, desk, agent)).toThrow(/وافق عليه/);
    expect(() => createStaffOrder(state, { ...input, lines: [input.lines[0]] }, desk, agent)).toThrow();
    expect(() => createStaffOrder(state, { ...input, quote: { number, version: 2 }, lines: lines("900", "450") }, desk, agent)).toThrow();
    expect(() => createStaffOrder(state, { ...input, lines: lines("900", "450"), deposit: "1351" }, desk, agent)).toThrow(/العربون/);
    expect(() => createStaffOrder(state, { ...input, lines: lines("900", "450"), customer: { ...base.customer, address: "الجيزة" } }, desk, agent)).toThrow(/عنوان/);
    expect(state.orders).toHaveLength(0);
    expect(createStaffOrder(state, { ...input, lines: lines("900", "450"), delivery: "pickup", customer: { ...base.customer, address: "" } }, desk, agent).total).toBe("1350");
  });

  it("writes down an offer the customer pressed, even after it ended", () => {
    const state = shop(), options = Array.from({ length: 12 }, (_, index) => `منتج ${index + 1}: 1000 قطعة، ${"نوع الورق: كوشيه 300 جرام، ".repeat(4)}`).join(" · ");
    expect(options.length).toBeGreaterThan(1000);
    createStaffOrder(state, { ...base, key: randomUUID(), delivery: "courier", lines: [
      { product: "offer-gone", title: "عرض التوفير", options, quantity: 1, price: "2200" }] }, desk, agent);
    expect(state.orders[0].lines[0]).toMatchObject({ productName: "عرض التوفير", quantity: 1, price: "2200" });
    expect(state.orders[0].lines[0].options).toContain("منتج 12: 1000 قطعة");
  });

  it("writes down an order for anything at any price", () => {
    const state = shop();
    createStaffOrder(state, { ...base, key: randomUUID(), delivery: "courier", lines: [
      { product: "business-cards", title: "", options: "ورق فاخر", quantity: 137, price: "٦٦٦٫٥" },
      { product: "", title: "نحت على الخشب", options: "", quantity: 1, price: "250" },
    ] }, desk, agent);
    const order = state.orders[0];
    expect(order).toMatchObject({ total: "916.5", shipping: "0", typedPrice: true });
    expect(order.lines.map((line) => line.input.productId)).toEqual(["business-cards", "custom"]);
    for (const [part, bad] of Object.entries({
      product: { lines: [{ product: "no-such-thing", quantity: 1, price: "5" }] },
      name: { lines: [{ title: "", quantity: 1, price: "5" }] },
      price: { lines: [{ title: "بند", quantity: 1, price: "-5" }] },
      freight: { delivery: "courier", shipping: "40", lines: [{ title: "بند", quantity: 1, price: "5" }] },
      phone: { customer: { ...base.customer, phone: "123" }, lines: [{ title: "بند", quantity: 1, price: "5" }] },
    })) expect(() => createStaffOrder(state, { ...base, key: randomUUID(), ...bad }, desk, agent), part).toThrow();
    expect(state.orders).toHaveLength(1);
  });

  it("goes through every stage, and the money page keeps the deposit and the rest", () => {
    const state = shop();
    const made = createStaffOrder(state, { ...base, key: randomUUID(), deposit: "300", lines: [{ title: "ستيكر", quantity: 50, price: "1000" }] }, desk, agent);
    const order = state.orders[0];
    transition(order, "design_review");
    expect(() => transition(order, "approved")).toThrow();
    order.proof = { id: randomUUID(), sentAt: new Date().toISOString(), approvedAt: new Date().toISOString() };
    transition(order, "approved"); transition(order, "production");
    order.job!.checked = true;
    transition(order, "ready"); transition(order, "shipped"); transition(order, "delivered");
    order.payments = [{ id: randomUUID(), kind: "in", amount: "300", method: "cash", day: today, note: "", by: "x", at: "x" }];
    expect(orderMoney(order)).toMatchObject({ paid: "300", rest: "700" });
    // Nobody entered its cost, so the profit is unknown, not 100%.
    expect(monthBooks([order], []).find((month) => month.delivered)).toMatchObject({ sales: "1000", profit: null, missing: [order.number] });
    expect(report({ orders: [order] }).products[0]).toMatchObject({ name: "ستيكر", value: "1000" });
    expect(orderView(order, true, true)).toMatchObject({ typedPrice: true, deposit: "300", delivery: "shop" });
    expect(trackedOrder(state, { number: order.number, token: made.token! }, "someone")).toBe(order);
  });

  it("lets the customer collect the order without it ever going out", () => {
    const state = shop();
    createStaffOrder(state, { ...base, key: randomUUID(), delivery: "pickup", lines: [{ title: "ستيكر", quantity: 50, price: "100" }] }, desk, agent);
    const order = state.orders[0];
    order.status = "ready";
    expect(() => transition(order, "shipped")).toThrow();
    transition(order, "delivered");
    expect(publicOrder(order)).toMatchObject({ status: "delivered", delivery: "pickup" });
  });

  it("opens a quote or an order from a WhatsApp press, once", () => {
    const state = shop();
    const at = new Date().toISOString();
    state.whatsappLeads = ["a", "b"].map(() => ({ id: randomUUID(), createdAt: at, status: "new" as const, origin: "product", productName: "فلاير" }));
    const [first, second] = state.whatsappLeads;
    createStaffOrder(state, { ...base, key: randomUUID(), leadId: first.id, lines: [{ title: "فلاير", quantity: 100, price: "310" }] }, desk, agent);
    expect(first).toMatchObject({ status: "converted", orderNumber: state.orders[0].number });
    expect(state.orders[0].leadId).toBe(first.id);
    expect(() => createStaffOrder(state, { ...base, key: randomUUID(), leadId: first.id, lines: [{ title: "فلاير", quantity: 100, price: "310" }] }, desk, agent)).toThrow();
    const request = { key: randomUUID(), leadId: second.id, customer: { name: "عميل تجريبي", phone: "+20 100 000 0000" }, governorate: "القاهرة", total: "310", lines: [{ title: "فلاير", options: "A5", quantity: 100 }] };
    const { number } = createStaffQuote(state, request, agent);
    expect(createStaffQuote(state, request, agent)).toEqual({ number, existing: true });
    expect(second).toMatchObject({ status: "following", quoteNumber: number });
    expect(state.quotations![0]).toMatchObject({ status: "pending", phone: "01000000000", draft: { total: "310" } });
    // The customer opens it with a link staff made, and its order closes the follow-up.
    offerQuote(state, { number, version: 1, draftVersion: 1, message: "شروط تجريبية", total: "310" }, agent.name);
    const { token } = freshPrivateCode(state, { kind: "quote", number }, agent);
    decideQuote(state, { number, token, version: 2, decision: "accepted" }, "someone else");
    createStaffOrder(state, { ...base, key: randomUUID(), quote: { number, version: 3 }, lines: [{ quantity: 1, price: "310" }] }, desk, agent);
    expect(second).toMatchObject({ status: "converted", orderNumber: state.orders[1].number });
  });

  it("never makes two orders out of one job", () => {
    const state = shop();
    const press = (extra = {}) => {
      const lead = { id: randomUUID(), createdAt: new Date().toISOString(), status: "new" as const, origin: "quote", ...extra };
      state.whatsappLeads!.push(lead);
      return lead;
    };
    const order = (leadId: string) => ({ ...base, key: randomUUID(), leadId, lines: [{ title: "فلاير", quantity: 100, price: "310" }] });
    // The customer sent a quote on the site, then pressed WhatsApp.
    const number = accepted(state, ["900", "400", "50"]);
    const sent = press({ orderRef: number });
    expect(() => createStaffOrder(state, order(sent.id), desk, agent)).toThrow(/عرض سعر/);
    createStaffOrder(state, { ...base, key: randomUUID(), quote: { number, version: 3 }, delivery: "paid", shipping: "50", lines: lines("900", "400") }, desk, agent);
    expect(sent).toMatchObject({ status: "converted", orderNumber: state.orders[0].number });
    expect(() => createStaffOrder(state, order(sent.id), desk, agent)).toThrow();
    // An order first, then a quote or its conversion from a tab left open.
    const second = press();
    const quoted = { key: randomUUID(), leadId: second.id, customer: { name: "عميل تجريبي", phone: "01000000000" }, governorate: "القاهرة", lines: [{ title: "فلاير", quantity: 100 }] };
    const opened = createStaffQuote(state, quoted, agent);
    createStaffOrder(state, order(second.id), desk, agent);
    expect(() => createStaffQuote(state, { ...quoted, key: randomUUID() }, agent)).toThrow();
    offerQuote(state, { number: opened.number, version: 1, message: "شروط تجريبية", total: "310" }, agent.name);
    const { token } = freshPrivateCode(state, { kind: "quote", number: opened.number }, agent);
    decideQuote(state, { number: opened.number, token, version: 2, decision: "accepted" }, "someone");
    expect(() => createStaffOrder(state, { ...base, key: randomUUID(), quote: { number: opened.number, version: 3 }, lines: [{ quantity: 1, price: "310" }] }, desk, agent)).toThrow(/قبل كده/);
    expect(state.orders).toHaveLength(2);
  });

  it("never guesses the profit of an agreed price, or hides a lost artwork link", () => {
    const state = shop();
    createStaffOrder(state, { ...base, key: randomUUID(), lines: [{ title: "ستيكر", quantity: 50, price: "1000" }] }, desk, agent);
    state.orders[0].status = "delivered";
    expect(report(state)).toMatchObject({ revenue: "1000", costUnknown: 1 });
    expect(() => checkBackup(shopBackup(state))).not.toThrow();
    delete state.orders[0].typedPrice;
    expect(() => checkBackup(shopBackup(state))).toThrow(/attachment/);
  });

  it("withdraws an offer, keeps what was sent, and never accepts an expired one", () => {
    const state = shop();
    const request = requestQuote(state, { key: randomUUID(), name: "عميل تجريبي", phone: "01000000000", destination: "الجيزة", items: [{ product: "", quantity: 5, notes: "بند تجريبي", files: [] }] }, buyer);
    const { number, token } = request as { number: string; token: string };
    offerQuote(state, { number, version: 1, message: "العرض الأول", total: "500", validUntil: today, leadTime: "3 أيام", deposit: "100" }, agent.name);
    expect(() => offerQuote(state, { number, version: 2, message: "عرض قديم", total: "500", validUntil: "2020-01-01" }, agent.name)).toThrow();
    state.quotations![0].offer!.validUntil = "2020-01-01";
    expect(() => decideQuote(state, { number, version: 2, decision: "accepted" }, buyer)).toThrow(/انتهت/);
    withdrawQuote(state, { number, version: 2 }, agent.name);
    const quote = state.quotations![0];
    expect(quote).toMatchObject({ status: "pending", version: 3, draft: { total: "500", terms: "العرض الأول", leadTime: "3 أيام" }, earlierOffers: [{ total: "500" }] });
    expect(quote.offer).toBeUndefined();
    offerQuote(state, { number, version: 3, draftVersion: quote.draft!.version, message: "العرض التاني", total: "450", validUntil: today }, agent.name);
    decideQuote(state, { number, token, version: 4, decision: "accepted" }, "another device");
    expect(() => withdrawQuote(state, { number, version: 5 }, agent.name)).toThrow();
  });

  it("gives a new private link without breaking the first one", () => {
    const state = shop();
    const made = createStaffOrder(state, { ...base, key: randomUUID(), lines: [{ title: "ستيكر", quantity: 50, price: "100" }] }, desk, agent);
    const again = freshPrivateCode(state, { kind: "order", number: made.number }, agent);
    for (const token of [made.token!, again.token]) expect(trackedOrder(state, { number: made.number, token }, "someone").number).toBe(made.number);
    expect(JSON.stringify(state)).not.toContain(again.token);
    // Sent to the wrong number: the screen says only the new link works, so
    // the first one staff sent stops too.
    const only = freshPrivateCode(state, { kind: "order", number: made.number, only: true }, agent);
    for (const token of [made.token!, again.token]) expect(() => trackedOrder(state, { number: made.number, token }, "someone")).toThrow();
    expect(trackedOrder(state, { number: made.number, token: only.token }, "someone").number).toBe(made.number);
    expect(() => trackedOrder(state, { number: made.number, token: "0".repeat(64) }, "someone")).toThrow();
  });
});
