import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { State } from "../src/lib/storage";
const saved = vi.hoisted(() => ({ state: {} as State, queue: Promise.resolve() as Promise<unknown> }));
vi.mock("../src/lib/storage", async (load) => ({
  ...await load<typeof import("../src/lib/storage")>(),
  isDemo: () => false,
  mutate: (operation: (state: State) => unknown) => {
    const run = () => {
      const next = structuredClone(saved.state);
      const result = operation(next);
      saved.state = next;
      return result;
    };
    const result = saved.queue.then(run, run);
    saved.queue = result;
    return result;
  },
}));
import { calculateOrder, createOrder, reviewId, transition } from "../src/lib/orders";
import { requestQuote, offerQuote, decideQuote } from "../src/lib/quotations";
import { customerAction, trackedOrder } from "../src/lib/tracking";
import { prepareReorderUploads } from "../src/lib/tracking";
import { checkBackup, shopBackup } from "../src/lib/backup";
import { digest } from "../src/lib/security";
import { demoConfig } from "../src/lib/seed";

beforeEach(() => { saved.queue = Promise.resolve(); });
afterEach(() => vi.unstubAllEnvs());
function fixture(marked: boolean, publicHost: boolean) {
  const actor = { id: randomUUID(), role: "owner" as const, active: true, permissions: [], name: "Fictional employee" };
  const seller = digest(actor.id), buyer = digest("fictional buyer");
  const uploadId = randomUUID();
  const state: State = { config: structuredClone(demoConfig), staff: [actor], orders: [], uploads: [{
    id: uploadId, sessionHash: seller, path: `${seller}/${uploadId}`, purpose: "design", mime: "application/pdf",
    name: "fictional.pdf", size: 20, contentHash: "d".repeat(64), createdAt: new Date().toISOString(),
  }], audit: [], priceHistory: [] };
  state.config.settings.pricesVerified = true;
  const customer = { name: "Fictional buyer", phone: "01000000000", email: "", address: "Fictional town 101" };
  const input = { idempotencyKey: randomUUID(), lines: [{ productId: "business-cards", sizeId: "card", paperId: "coated-350", quantity: 250, sides: 1, finishingIds: [], uploadId }], customer, shippingId: "cairo", payment: "whatsapp", discountCode: "" };
  const { number } = requestQuote(state, { key: randomUUID(), ...customer, destination: customer.address,
    items: [{ product: "business-cards", quantity: 250, width: 90, height: 50, notes: "Fictional specifications", files: [] }] }, buyer);
  const priced = calculateOrder(state, input, seller);
  offerQuote(state, { number, version: 1, total: priced.total, message: "Fictional confirmed terms" }, actor.name);
  decideQuote(state, { number, version: 2, decision: "accepted" }, buyer);
  const quote = state.quotations![0];
  if (marked) quote.prelaunch = true;
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", publicHost ? "true" : undefined);
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", publicHost ? undefined : "true");
  const linked = { ...input, sourceQuote: { number, version: quote.version } };
  const reviewed = calculateOrder(state, linked, seller);
  saved.state = state;
  return { actor, seller, buyer, number, input: { ...linked, expectedTotal: reviewed.total, reviewId: reviewId(state, reviewed), confirmedTerms: true } };
}

