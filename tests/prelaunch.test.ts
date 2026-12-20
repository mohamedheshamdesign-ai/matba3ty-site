import { randomUUID } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { prelaunchConfig } from "../src/lib/prelaunch-server";
import { stagingConfig } from "../src/lib/staging-server";
import { stagingFixtures } from "../src/lib/staging-fixtures";
import { calculateOrder, transition } from "../src/lib/orders";
import { customerAction, trackedOrder } from "../src/lib/tracking";
import { findQuote, requestQuote } from "../src/lib/quotations";
import { publicCatalogForState, publicQuote } from "../src/lib/pricing";
import { canAcceptRequests, requireCustomerRequests } from "../src/lib/storage";
import { paymobEnabled } from "../src/lib/payment-settings";
import { saveJob } from "../src/lib/job-management";
import { digest } from "../src/lib/security";
import { cleanProductionState } from "../src/lib/production-initialization";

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

test("customer quote intake stays closed until the owner changes the first password and enables requests", () => {
  const state = configured();
  const initialQuoteCount = state.quotations?.length ?? 0;
  const input = {
    key: randomUUID(), name: "Fictional buyer", phone: "01012345678", destination: "Fictional destination",
    items: [{ product: state.config.products[0].id, quantity: 100, notes: "Fictional job", files: [] }],
  };
  expect(canAcceptRequests(state)).toBe(false);
  expect(publicCatalogForState(state).requestsOpen).toBe(false);
  expect(() => requestQuote(state, input, "fictional-guest-session")).toThrow();
  expect(state.quotations ?? []).toHaveLength(initialQuoteCount);

  state.ownerReady = true;
  expect(canAcceptRequests(state)).toBe(false);
  state.config.settings.quoteRequestsEnabled = true;
  expect(canAcceptRequests(state)).toBe(true);
  expect(publicCatalogForState(state).requestsOpen).toBe(true);
  expect(requestQuote(state, input, "fictional-guest-session")).toMatchObject({ prelaunch: true, status: "pending" });

  state.config.settings.quoteRequestsEnabled = false;
  expect(() => requireCustomerRequests(state)).toThrow();
});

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

test("Vercel private staging binds its runtime password gate to its own deployment host", () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("VERCEL_URL", "matba3ty-site-git-fictional-review.vercel.app");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "false");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "true");
  vi.stubEnv("SITE_URL", "https://preview--matba3ty-demo-f1562b86.netlify.app");
  vi.stubEnv("STAGING_PROJECT_REF", "hqaifsdftuchvtqsjyzf");
  vi.stubEnv("STAGING_PASSWORD", "fictional-preview-password-for-vercel-tests");
  vi.stubEnv("STAGING_SERVICE_ROLE_KEY", "fictional-preview-key-for-vercel-tests-only");
  expect(stagingConfig().origin).toBe("https://matba3ty-site-git-fictional-review.vercel.app");
  vi.stubEnv("VERCEL_URL", "another-project-git-fictional-review.vercel.app");
  expect(stagingConfig).toThrow("Invalid private staging configuration");
  vi.stubEnv("VERCEL_URL", "matba3ty-site-git-fictional-review.vercel.app");
  vi.stubEnv("VERCEL_ENV", "production");
  expect(stagingConfig).toThrow("Invalid private staging configuration");
});

test("prelaunch shows prices while intake stays gated until owner setup completes", () => {
  const state = configured();
  const line = state.orders[0].lines[0].input;
  const pausedCatalog = publicCatalogForState(state);
  expect(pausedCatalog.products).toHaveLength(0);
  expect(pausedCatalog.inquiries).toHaveLength(25);
  expect(pausedCatalog).toMatchObject({ requestsOpen: false, checkoutOpen: false });
  // Price display is live from launch; only intake/checkout stay gated.
  expect(publicQuote(state.config, line, false)).toMatchObject({ estimate: true, currency: "EGP" });
  expect(() => calculateOrder(state, { lines: state.orders[0].lines.map(item => item.input), customer: state.orders[0].customer,
    shippingId: state.config.shipping[0].id, payment: "cod", idempotencyKey: randomUUID(), discountCode: "" }, state.orders[0].sessionHash)).toThrow();

  state.ownerReady = true;
  state.config.settings.quoteRequestsEnabled = true;
  state.config.settings.pricesVerified = true;
  state.config.settings.transferEnabled = true;
  state.config.settings.transferInstructions = "Fictional private instruction";
  const catalog = publicCatalogForState(state);
  expect(catalog.products).toHaveLength(4);
  expect(catalog.inquiries).toHaveLength(21);
  expect(catalog).toMatchObject({ demo: false, staging: false, prelaunch: true, requestsOpen: true, checkoutOpen: true,
    settings: { pricesVerified: false, transferEnabled: false, transferInstructions: "", whatsapp: "201515775759", email: "" } });
  expect(publicQuote(state.config, line, true)).toMatchObject({ estimate: true, currency: "EGP" });
  vi.stubEnv("PAYMOB_VERIFIED", "true");
  expect(paymobEnabled()).toBe(false);
  const order = state.orders[0];
  expect(() => calculateOrder(state, { lines: order.lines.map(line => line.input), customer: order.customer,
    shippingId: state.config.shipping[0].id, payment: "transfer", idempotencyKey: randomUUID(), discountCode: "" }, order.sessionHash)).toThrow();
});

test("production placeholder stays inquiry-only even if setup flags are changed without production inputs", () => {
  const fixture = configured();
  const line = fixture.orders[0].lines[0].input;
  const state = cleanProductionState();
  state.staff = [fixture.staff[0]];
  state.ownerReady = true;
  state.config.settings.quoteRequestsEnabled = true;
  // A settings flag alone cannot turn the intentionally empty production catalog into a price list.
  state.config.settings.pricesVerified = true;
  const catalog = publicCatalogForState(state);
  expect(catalog.requestsOpen).toBe(true);
  expect(catalog.checkoutOpen).toBe(false);
  expect(catalog.products).toHaveLength(0);
  expect(catalog.inquiries).toHaveLength(147);
  expect(() => publicQuote(state.config, line, true)).toThrow();
  expect(() => calculateOrder(state, {
    lines: [line], customer: fixture.orders[0].customer,
    shippingId: fixture.config.shipping[0].id, payment: "cod", idempotencyKey: randomUUID(), discountCode: "",
  }, fixture.orders[0].sessionHash)).toThrow();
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
