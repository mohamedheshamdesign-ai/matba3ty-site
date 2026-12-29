import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkBackup, shopBackup } from "../src/lib/backup";
import { designLine, DESIGN_READY, isDesignFiles } from "../src/lib/design-files";
import { publicOrder } from "../src/lib/orders";
import { demoConfig } from "../src/lib/seed";
import type { Staff } from "../src/lib/schema";
import { digest } from "../src/lib/security";
import { createStaffOrder, createStaffQuote } from "../src/lib/staff-orders";
import type { State, Upload } from "../src/lib/storage";
import { saveLead, whatsappLeadInput } from "../src/lib/whatsapp-leads";
import { withRecent } from "../src/components/v2/recent";
import { isCartItem, type CartItem } from "../src/components/v2/cart";

const agent: Staff = { id: randomUUID(), name: "Demo sales", active: true, permissions: ["orders"], role: "sales" };
const desk = digest("staff browser"), buyer = digest("fake buyer"), stranger = digest("somebody else");

function shop(...names: string[]) {
  const uploads = names.map((name): Upload => {
    const id = randomUUID();
    return { id, sessionHash: buyer, name, size: 2000, contentHash: digest(name), mime: "application/pdf", purpose: "design", path: `${buyer}/${id}`, createdAt: "2026-12-29T10:00:00.000Z" };
  });
  const state: State = { config: structuredClone(demoConfig), staff: [{ ...agent, role: "owner" }], orders: [], uploads, audit: [], priceHistory: [], quotations: [], whatsappLeads: [] };
  return { state, ids: uploads.map(({ id }) => id) };
}
const press = (files: { id: string; line?: number }[], more: Record<string, unknown> = {}) =>
  whatsappLeadInput.parse({ origin: "cart", productName: "كروت + فلاير", choices: "كروت | فلاير", code: "W-ABCDE", files, ...more });
const order = (leadId: string) => ({
  key: randomUUID(), leadId, customer: { name: "عميل تجريبي", phone: "01000000000", address: "عنوان تجريبي رقم 12، الدور التالت" },
  governorate: "الجيزة", delivery: "shop" as const, design: "received" as const,
  lines: [{ title: "كروت", options: "", quantity: 100, price: "150" }, { title: "فلاير", options: "", quantity: 100, price: "300" }],
});

describe("what the message says about the design", () => {
  it("promises a ready design here, names an uploaded one, and leaves other answers alone", () => {
    expect(designLine(DESIGN_READY)).toBe("عندي تصميم جاهز، وهبعت التصميم هنا");
    expect(designLine(DESIGN_READY, [{ id: randomUUID(), name: "card.pdf" }])).toBe("عندي تصميم جاهز، ورفعته على الموقع (card.pdf)");
    expect(designLine("محتاج مساعدة في التصميم")).toBe("محتاج مساعدة في التصميم");
    expect(designLine(undefined)).toBe("");
  });
  it("keeps files in the cart, not in the list of earlier orders", () => {
    const item = { productId: "flyers", sizeId: "a5", paperId: "p", sides: 1, finishingIds: [], quantity: 100, key: "k", name: "فلاير", options: "", fileName: "", price: "1", files: [{ id: randomUUID(), name: "a.pdf" }] } as unknown as CartItem;
    expect(isCartItem(item)).toBe(true);
    expect(isCartItem({ ...item, files: [{ id: "../secret", name: "a" }] })).toBe(false);
    expect(isDesignFiles(Array(4).fill(item.files![0]))).toBe(false);
    expect(withRecent([], [item], "1", "2026-12-29T10:00:00.000Z")[0].items[0].files).toBeUndefined();
  });
});

