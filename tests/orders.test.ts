import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { calculateOrder, transition, publicOrder } from "../src/lib/orders";
import { demoConfig } from "../src/lib/seed";
import type { Order, State } from "../src/lib/storage";

function fixture() {
  const uploadId = randomUUID(); const sessionHash = "fake-session";
  const state: State = { config: structuredClone(demoConfig), staff: [], orders: [], uploads: [{ id: uploadId, sessionHash, name: "fake.pdf", size: 20, mime: "application/pdf", purpose: "design", path: "fake-path", createdAt: new Date().toISOString() }], audit: [], priceHistory: [] };
  const input = { lines: [{ productId: "business-cards", sizeId: "card", paperId: "coated-350", quantity: 250, sides: 2, finishingIds: [], uploadId }], customer: { name: "Fake Buyer", phone: "01000000000", email: "fake@example.invalid", address: "Fake Test Address 123" }, shippingId: "cairo", payment: "cod", discountCode: "", idempotencyKey: randomUUID() };
  return { state, input, sessionHash };
}
describe("order boundaries", () => {
  it("refuses another guest's design and already bound files", () => {
    const { state, input, sessionHash } = fixture();
    expect(() => calculateOrder(state, input, "different-session")).toThrow();
    state.uploads[0].orderId = randomUUID();
    expect(() => calculateOrder(state, input, sessionHash)).toThrow();
  });
  it("applies valid discounts before shipping and rejects expired codes", () => {
    const { state, input, sessionHash } = fixture();
    state.config.discounts.push({ code: "FAKE10", percent: 10, minimum: "100", active: true, expires: "2099-01-01T00:00:00Z" });
    const result = calculateOrder(state, { ...input, discountCode: "fake10" }, sessionHash);
    expect(Number(result.total)).toBe(Number(result.subtotal) - Number(result.discount) + 60);
    state.config.discounts[0].expires = "2000-01-01T00:00:00Z";
    expect(() => calculateOrder(state, { ...input, discountCode: "FAKE10" }, sessionHash)).toThrow();
  });
  it("keeps old snapshots independent of changed paper costs", () => {
    const { state, input, sessionHash } = fixture();
    const first = calculateOrder(state, input, sessionHash);
    const snapshot = JSON.stringify(first.lines);
    state.config.papers[0].pricePerUnit = "50";
    expect(Number(calculateOrder(state, input, sessionHash).total)).toBeGreaterThan(Number(first.total));
    expect(JSON.stringify(first.lines)).toBe(snapshot);
  });
  it("requires transfer verification before production and strips private fields", () => {
    const { state, input, sessionHash } = fixture();
    const result = calculateOrder(state, input, sessionHash);
    const order: Order = { ...result, id: randomUUID(), number: "MT-FAKE", tokenHash: "private-token", sessionHash, idempotencyKey: input.idempotencyKey, customer: input.customer, payment: "transfer", paymentVerified: false, status: "approved", createdAt: new Date().toISOString(), history: [] };
    expect(() => transition(order, "production")).toThrow();
    order.paymentVerified = true;
    expect(() => transition(order, "production")).toThrow();
    order.proof = { id: randomUUID(), sentAt: order.createdAt, approvedAt: order.createdAt };
    transition(order, "production");
    expect(order.status).toBe("production");
    expect(() => transition(order, "delivered")).toThrow();
    const exposed = JSON.stringify(publicOrder(order));
    for (const key of ["tokenHash", "sessionHash", "snapshot", "cost", "profit", "customer", "uploadId"]) expect(exposed).not.toContain(key);
  });
});
