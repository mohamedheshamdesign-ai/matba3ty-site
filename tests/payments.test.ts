import { createHmac, randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  intention,
  paymobEnabled,
  settle,
  verifyNotification,
} from "../src/lib/paymob";
import type { Order, State } from "../src/lib/storage";

const fakeKey = randomUUID();
const order = {
  id: "fake",
  number: "MT-FAKE",
  status: "new",
  payment: "paymob",
  paymentVerified: false,
  providerOrder: 99,
  total: "120.55",
  customer: {
    name: "Fake Buyer",
    phone: "01000000000",
    email: "fake@example.invalid",
    address: "Fake test street",
  },
} as Order;
beforeEach(() => {
  for (const [key, value] of Object.entries({
    MATBA3TY_DEMO: "false",
    PAYMOB_VERIFIED: "true",
    PAYMOB_HMAC_SECRET: fakeKey,
    PAYMOB_SECRET_KEY: randomUUID(),
    PAYMOB_PUBLIC_KEY: randomUUID(),
    PAYMOB_INTEGRATION_ID: "33",
    SITE_URL: "https://fake.example.invalid",
  }))
    vi.stubEnv(key, value);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("requires explicit verification and disables provider payments in local demo", () => {
  expect(paymobEnabled()).toBe(true);
  vi.stubEnv("PAYMOB_VERIFIED", "false");
  expect(paymobEnabled()).toBe(false);
  vi.stubEnv("PAYMOB_VERIFIED", "true");
  vi.stubEnv("MATBA3TY_DEMO", "true");
  expect(paymobEnabled()).toBe(false);
});
it("uses the saved EGP total in minor units when preparing checkout", async () => {
  let amount = 0;
  vi.stubGlobal("fetch", async (_: string, options: { body: string }) => {
    amount = JSON.parse(options.body).amount;
    return Response.json({
      client_secret: randomUUID(),
      amount,
      currency: "EGP",
      intention_order_id: 99,
    });
  });
  const response = await intention(order);
  expect(amount).toBe(12055);
  expect(new URL(response.url).hostname).toBe("accept.paymob.com");
});
it("binds signed transactions to the matching provider ID and amount, once", () => {
  const event = {
    type: "TRANSACTION",
    obj: {
      amount_cents: 12055,
      created_at: "test-date",
      currency: "EGP",
      error_occured: false,
      has_parent_transaction: false,
      id: 12,
      integration_id: 33,
      is_3d_secure: true,
      is_auth: false,
      is_capture: false,
      is_refunded: false,
      is_standalone_payment: true,
      is_voided: false,
      order: { id: 99 },
      owner: 1,
      pending: false,
      source_data: { pan: "test", sub_type: "fake", type: "card" },
      success: true,
    },
  };
  const signature = createHmac("sha512", fakeKey)
    .update(
      "12055test-dateEGPfalsefalse1233truefalsefalsefalsetruefalse991falsetestfakecardtrue",
    )
    .digest("hex");
  const t = verifyNotification(event, signature);
  const state = {
    orders: [structuredClone(order)],
    audit: [],
  } as unknown as State;
  expect(() =>
    verifyNotification(
      { ...event, obj: { ...event.obj, amount_cents: 10 } },
      signature,
    ),
  ).toThrow();
  expect(() => settle(state, { ...t, amount_cents: 10 })).toThrow();
  expect(() => settle(state, { ...t, order: { id: 100 } })).toThrow();
  settle(state, { ...t, pending: true });
  settle(state,{...t,is_capture:false,is_standalone_payment:false});
  expect(state.orders[0].paymentVerified).toBe(false);
  settle(state, t);
  settle(state, t);
  expect(state.orders[0].paymentVerified).toBe(true);
  expect(state.audit).toHaveLength(1);
  settle(state, { ...t, is_refunded: true });
  settle(state, { ...t, is_refunded: true });
  expect(state.orders[0].paymentVerified).toBe(false);
  expect(state.audit).toHaveLength(2);
  const early = {orders:[structuredClone(order)],audit:[]} as unknown as State;
  settle(early,{...t,is_voided:true,is_standalone_payment:false});
  expect(()=>settle(early,t)).toThrow();
  expect(early.orders[0].paymentVerified).toBe(false);
});
