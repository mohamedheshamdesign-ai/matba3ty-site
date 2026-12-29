import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { digest } from "../src/lib/security";
import { demoConfig } from "../src/lib/seed";
import type { State } from "../src/lib/storage";
import {
  customerView,
  decideQuote,
  findQuote,
  offerQuote,
  requestQuote,
  staffView,
} from "../src/lib/quotations";
import { quoteMessage } from "../src/components/quote-summary";
import { normalizePhone } from "../src/lib/client";
import { priceLine, engine } from "../src/lib/pricing";

const identity = digest("fake guest");
const id = randomUUID();
function sample(): State {
  return {
    config: structuredClone(demoConfig),
    orders: [],
    staff: [],
    audit: [],
    priceHistory: [],
    uploads: [
      {
        id,
        sessionHash: identity,
        name: "sample.pdf",
        path: "private",
        size: 100,
        mime: "application/pdf",
        purpose: "design",
        createdAt: new Date().toISOString(),
      },
    ],
  };
}
const item = {
  product: "flyers",
  quantity: 458,
  width: 123,
  height: 221,
  notes: "Fake job",
  files: [id],
};
const input = {
  key: randomUUID(),
  name: "Test Buyer",
  phone: "01000000000",
  destination: "Fake town 101",
  items: [item],
};
it("binds quote attachments once and returns a single reference on replay", () => {
  const state = sample();
  const first = requestQuote(state, input, identity);
  expect(() => requestQuote(state, input, digest('lost-session'))).toThrow();
  expect(requestQuote(state, input, identity)).toMatchObject({
    number: first.number,
  });
  expect(() =>
    requestQuote(state, { ...input, destination: "Different town" }, identity),
  ).toThrow();
  expect(state.quotations).toHaveLength(1);
  expect(state.uploads[0].quotationId).toBe(first.number);
  expect(() =>
    requestQuote(state, { ...input, key: randomUUID() }, identity),
  ).toThrow();
  expect(() =>
    findQuote(state, { number: first.number }, digest("other")),
  ).toThrow();
  const saved = findQuote(state, first, digest("other"));
  expect(staffView(saved).items[0].files).toEqual([id]);
  expect(JSON.stringify(customerView(saved))).not.toMatch(
    /token|sessionHash|phone|files|private/,
  );
  const text = decodeURIComponent(
    quoteMessage(customerView(saved), "201000000000"),
  );
  expect(text).toContain(first.number);
  expect(text).toContain("12.3 × 22.1 سم");
  expect(text).not.toContain(item.notes);
});
it("requires a current staff offer and never converts acceptance to production", () => {
  const state = sample();
  const { number } = requestQuote(state, input, identity);
  const choice = { number, decision: "accepted", version: 1 };
  expect(() => decideQuote(state, choice, identity)).toThrow();
  const offer = { number, total: "110.55", version: 1, message: "Fake offer" };
  expect(() =>
    offerQuote(state, { ...offer, total: "0.00" }, "test"),
  ).toThrow();
  offerQuote(state, offer, "test");
  expect(() => offerQuote(state, offer, "test")).toThrow();
  expect(() => decideQuote(state, choice, identity)).toThrow();
  expect(decideQuote(state, { ...choice, version: 2 }, identity).status).toBe(
    "accepted",
  );
  expect(state.orders).toHaveLength(0);
});
it("accepts Egyptian formatted phone numbers and rejects incomplete dimensions", () => {
  expect(normalizePhone("+20 100 000 0000")).toBe(input.phone);
  expect(normalizePhone("٠١٠٠٠٠٠٠٠٠٠")).toBe(input.phone);
  expect(() =>
    requestQuote(
      sample(),
      { ...input, items: [{ ...item, width: undefined }] },
      identity,
    ),
  ).toThrow();
});
it("keeps A5 demo flyers on the shared calculator across available weights and sides", () => {
  for (const paperId of ["coated-170", "coated-350"])
    for (const sides of [1, 2] as const) {
      const line = priceLine(demoConfig, {
        productId: "flyers",
        quantity: 500,
        paperId,
        sizeId: "a5",
        sides,
        finishingIds: [],
      });
      const result = engine.calculateQuote(
        line.snapshot.spec as Record<string, unknown>,
      );
      expect(line.cost).toBe(result.totals.cost);
      expect(line.snapshot.spec).toMatchObject({
        itemW: 148,
        itemH: 210,
        sides,
        qty: 500,
      });
    }
});
