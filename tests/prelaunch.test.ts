import { randomUUID } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { prelaunchConfig } from "../src/lib/prelaunch-server";
import { stagingConfig } from "../src/lib/staging-server";
import { stagingFixtures } from "../src/lib/staging-fixtures";
import { calculateOrder, transition } from "../src/lib/orders";
import { customerAction, trackedOrder } from "../src/lib/tracking";
import { findQuote } from "../src/lib/quotations";
import { publicCatalog } from "../src/lib/pricing";
import { paymobEnabled } from "../src/lib/payment-settings";
import { saveJob } from "../src/lib/job-management";
import { digest } from "../src/lib/security";

afterEach(() => vi.unstubAllEnvs());
function configured() {
  // Build the unchanged private fixture before entering the public mode under test.
  const actor = { id: randomUUID(), role: "owner" as const, permissions: [], name: "Fictional owner", active: true };
  const state = stagingFixtures(actor).state;
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "true");
  vi.stubEnv("SITE_URL", "https://www.matba3ty.store");
  vi.stubEnv("PRELAUNCH_PROJECT_REF", "lzsholmnnqjuloakzzjb");
  vi.stubEnv("PRELAUNCH_SERVICE_ROLE_KEY", randomUUID());
  return state;
}

test("public pre-launch uses only its identified persistent backend and rejects mixed modes", () => {
  configured();
  expect(prelaunchConfig()).toMatchObject({ origin: "https://www.matba3ty.store", project: "lzsholmnnqjuloakzzjb" });
  vi.stubEnv("PRELAUNCH_PROJECT_REF", "b".repeat(20));
  expect(prelaunchConfig).toThrow();
  vi.stubEnv("PRELAUNCH_PROJECT_REF", "hqaifsdftuchvtqsjyzf");
  expect(prelaunchConfig).toThrow();
  vi.stubEnv("PRELAUNCH_PROJECT_REF", "lzsholmnnqjuloakzzjb");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "true");
  expect(prelaunchConfig).toThrow();
  expect(stagingConfig).toThrow();
});

test("private staging rejects the production project before creating a client", () => {
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "false");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "true");
  vi.stubEnv("SITE_URL", "https://preview--fictional.netlify.app");
  vi.stubEnv("STAGING_PROJECT_REF", "lzsholmnnqjuloakzzjb");
  vi.stubEnv("STAGING_PASSWORD", "fictional-preview-password-for-local-tests");
  vi.stubEnv("STAGING_SERVICE_ROLE_KEY", "fictional-preview-service-key-for-local-tests");
  expect(stagingConfig).toThrow("Invalid private staging configuration");
  vi.stubEnv("STAGING_PROJECT_REF", "hqaifsdftuchvtqsjyzf");
  expect(stagingConfig().project).toBe("hqaifsdftuchvtqsjyzf");
});

test("estimates retain catalog and prices but cannot expose payment instructions", () => {
  const state = configured();
  state.config.settings.pricesVerified = true;
  state.config.settings.transferEnabled = true;
  state.config.settings.transferInstructions = "Fictional private instruction";
  const catalog = publicCatalog(state.config);
  expect(catalog.products).toHaveLength(4);
  expect(catalog.inquiries).toHaveLength(21);
  expect(catalog).toMatchObject({ demo: false, staging: false, prelaunch: true, checkoutOpen: true,
    settings: { pricesVerified: false, transferEnabled: false, transferInstructions: "", whatsapp: "", email: "" } });
  vi.stubEnv("PAYMOB_VERIFIED", "true");
  expect(paymobEnabled()).toBe(false);
  const order = state.orders[0];
  expect(() => calculateOrder(state, { lines: order.lines.map(line => line.input), customer: order.customer,
    shippingId: state.config.shipping[0].id, payment: "transfer", idempotencyKey: randomUUID(), discountCode: "" }, order.sessionHash)).toThrow();
});

test("known fixture sessions and codes cannot retrieve private preview records from the public host", () => {
  const state = configured();
  const order = state.orders[0];
  const quote = state.quotations![0];
  const token = randomUUID();
  order.tokenHash = digest(token);
  quote.tokenHash = digest(token);
  const original = JSON.stringify(state);
  expect(() => trackedOrder(state, { number: order.number, token }, order.sessionHash)).toThrow();
  expect(() => findQuote(state, { number: quote.number, token }, quote.sessionHash)).toThrow();
  expect(JSON.stringify(state)).toBe(original);
  order.prelaunch = true;
  quote.prelaunch = true;
  expect(trackedOrder(state, { number: order.number, token }, "other")).toBe(order);
  expect(findQuote(state, { number: quote.number, token }, "other")).toBe(quote);
});

test("pre-launch requests cannot become production, fulfilment or customer-approved jobs after promotion", () => {
  const state = configured();
  const order = state.orders[0];
  order.prelaunch = true;
  order.status = "approved";
  const before = JSON.stringify(order);
  for (const status of ["approved", "production", "ready", "shipped", "delivered"] as const)
    expect(() => transition(order, status)).toThrow();
  expect(JSON.stringify(order)).toBe(before);
  order.status = "new";
  transition(order, "design_review");
  order.tokenHash = digest("fictional-code");
  expect(() => customerAction(state, { number: order.number, token: "fictional-code", action: "approve", proofId: randomUUID() }, "other")).toThrow();
  expect(() => saveJob(state, { kind: "job", number: order.number, value: {
    assignee: "Fictional operator", due: "", priority: "normal", notes: "", checked: true, version: order.job?.version ?? 0,
  } }, "Fictional owner")).toThrow();
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", undefined);
  order.status = "approved";
  expect(() => transition(order, "production")).toThrow();
});
