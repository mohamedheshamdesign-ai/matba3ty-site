import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { checkBackup, shopBackup } from "../src/lib/backup";
import { sourceFromLink, sourceOfOrder } from "../src/lib/customer-source";
import { followMessage, followUps, isLate, runNumbers, setTrouble, slowestStep } from "../src/lib/order-run";
import { overviewNumbers } from "../src/lib/shop-counts";
import { demoConfig } from "../src/lib/seed";
import { digest } from "../src/lib/security";
import type { Staff } from "../src/lib/schema";
import { createStaffOrder, setDesign } from "../src/lib/staff-orders";
import type { Order, State } from "../src/lib/storage";

const now = new Date("2026-12-30T12:00:00Z");
const ago = (days: number, hours = 0) => new Date(now.getTime() - days * 86_400_000 - hours * 3_600_000).toISOString();
let next = 0;
/** An order as staff leave it, with only the days a test talks about. */
function order(given: { made: number; phone?: string; delivered?: number; ready?: number; due?: number } & Partial<Order>): Order {
  const { made, delivered, ready, due, phone = `0100000${String(1000 + next++)}`, ...rest } = given;
  const status = delivered !== undefined ? "delivered" : ready !== undefined ? "ready" : "new";
  return {
    id: randomUUID(), number: `MT-${next++}`, customer: { name: "عميل تجريبي", phone, email: "", address: "" },
    lines: [{ productName: "كروت شخصية" }], status, createdAt: ago(made),
    history: [{ status: "new", date: ago(made) }, ...(ready !== undefined ? [{ status: "ready", date: ago(ready) }] : []),
      ...(delivered !== undefined ? [{ status: "delivered", date: ago(delivered) }] : [])],
    ...(due !== undefined && { job: { assignee: "", due: ago(due).slice(0, 10), priority: "normal", notes: "", checked: true, version: 1 } }),
    ...rest,
  } as unknown as Order;
}
const wait = { followAfterDays: 2, followAgainDays: 42 };

describe("where a customer came from", () => {
  it("reads a marked link, and leaves a doubtful visit for staff", () => {
    const from = (source?: string, referrer?: string) => sourceFromLink({ source, referrer });
    expect(from("utm_source=facebook · utm_medium=paid · utm_campaign=ramadan-cards")).toBe("ad");
    expect(from("utm_source=instagram · utm_medium=bio")).toBe("post");
    expect(from("utm_source=tiktok · utm_medium=social")).toBe("post");
    expect(from("utm_source=google · utm_medium=cpc")).toBe("ad");
    expect(from("utm_source=google")).toBe("google");
    expect(from("utm_source=facebook · utm_medium=group")).toBe("group");
    expect(from(undefined, "https://www.google.com.eg/")).toBe("google");
    // A post, a group or an advert: nobody can tell from this.
    expect(from(undefined, "https://l.facebook.com/")).toBeUndefined();
    expect(from("utm_source=print · utm_medium=qr")).toBeUndefined();
    expect(from(undefined, "https://google.com.example.net/")).toBeUndefined();
    expect(from(undefined, "not a link")).toBeUndefined();
  });
  it("lets what staff wrote win", () => {
    expect(sourceOfOrder({ cameFrom: "referral" }, { source: "utm_source=google" })).toBe("referral");
    expect(sourceOfOrder({}, { cameFrom: "group", source: "utm_source=google" })).toBe("group");
    expect(sourceOfOrder({}, { source: "utm_source=google" })).toBe("google");
    expect(sourceOfOrder({})).toBeUndefined();
  });
});

