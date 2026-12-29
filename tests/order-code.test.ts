import { beforeEach, expect, it, vi } from "vitest";
import { codeAlphabet, newOrderCode, orderCodeFor, orderCodePattern, readOrderCode, withOrderCode } from "../src/lib/order-code";
import { leadStage, leadStageName, whatsappLeadStatuses } from "../src/lib/lead-status";
import { customerStatus, moveName, nextStatuses, statusLabels, statusName } from "../src/lib/order-status";
import { privateLink, readPrivateLink } from "../src/lib/private-link";
import { demoConfig } from "../src/lib/seed";
import { saveLead, trimLeads, verifiedLeadLines, whatsappLeadInput, type WhatsAppLead } from "../src/lib/whatsapp-leads";
import type { State } from "../src/lib/storage";

beforeEach(() => vi.unstubAllGlobals());

it("makes codes nobody can misread, and reads them as people type them", () => {
  const codes = Array.from({ length: 400 }, newOrderCode);
  for (const code of codes) expect(code).toMatch(orderCodePattern);
  expect(new Set(codes).size).toBeGreaterThan(398);
  for (const sign of "01OIL") expect(codeAlphabet).not.toContain(sign);
  for (const typed of ["W-7K3MP", "w7k3mp", " w 7k3mp ", "7k3mp"]) expect(readOrderCode(typed)).toBe("W-7K3MP");
  expect(readOrderCode("فلاير")).toBe("");
  expect(withOrderCode("أهلًا", "W-7K3MP")).toBe("أهلًا\n\nكود الطلب: W-7K3MP");
});

it("keeps one code for the same request, also after the page reloads", () => {
  const kept = new Map<string, string>();
  vi.stubGlobal("sessionStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) });
  const code = orderCodeFor("cards 100");
  expect(orderCodeFor("cards 100")).toBe(code);
  expect(orderCodeFor("cards 200")).not.toBe(code);
  vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("off"); }, setItem: () => { throw new Error("off"); } });
  expect(orderCodeFor("cards 300")).toMatch(orderCodePattern);
});

const empty = (): State => ({ config: structuredClone(demoConfig), staff: [], orders: [], uploads: [], audit: [], priceHistory: [] });
const press = (over: object = {}) => whatsappLeadInput.parse({ origin: "cart", productName: "فلاير", quantity: 100, code: "W-7K3MP", ...over });

it("records the same press once and marks a code used by two requests", () => {
  const state = empty();
  const first = saveLead(state, press());
  expect(saveLead(state, press()).id).toBe(first.id);
  expect(state.whatsappLeads).toHaveLength(1);
  // A form filled in between the two presses completes the record.
  saveLead(state, press({ customerName: "عميل تجريبي", customerPhone: "01000000000" }));
  expect(state.whatsappLeads).toEqual([expect.objectContaining({ id: first.id, customerName: "عميل تجريبي" })]);
  saveLead(state, press({ productName: "كروت شخصية", customerName: "حد تاني" }));
  expect(state.whatsappLeads).toHaveLength(2);
  expect(state.whatsappLeads!.every((lead) => lead.sameCode)).toBe(true);
  expect(() => press({ code: "<script>" })).toThrow();
});

it("lists each product instead of adding their quantities together", () => {
  const config = structuredClone(demoConfig);
  const line = (productId: string, paperId: string, sizeId: string, quantity: number) =>
    ({ key: productId, packs: 1, line: { productId, paperId, sizeId, quantity, sides: 1 as const, finishingIds: [] } });
  const cards = config.products.find((product) => product.id === "business-cards")!, flyers = config.products.find((product) => product.id === "flyers")!;
  const lines = [cards, flyers].map((product) => line(product.id, product.paperIds[0], product.sizeIds[0], product.quantities[0]));
  const saved = verifiedLeadLines(config, { lines, productName: "", choices: "", quantity: 999 });
  expect(saved.lines?.map((item) => item.quantity)).toEqual([cards.quantities[0], flyers.quantities[0]]);
  expect(saved.quantity).toBeUndefined();
  const state = empty();
  expect(saveLead(state, press({ lines, quantity: 999 })).quantity).toBeUndefined();
  expect(verifiedLeadLines(config, { lines: [lines[0]], productName: "", choices: "" }).quantity).toBe(cards.quantities[0]);
});

it("offers four stages and still reads the older ones", () => {
  expect(whatsappLeadStatuses.map(leadStage)).toEqual(["new", "following", "converted", "lost", "following", "following", "following", "done"]);
  expect(leadStageName("contacted")).toBe("بنتابع معاه");
  expect(leadStageName("done")).toBe("انتهت المتابعة");
  const at = new Date().toISOString();
  const lead = (id: string, status: WhatsAppLead["status"]): WhatsAppLead => ({ id, status, createdAt: at, origin: "product" });
  expect(trimLeads([lead("1", "new"), lead("2", "converted"), lead("3", "lost"), lead("4", "following")], 2).map((item) => item.id)).toEqual(["1", "4"]);
});

it("names a stage once for the dashboard, the board and the customer", () => {
  expect(statusLabels).toMatchObject({ ready: "جاهز للتسليم", shipped: "خرج للعميل" });
  const pickup = { status: "ready" as const, delivery: "pickup" as const };
  expect([statusName(pickup), customerStatus(pickup), nextStatuses(pickup), moveName("delivered", pickup)])
    .toEqual(["جاهز للاستلام", "طلبك جاهز للاستلام", ["delivered"], "العميل استلمه"]);
  expect(nextStatuses({ status: "ready" })).toEqual(["shipped"]);
});

it("keeps the private code after the # and accepts nothing else", () => {
  const token = "ab".repeat(32);
  const link = privateLink("https://shop.example", "quote", "Q-A1B2", token);
  expect(new URL(link).search).toBe("");
  expect(readPrivateLink(new URL(link).hash)).toEqual({ kind: "quote", number: "Q-A1B2", token });
  expect(readPrivateLink(new URL(privateLink("https://shop.example", "order", "MT-1", token)).hash)?.kind).toBe("order");
  for (const bad of ["", "#quotes", "#q=Q-1", `#q=<b>&t=${token}`, "#q=Q-1&t=short"]) expect(readPrivateLink(bad)).toBeUndefined();
});
