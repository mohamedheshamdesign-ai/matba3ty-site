import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { calculateOrder, transition, publicOrder, reviewId, savedConfirmation } from "../src/lib/orders";
import { digest } from "../src/lib/security";
import { checkoutSchema, type Staff } from "../src/lib/schema";
import { demoConfig } from "../src/lib/seed";
import type { Order, State } from "../src/lib/storage";

function fixture() {
  const uploadId = randomUUID(); const sessionHash = "fake-session";
  const state: State = { config: structuredClone(demoConfig), staff: [], orders: [], uploads: [{ id: uploadId, sessionHash, name: "fake.pdf", size: 20, mime: "application/pdf", purpose: "design", path: "fake-path", createdAt: new Date().toISOString() }], audit: [], priceHistory: [] };
  const input = { lines: [{ productId: "business-cards", sizeId: "card", paperId: "coated-350", quantity: 250, sides: 2, finishingIds: [], uploadId }], customer: { name: "Fake Buyer", phone: "01000000000", email: "fake@example.invalid", address: "Fake Test Address 123" }, shippingId: "cairo", payment: "cod", discountCode: "", idempotencyKey: randomUUID() };
  return { state, input, sessionHash };
}
describe("order boundaries", () => {
  it('uses the enabled zone and invalidates review on a same-price rename',()=>{
    const {state,input,sessionHash}=fixture();
    const zone=state.config.shipping.find(s=>s.id===input.shippingId)!;
    const first=calculateOrder(state,{...input,shipping:'0',shippingName:'Fake override'},sessionHash);
    const reviewed=reviewId(state,first);
    expect(first).toMatchObject({shippingId:zone.id,shippingName:zone.name,shipping:zone.fee});
    zone.name='Renamed test area';
    expect(reviewId(state,calculateOrder(state,input,sessionHash))).not.toBe(reviewed);
    expect(first.shippingName).not.toBe(zone.name);
    zone.enabled=false;
    expect(()=>calculateOrder(state,input,sessionHash)).toThrow();
  });
  it('matches the signed-in seller and original attachment even after a catalog change',()=>{
    const {state,input,sessionHash}=fixture();
    const actor:Staff={id:randomUUID(),name:'Demo sales',active:true,permissions:[],role:'sales'};
    const price=calculateOrder(state,input,sessionHash);
    const reviewed=checkoutSchema.parse({...input,expectedTotal:price.total,reviewId:reviewId(state,price)});
    const order:Order={...price,id:randomUUID(),number:'MT-DEMO',createdAt:new Date().toISOString(),history:[],customer:input.customer,payment:'cod',paymentVerified:false,status:'new',tokenHash:'unused',sessionHash,idempotencyKey:input.idempotencyKey,checkoutHash:digest(JSON.stringify(reviewed)),salesAgent:actor.name,salesAgentIdHash:digest(actor.id)};
    state.orders.push(order);
    state.uploads[0].orderId=order.id;
    state.config.products=[];
    const lookup=()=>savedConfirmation(state,reviewed,sessionHash,{...actor,name:'Renamed'});
    expect(lookup()).toEqual({id:order.id,number:order.number,existing:true,total:price.total});
    expect(()=>savedConfirmation(state,reviewed,sessionHash,{...actor,id:randomUUID()})).toThrow();
    expect(()=>savedConfirmation(state,reviewed,'different',actor)).toThrow();
    expect(()=>savedConfirmation(state,reviewed,sessionHash)).toThrow();
    state.uploads[0].orderId=randomUUID();
    expect(lookup).toThrow();
    state.uploads[0].orderId=order.id;
    state.orders[0]={...order,salesAgentIdHash:undefined};
    expect(lookup).toThrow();
  });
  it("distinguishes a new stock with the same ID, name and price", () => {
    const {state,input,sessionHash}=fixture();
    const before=calculateOrder(state,input,sessionHash);
    const review=reviewId(state,before);
    state.config.papers[0].gsm=320;
    const after=calculateOrder(state,input,sessionHash);
    expect(after.total).toBe(before.total);
    expect(reviewId(state,after)).not.toBe(review);
  });
  it("refuses fractional piastres before a transfer or payment can start", () => {
    const {state,input,sessionHash}=fixture();
    state.config.shipping[0].fee='60.005';
    expect(()=>calculateOrder(state,input,sessionHash)).toThrow();
    expect(state.orders).toHaveLength(0);
  });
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
    order.paymentReversed=true;
    expect(()=>transition(order,'production')).toThrow();
    expect(order.history).toHaveLength(0);
    order.paymentReversed=false;
    transition(order, "production");
    expect(order.status).toBe("production");
    expect(() => transition(order, "delivered")).toThrow();
    const exposed = JSON.stringify(publicOrder(order));
    for (const key of ["tokenHash", "sessionHash", "snapshot", "cost", "profit", "customer", "uploadId"]) expect(exposed).not.toContain(key);
  });
});