describe("time per step", () => {
  it("names the slowest step of the week, from the days staff already leave", () => {
    const whole = order({ made: 6, delivered: 1, steps: { lead: ago(6), design: ago(6, -2), proof: ago(3) }, proof: { id: "p", sentAt: ago(3), approvedAt: ago(3, -5) } });
    whole.history.splice(1, 0, { status: "production", date: ago(2) });
    expect(slowestStep([whole], now)).toEqual({ step: "proof", orders: 1, hours: 70 });
    // Finished before this week.
    expect(slowestStep([whole], new Date(now.getTime() + 20 * 86_400_000))).toBeNull();
  });
  it("leaves a step out when one of its sides is missing or out of order", () => {
    expect(slowestStep([order({ made: 5, delivered: 1 })], now)).toBeNull();
    expect(slowestStep([order({ made: 5, steps: { design: ago(1), proof: ago(3) } })], now)).toEqual({ step: "design", orders: 1, hours: 96 });
    expect(slowestStep([order({ made: 5, steps: { design: ago(1) }, status: "cancelled" })], now)).toBeNull();
  });
  it("saves the days from what staff do", () => {
    const agent: Staff = { id: randomUUID(), name: "Demo sales", active: true, permissions: ["orders"], role: "sales" };
    const lead = { id: randomUUID(), createdAt: ago(1), status: "new", origin: "product", source: "utm_source=instagram · utm_medium=social" };
    const state = { config: structuredClone(demoConfig), staff: [{ ...agent, role: "owner" }], orders: [], uploads: [], audit: [], priceHistory: [], quotations: [], whatsappLeads: [lead] } as unknown as State;
    const input = { key: randomUUID(), leadId: lead.id, customer: { name: "عميل تجريبي", phone: "01000000000", address: "عنوان تجريبي رقم 12" }, delivery: "shop", design: "waiting",
      lines: [{ title: "يافطة", quantity: 1, price: "100" }] };
    createStaffOrder(state, input, digest("staff browser"), agent);
    const made = state.orders[0];
    expect(made).toMatchObject({ cameFrom: "post", steps: { lead: lead.createdAt } });
    expect(made.steps?.design).toBeUndefined();
    setDesign(made, "received");
    const first = made.steps?.design;
    expect(first).toBeTruthy();
    setDesign(made, "waiting"); setDesign(made, "received");
    expect(made.steps?.design).toBe(first);
    createStaffOrder(state, { ...input, key: randomUUID(), leadId: undefined, cameFrom: "returning", design: "received" }, digest("staff browser"), agent);
    expect(state.orders[1]).toMatchObject({ cameFrom: "returning" });
    expect(() => createStaffOrder(state, { ...input, key: randomUUID(), leadId: undefined, cameFrom: "moon" }, digest("staff browser"), agent)).toThrow();
  });
});

describe("whole and on time", () => {
  it("knows a late order from its promised day", () => {
    expect(isLate(order({ made: 5, ready: 2, delivered: 1, due: 2 }))).toBe(false);
    expect(isLate(order({ made: 5, ready: 1, delivered: 0, due: 2 }))).toBe(true);
    expect(isLate(order({ made: 5, due: 1 }), "2026-12-30")).toBe(true);
    expect(isLate(order({ made: 5, due: 0 }), "2026-12-30")).toBe(false);
    expect(isLate(order({ made: 5 }))).toBe(false);
  });
  it("counts only orders it can judge, beside the period before", () => {
    const reprinted = order({ made: 4, ready: 2, delivered: 1, due: 1 });
    setTrouble(reprinted, { kind: "reprint", reason: "machine" });
    const run = runNumbers({ orders: [
      order({ made: 5, ready: 2, delivered: 1, due: 1 }), order({ made: 5, ready: 1, delivered: 1, due: 3 }), reprinted,
      order({ made: 5, delivered: 1 }), order({ made: 12, ready: 9, delivered: 9, due: 9 }),
    ] }, 7, now);
    expect(run).toMatchObject({ good: 1, judged: 3, noDay: 1, orders: 4, before: { good: 1, judged: 1, noDay: 0, orders: 1 } });
    setTrouble(reprinted, "none");
    expect(reprinted.trouble).toBeUndefined();
  });
  it("counts old customers and sources, and never review-only or cancelled orders", () => {
    const run = runNumbers({ orders: [
      order({ made: 20, phone: "01011111111" }), order({ made: 2, phone: "+20 101 111 1111", cameFrom: "post" }),
      order({ made: 2, cameFrom: "referral" }), order({ made: 1, cameFrom: "post" }), order({ made: 1 }),
      order({ made: 1, cameFrom: "post", status: "cancelled" }), order({ made: 1, cameFrom: "post", prelaunch: true }),
      order({ made: 9, cameFrom: "google" }),
    ] }, 7, now);
    expect(run).toMatchObject({ orders: 4, known: 2, before: { orders: 1, known: 0 } });
    expect(run.sources).toEqual([{ id: "post", orders: 2, before: 0 }, { id: "referral", orders: 1, before: 0 }, { id: "google", orders: 0, before: 1 }, { id: "", orders: 1, before: 0 }]);
  });
  it("keeps the six numbers of the overview and adds these beside them", () => {
    const numbers = overviewNumbers({ config: demoConfig, orders: [order({ made: 1 })], quotations: [], whatsappLeads: [] } as never, null, 7, now);
    expect(numbers).toMatchObject({ visits: null, views: null, leads: 0, quotes: 0, orders: 1, conversion: null, run: { orders: 1 } });
  });
});

