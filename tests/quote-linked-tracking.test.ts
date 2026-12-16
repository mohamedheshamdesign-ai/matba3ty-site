import { randomUUID } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { stagingFixtures } from "../src/lib/staging-fixtures";
import { trackedOrder } from "../src/lib/tracking";
import { digest } from "../src/lib/security";

afterEach(() => vi.unstubAllEnvs());
test("accepted-quotation capability requires unique reciprocal versioned links and never authorizes payment consumers", () => {
  const actor = { id: randomUUID(), role: "owner" as const, permissions: [], name: "Fictional owner", active: true };
  const state = stagingFixtures(actor).state;
  const order = state.orders[0], quote = state.quotations![0];
  order.salesAgent = actor.name;
  order.sessionHash = digest("fictional seller");
  order.sourceQuote = { number: quote.number, version: 3 };
  quote.version = 3; quote.status = "accepted"; quote.orderNumber = order.number;
  const token = randomUUID(); quote.tokenHash = digest(token);
  const input = { number: order.number, token: "", sourceQuote: { number: quote.number, token } };
  expect(() => trackedOrder(state, input, "unrelated")).toThrow();
  expect(trackedOrder(state, input, "unrelated", true)).toBe(order);
  expect(trackedOrder(state, { ...input, sourceQuote: { number: quote.number, token: "" } }, quote.sessionHash, true)).toBe(order);
  expect(() => trackedOrder(state, { ...input, sourceQuote: { number: quote.number, token: "" } }, order.sessionHash, true)).toThrow();
  for (const changes of [{ status: "pending" as const }, { version: 4 }, { orderNumber: "MT-UNRELATED" }]) {
    const original = structuredClone(quote); Object.assign(quote, changes);
    expect(() => trackedOrder(state, input, "unrelated", true)).toThrow();
    Object.assign(quote, original);
  }
  state.orders.push({ ...order, id: randomUUID(), number: "MT-OTHER" });
  expect(() => trackedOrder(state, input, "unrelated", true)).toThrow(); state.orders.pop();
  state.quotations!.push({ ...quote });
  expect(() => trackedOrder(state, input, "unrelated", true)).toThrow(); state.quotations!.pop();
  order.prelaunch = true;
  expect(() => trackedOrder(state, input, "unrelated", true)).toThrow();
  quote.prelaunch = true;
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "true");
  expect(trackedOrder(state, input, "unrelated", true)).toBe(order);
});