for (const live of [false, true]) describe(live ? "a design on the public shop" : "a design in the local demo", () => {
  beforeEach(() => { if (live) vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "true"); });
  afterEach(() => vi.unstubAllEnvs());

  it("joins the order only for the visitor who uploaded it", () => {
    const { state, ids: [card] } = shop("card.pdf");
    expect(saveLead(state, press([{ id: card }]), stranger).files).toBeUndefined();
    expect(saveLead(state, press([{ id: card }], { code: "W-BCDEF" })).files).toBeUndefined();
    expect(saveLead(state, press([{ id: randomUUID() }, { id: card, line: 1 }, { id: card }], { code: "W-CDEFG" }), buyer).files)
      // One design may be for two products.
      .toEqual([{ id: card, name: "card.pdf", line: 1 }, { id: card, name: "card.pdf" }]);
    state.uploads[0].purpose = "proof";
    expect(saveLead(state, press([{ id: card }], { code: "W-DEFGH" }), buyer).files).toBeUndefined();
  });
  it("adds a design sent with a second press to the same record", () => {
    const { state, ids: [card, flyer] } = shop("card.pdf", "flyer.pdf");
    saveLead(state, press([{ id: card, line: 0 }]), buyer);
    saveLead(state, press([{ id: card, line: 0 }, { id: flyer, line: 1 }]), buyer);
    expect(state.whatsappLeads).toHaveLength(1);
    expect(state.whatsappLeads![0].files!.map(({ name }) => name)).toEqual(["card.pdf", "flyer.pdf"]);
  });
  it("follows the message: a design swapped or taken out is not the one staff see", () => {
    const { state, ids: [wrong, right] } = shop("wrong.pdf", "right.pdf");
    const seen = () => state.whatsappLeads![0].files?.map(({ name }) => name);
    saveLead(state, press([{ id: wrong, line: 0 }]), buyer);
    saveLead(state, press([{ id: right, line: 0 }]), buyer);
    expect(seen()).toEqual(["right.pdf"]);
    saveLead(state, press([]), buyer);
    expect(seen()).toBeUndefined();
    expect(state.whatsappLeads).toHaveLength(1);
  });
  it("says so when the message names a file that did not arrive, and keeps what did", () => {
    const { state, ids: [card, flyer] } = shop("card.pdf", "flyer.pdf");
    expect(saveLead(state, press([{ id: card }]), buyer).filesMissing).toBeUndefined();
    // The visitor's session ended: the shop cannot know the file is theirs.
    const lost = saveLead(state, press([{ id: card }, { id: flyer }]), undefined);
    expect(lost).toMatchObject({ filesMissing: true, files: [{ name: "card.pdf" }] });
    expect(saveLead(state, press([{ id: flyer }]), buyer).filesMissing).toBeUndefined();
  });
  it("reaches an order already written down, and never takes a design out of it", () => {
    const { state, ids: [card, flyer] } = shop("card.pdf", "flyer.pdf");
    const lead = saveLead(state, press([{ id: card, line: 0 }]), buyer);
    createStaffOrder(state, order(lead.id), desk, agent);
    saveLead(state, press([{ id: flyer, line: 1 }]), buyer);
    expect(state.orders[0].designFiles!.map(({ name }) => name)).toEqual(["card.pdf", "flyer.pdf"]);
    expect(checkBackup(JSON.parse(JSON.stringify(shopBackup({ ...state, staff: [] }))))).toMatchObject({ orders: 1, uploads: 2 });
  });
  it("comes back with a new quote after the first one is declined", () => {
    const { state, ids: [card] } = shop("card.pdf");
    const lead = saveLead(state, press([{ id: card, line: 0 }]), buyer);
    const { customer, governorate, lines } = order(lead.id);
    const quote = () => createStaffQuote(state, { key: randomUUID(), leadId: lead.id, customer: { name: customer.name, phone: customer.phone }, governorate, total: "", lines: lines.map((line) => ({ title: line.title, options: "", quantity: line.quantity })) }, agent);
    quote();
    state.quotations![0].status = "declined";
    quote();
    expect(state.quotations!.map(({ items }) => items[0].files)).toEqual([[card], [card]]);
    expect(checkBackup(JSON.parse(JSON.stringify(shopBackup({ ...state, staff: [] }))))).toMatchObject({ quotations: 2 });
  });
  it("goes into each order it was sent with, passes the backup check, and stays out of the public page", () => {
    const { state, ids: [card, flyer] } = shop("card.pdf", "flyer.pdf");
    const first = saveLead(state, press([{ id: card, line: 0 }, { id: flyer, line: 1 }]), buyer);
    const second = saveLead(state, press([{ id: card, line: 0 }], { code: "W-BCDEF", choices: "كروت" }), buyer);
    createStaffOrder(state, order(first.id), desk, agent);
    createStaffOrder(state, order(second.id), desk, agent);
    expect(state.orders[0].designFiles!.map(({ id }) => id)).toEqual([card, flyer]);
    // The customer sent the same design again: the second order shows it too.
    expect(state.orders[1].designFiles!.map(({ id }) => id)).toEqual([card]);
    expect(state.uploads.map(({ orderId }) => orderId)).toEqual([state.orders[0].id, state.orders[0].id]);
    expect(checkBackup(JSON.parse(JSON.stringify(shopBackup({ ...state, staff: [] }))))).toMatchObject({ orders: 2, uploads: 2 });
    expect(JSON.stringify(publicOrder(state.orders[0]))).not.toContain(card);
  });
  it("sits beside its product in a quote made from the press", () => {
    const { state, ids: [card, flyer] } = shop("card.pdf", "flyer.pdf");
    const lead = saveLead(state, press([{ id: flyer, line: 1 }, { id: card }]), buyer);
    const { customer, governorate, lines } = order(lead.id);
    createStaffQuote(state, { key: randomUUID(), leadId: lead.id, customer: { name: customer.name, phone: customer.phone }, governorate, total: "", lines: lines.map((line) => ({ title: line.title, options: "", quantity: line.quantity })) }, agent);
    expect(state.quotations![0].items.map(({ files }) => files)).toEqual([[card], [flyer]]);
    expect(checkBackup(JSON.parse(JSON.stringify(shopBackup({ ...state, staff: [] }))))).toMatchObject({ quotations: 1 });
  });
});