test.each([[true, false], [true, true], [false, false]])("quotation marker %s survives conversion on public host %s and exact concurrent replay", async (marked, publicHost) => {
  const { actor, seller, buyer, number, input } = fixture(marked, publicHost);
  const results = await Promise.all([createOrder(input, seller, actor), createOrder(input, seller, actor)]);
  expect(results.map(result => result.existing).sort()).toEqual([false, true]);
  expect(results.filter(result => "token" in result)).toHaveLength(1);
  expect(saved.state.orders).toHaveLength(1);
  const order = saved.state.orders[0];
  expect(order.prelaunch === true).toBe(marked || publicHost);
  expect(order.sourceQuote).toEqual({ number, version: 3 });
  expect(saved.state.quotations![0].orderNumber).toBe(order.number);
  expect(saved.state.uploads[0].orderId).toBe(order.id);
  for (const action of ["order.created", "quotation.converted"]) expect(saved.state.audit.filter(item => item.action === action)).toHaveLength(1);
  const lookup = { number: order.number, token: "", sourceQuote: { number, token: "" } };
  expect(trackedOrder(saved.state, lookup, buyer, true)).toBe(order);
  expect(() => trackedOrder(saved.state, lookup, seller, true)).toThrow();
  expect(() => trackedOrder(saved.state, lookup, "unrelated", true)).toThrow();
  const before = JSON.stringify(saved.state);
  await expect(createOrder({ ...input, idempotencyKey: randomUUID() }, seller, actor)).rejects.toMatchObject({ status: 400 });
  expect(JSON.stringify(saved.state)).toBe(before);
  if (marked) {
    vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", undefined);
    order.proof = { id: randomUUID(), sentAt: new Date().toISOString(), approvedAt: new Date().toISOString() };
    order.job = { version: 1, priority: "normal", due: "", notes: "", assignee: "Fictional operator", checked: true };
    for (const [from, to] of [["design_review", "approved"], ["approved", "production"], ["production", "ready"], ["ready", "shipped"], ["shipped", "delivered"]] as const) {
      order.status = from;
      const unmarked = { ...structuredClone(order), prelaunch: undefined };
      expect(() => transition(unmarked, to)).not.toThrow();
      const snapshot = JSON.stringify(order);
      expect(() => transition(order, to)).toThrow(expect.objectContaining({ status: 403 }));
      expect(JSON.stringify(order)).toBe(snapshot);
    }
    order.status = "design_review";
    delete order.proof.approvedAt;
    const proofId = order.proof.id;
    const snapshot = JSON.stringify(saved.state);
    expect(() => customerAction(saved.state, { ...lookup, action: "approve", proofId }, buyer)).toThrow(expect.objectContaining({ status: 403 }));
    expect(JSON.stringify(saved.state)).toBe(snapshot);
    expect(order.paymentVerified).toBe(false);
  }
});

test("public conversion rejects an unmarked private-preview quotation without saving anything", async () => {
  const { actor, seller, input } = fixture(false, true);
  const before = JSON.stringify(saved.state);
  await expect(createOrder(input, seller, actor)).rejects.toMatchObject({ status: 409 });
  expect(JSON.stringify(saved.state)).toBe(before);
});

test("reorder binds each copied design to a fresh object path accepted by backup validation", async () => {
  const { actor, seller, buyer, input: checkoutInput } = fixture(true, false);
  await createOrder(checkoutInput, seller, actor);
  const state = saved.state;
  state.ownerReady = true;
  state.config.settings.quoteRequestsEnabled = true;
  state.config.settings.pricesVerified = true;
  const order = state.orders[0];
  const quote = state.quotations![0];
  const reorderInput = { number: order.number, token: "", sourceQuote: { number: quote.number, token: "" }, action: "reorder" as const };
  const plan = prepareReorderUploads(state, reorderInput, buyer);
  const result = customerAction(state, reorderInput, buyer, plan);
  expect("items" in result).toBe(true);
  if (!("items" in result)) throw new Error("Fictional reorder result missing items");
  expect(result.items).toHaveLength(order.lines.length);
  for (const [sourceId, prepared] of plan) {
    expect(prepared.copy.id).not.toBe(sourceId);
    expect(prepared.copy.path).toBe(`${buyer}/${prepared.copy.id}`);
    expect(prepared.copy.path).not.toBe(prepared.source.path);
  }
  expect(checkBackup(shopBackup(state)).distinctObjects).toBe(state.uploads.length);
});

test("public recovery cannot return or recreate an unmarked saved order with its exact key and seller", async () => {
  const { actor, seller, input } = fixture(false, false);
  await createOrder(input, seller, actor);
  const before = JSON.stringify(saved.state);
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", undefined);
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "true");
  await expect(createOrder(input, seller, actor)).rejects.toMatchObject({ status: 409 });
  expect(JSON.stringify(saved.state)).toBe(before);
});