describe("who is worth a message now", () => {
  const rows = (orders: Order[], noMessages: string[] = []) => followUps({ orders, noMessages }, wait, now).map(({ number, kind }) => [number, kind]);
  it("asks two days after delivery, and again after about six weeks", () => {
    const fresh = order({ made: 5, delivered: 1 }), two = order({ made: 5, delivered: 2 }), old = order({ made: 60, delivered: 45 });
    const between = order({ made: 40, delivered: 20 }), long = order({ made: 200, delivered: 120 });
    expect(rows([fresh, two, old, between, long])).toEqual([[two.number, "first"], [old.number, "again"]]);
  });
  it("leaves out whoever asked for no messages, however the number is written", () => {
    expect(rows([order({ made: 5, delivered: 2, phone: "01012345678" })], ["201012345678"])).toEqual([]);
  });
  it("lists a customer once, and not after a newer order or a finished message", () => {
    const phone = "01099999999", old = order({ made: 60, delivered: 45, phone });
    expect(rows([old, order({ made: 1, phone })])).toEqual([]);
    expect(rows([old, order({ made: 1, phone, status: "cancelled" })])).toEqual([[old.number, "again"]]);
    expect(rows([{ ...old, followed: { again: ago(0) } }])).toEqual([]);
    expect(rows([order({ made: 5, delivered: 2, prelaunch: true })])).toEqual([]);
    // Still asked how the last one arrived while the next is being made.
    const last = order({ made: 9, delivered: 2, phone: "01088888888" });
    expect(rows([last, order({ made: 1, phone: "01088888888" })])).toEqual([[last.number, "first"]]);
  });
  it("writes a message that promises nothing and quotes no price", () => {
    for (const kind of ["first", "again"] as const) {
      const text = followMessage({ name: "منى", product: "استيكرات", more: 0, kind });
      expect(text).toContain("منى"); expect(text).toContain("استيكرات");
      expect(text).not.toMatch(/جنيه|خصم|\d|مجاني/);
    }
    expect(followMessage({ name: "منى", product: "استيكرات", more: 2, kind: "first" })).not.toContain("استيكرات");
  });
});

it("a backup keeps the new fields and still opens an older one", () => {
  const state = { config: structuredClone(demoConfig), staff: [], orders: [], uploads: [], audit: [], priceHistory: [], noMessages: ["01012345678"] } as unknown as State;
  expect(() => checkBackup(JSON.parse(JSON.stringify(shopBackup(state))))).not.toThrow();
  delete state.noMessages;
  expect(() => checkBackup(JSON.parse(JSON.stringify(shopBackup(state))))).not.toThrow();
});
