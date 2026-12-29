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
import { saveBookEntry } from "../src/lib/books-server";
import { shopDay } from "../src/lib/books";
import { orderView } from "../src/lib/admin";
import { saveJob } from "../src/lib/job-management";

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
  // On the public shop the team recorded it, so it is real. Elsewhere a marked order stays for review.
  expect(order.open === true).toBe(publicHost);
  if (marked && !publicHost) {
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

test("a quote written under the old spelling still becomes an order", async () => {
  const { actor, seller, number, input } = fixture(true, true);
  const product = saved.state.config.products.find((item) => item.id === "business-cards")!;
  product.name = "روشيتات";
  saved.state.quotations![0].items[0].title = "روشيتات";
  const fresh = { ...input, reviewId: undefined };
  const reviewed = calculateOrder(saved.state, fresh, seller);
  await createOrder({ ...fresh, reviewId: reviewId(saved.state, reviewed) }, seller, actor);
  expect(saved.state.quotations![0].orderNumber).toBe(saved.state.orders[0].number);
  expect(saved.state.orders[0].lines[0].productName).toBe("روشتات");
  expect(saved.state.quotations![0].number).toBe(number);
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

test("an order the team records on the public shop is real, from the deposit to the delivery", async () => {
  const { actor, seller, input } = fixture(true, true);
  const made = await createOrder(input, seller, actor);
  const order = () => saved.state.orders[0];
  expect(order()).toMatchObject({ prelaunch: true, open: true });
  expect(orderView(order(), true, true).reviewOnly).toBe(false);

  await saveBookEntry(actor, { action: "payment.add", id: randomUUID(), orderId: order().id, kind: "in", amount: "50", method: "cash", day: shopDay(), note: "" });
  expect(orderView(order(), true, true).money.paid).toBe("50");

  transition(order(), "design_review");
  const proofId = randomUUID();
  // The print still waits for the customer.
  expect(() => transition(order(), "approved")).toThrow(expect.objectContaining({ status: 400 }));
  order().proof = { id: proofId, sentAt: new Date().toISOString() };
  const token = "token" in made ? made.token! : "";
  customerAction(saved.state, { number: order().number, token, action: "approve", proofId }, "another phone");
  expect(order().status).toBe("approved");
  transition(order(), "production");
  saveJob(saved.state, { kind: "job", number: order().number, value: { assignee: "", due: "", priority: "normal", notes: "", checked: true, version: order().job!.version } }, actor.name);
  for (const next of ["ready", "shipped", "delivered"] as const) transition(order(), next);
  expect(order().status).toBe("delivered");
  // Online payment stays closed whatever the order is.
  expect(() => calculateOrder(saved.state, { ...input, payment: "paymob" }, seller)).toThrow();
});

test("a request sent from outside stays for review until the team records it", async () => {
  const { buyer, input } = fixture(true, true);
  saved.state.ownerReady = true;
  saved.state.config.settings.quoteRequestsEnabled = true;
  saved.state.uploads[0].sessionHash = buyer;
  saved.state.uploads[0].path = `${buyer}/${saved.state.uploads[0].id}`;
  saved.state.uploads[0].prelaunch = true;
  const guest: Partial<typeof input> & Omit<typeof input, "sourceQuote" | "confirmedTerms"> = { ...input };
  delete guest.sourceQuote;
  delete guest.confirmedTerms;
  const priced = calculateOrder(saved.state, guest, buyer);
  saved.state.orders.push({ ...priced, prelaunch: true, id: randomUUID(), number: "MT-FAKE000001", status: "design_review", history: [], customer: guest.customer, payment: "whatsapp" } as never);
  const order = saved.state.orders[0];
  expect(orderView(order, true, true).reviewOnly).toBe(true);
  expect(() => transition(order, "production")).toThrow(expect.objectContaining({ status: 403 }));
  await expect(saveBookEntry(saved.state.staff[0], { action: "payment.add", id: randomUUID(), orderId: order.id, kind: "in", amount: "5", method: "cash", day: shopDay(), note: "" }))
    .rejects.toMatchObject({ status: 403 });
});

test("the converted order keeps the choices of the accepted quotation and refuses different ones", async () => {
  const { actor, seller, input } = fixture(true, true);
  const state = saved.state;
  state.config.choiceGroups = [{
    id: "test-size", name: "المقاس", description: "", active: true, defaultValueId: "small",
    values: [["small", "صغير"], ["medium", "وسط"]].map(([id, label]) => ({
      id, label, hint: "", priceDelta: "0", paperId: "", finishingIds: [],
    })),
  }];
  state.config.products.find((item) => item.id === "business-cards")!.customerChoices =
    [{ groupId: "test-size" }] as typeof state.config.products[number]["customerChoices"];
  state.quotations![0].items[0].choices = [{
    groupId: "test-size", groupName: "المقاس", valueId: "medium", valueLabel: "وسط",
    priceDelta: "0", paperId: "", paperName: "", finishing: [],
  }];
  const attempt = (valueId: string) => {
    const next = { ...input, idempotencyKey: randomUUID(), lines: input.lines.map((line) => ({ ...line, selectedChoices: [{ groupId: "test-size", valueId }] })) };
    const priced = calculateOrder(saved.state, next, seller);
    return createOrder({ ...next, expectedTotal: priced.total, reviewId: reviewId(saved.state, priced) }, seller, actor);
  };
  await expect(attempt("small")).rejects.toMatchObject({ status: 409 });
  expect(saved.state.orders).toHaveLength(0);
  await attempt("medium");
  expect(orderView(saved.state.orders[0], false, true).lines[0].options).toContain("المقاس: وسط");
});
