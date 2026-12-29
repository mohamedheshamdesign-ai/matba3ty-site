import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { calculateOrder } from "../src/lib/orders";
import { publicCatalog } from "../src/lib/pricing";
import { demoConfig } from "../src/lib/seed";
import { createStaffOrder } from "../src/lib/staff-orders";
import type { State } from "../src/lib/storage";
import { buildWhatsAppCartMessage, buildWhatsAppProductMessage } from "../src/lib/whatsapp-order";
import { saveLead, whatsappLeadInput } from "../src/lib/whatsapp-leads";

// Fictional data only.
const line = { productId: "business-cards", sizeId: "card", paperId: "coated-350", sides: 1, quantity: 100, finishingIds: [], selectedChoices: [] };
function shop() {
  const config = structuredClone(demoConfig);
  config.shipping = [{ id: "cairo", name: "القاهرة", fee: "60", enabled: true }];
  config.discounts = [{ code: "SAVE10", percent: 10, minimum: "0", expires: new Date(Date.now() + 86_400_000).toISOString(), active: true }];
  return { config, staff: [], orders: [], uploads: [], audit: [], priceHistory: [], whatsappLeads: [] } as unknown as State;
}
const press = (extra: object = {}) => whatsappLeadInput.parse({
  origin: "cart", productName: "كروت", code: "", shownPrice: "1", lines: [{ key: "a", line }], ...extra });

describe("the request a cart leaves in the dashboard", () => {
  it("holds the delivery and the code the server worked out, not the browser's total", () => {
    const state = shop();
    const plain = saveLead(state, press());
    expect(Number(plain.shownPrice)).toBeGreaterThan(1);
    expect(plain).not.toHaveProperty("shipping");
    expect(plain).not.toHaveProperty("printPrice");

    const full = saveLead(state, press({ governorate: "القاهرة", coupon: "save10" }));
    const print = Number(plain.shownPrice), discount = Math.round(print / 10);
    expect(full).toMatchObject({
      printPrice: plain.shownPrice, shipping: { name: "القاهرة", fee: "60" },
      coupon: { code: "SAVE10", discount: String(discount) }, shownPrice: String(print - discount + 60),
    });
  });
  it("does not record a code that did not work", () => {
    const lead = saveLead(shop(), press({ coupon: "NOPE" }));
    expect(lead).not.toHaveProperty("coupon");
  });
  it("follows the message when the same request is sent again with a governorate", () => {
    const state = shop();
    const code = "MK7Q2";
    const first = saveLead(state, { ...press(), code });
    const again = saveLead(state, { ...press({ governorate: "القاهرة" }), code });
    expect(again.id).toBe(first.id);
    expect(state.whatsappLeads).toHaveLength(1);
    expect(again.shipping).toEqual({ name: "القاهرة", fee: "60" });
    expect(saveLead(state, { ...press(), code })).not.toHaveProperty("shipping");
  });
  it("keeps its amounts once staff finished it or made something of it", () => {
    for (const settled of [{ status: "converted" }, { orderNumber: "MT-FAKE" }, { quoteNumber: "Q-FAKE" }]) {
      const state = shop();
      const first = saveLead(state, { ...press({ governorate: "القاهرة", coupon: "SAVE10" }), code: "MK7Q2" });
      const total = first.shownPrice;
      Object.assign(first, settled);
      const again = saveLead(state, { ...press(), code: "MK7Q2" });
      expect(again).toMatchObject({ id: first.id, shownPrice: total, coupon: { code: "SAVE10" }, shipping: { fee: "60" } });
    }
  });
});

describe("the message", () => {
  const summary = { subtotal: "450", coupon: { code: "SAVE10", discount: "45", percent: 10 }, shipping: { name: "القاهرة", fee: "60" }, total: "465" };
  const lines = [{ productName: "كروت", quantity: 100, price: 450, preliminary: false }];
  it("adds up in front of the customer", () => {
    const text = buildWhatsAppCartMessage({ lines, summary });
    expect(text).toContain("المطبوعات: 450 جنيه\nكود الخصم SAVE10 (10٪): خصم 45 جنيه\nالشحن (القاهرة): 60 جنيه\n*الإجمالي شامل الشحن:* 465 جنيه");
    expect(buildWhatsAppProductMessage({ productName: "كروت", price: 450, preliminary: true, summary: { subtotal: "450", shipping: { name: "القاهرة", fee: "0", free: true }, total: "450" } }))
      .toContain("الشحن (القاهرة): مجاني\n*الإجمالي المبدئي شامل الشحن:* 450 جنيه");
  });
  it("keeps today's words while nothing more is known", () => {
    for (const known of [undefined, { subtotal: "450", total: "450" }, { subtotal: "450", coupon: { code: "X", discount: "0", problem: "لا" }, total: "450" }]) {
      const text = buildWhatsAppCartMessage({ lines, summary: known });
      expect(text).toContain("*الإجمالي قبل الشحن:* 450 جنيه");
      expect(text).not.toContain("المطبوعات:");
      expect(text).not.toContain("كود");
    }
  });
});

it("tells the shop only whether a code can work, never the codes", () => {
  const { config } = shop();
  const open = publicCatalog(config, true);
  expect(open.couponsOpen).toBe(true);
  expect(JSON.stringify(open)).not.toContain("SAVE10");
  config.discounts = [];
  expect(publicCatalog(config, true).couponsOpen).toBe(false);
});

it("writes the agreed discount into the order staff record", () => {
  const state = shop();
  const agent = { id: randomUUID(), name: "موظف تجريبي" } as never;
  const body = {
    key: randomUUID(), customer: { name: "عميل تجريبي", phone: "01000000000", address: "" }, delivery: "paid", shipping: "60", discount: "45",
    design: "waiting", governorate: "القاهرة", lines: [{ title: "كروت", quantity: 100, price: "450" }],
  };
  const address = "شارع تجريبي 12، الدور التالت";
  const saved = createStaffOrder(state, { ...body, customer: { ...body.customer, address } }, "session", agent);
  expect(saved.total).toBe("465");
  expect(state.orders[0]).toMatchObject({ subtotal: "450", discount: "45", shipping: "60", total: "465" });
  expect(() => createStaffOrder(state, { ...body, key: randomUUID(), customer: { ...body.customer, address }, discount: "450" }, "session", agent)).toThrow("الخصم");
});

it("ships free from the owner's amount in a dashboard sale too", () => {
  const state = shop();
  const uploadId = randomUUID(), session = "a".repeat(64);
  state.uploads = [{ id: uploadId, purpose: "design", sessionHash: session }] as never;
  const input = { lines: [{ ...line, uploadId }], customer: { name: "Fake Buyer", phone: "01000000000", email: "fake@example.invalid", address: "Fake Test Address 123" }, shippingId: "cairo", payment: "cod", discountCode: "", idempotencyKey: randomUUID() };
  expect(calculateOrder(state, input, session).shipping).toBe("60");
  state.config.settings.freeShippingFrom = "1";
  expect(calculateOrder(state, input, session)).toMatchObject({ shipping: "0" });
});
