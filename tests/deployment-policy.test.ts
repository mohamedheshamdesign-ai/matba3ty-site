import { afterEach, expect, test, vi } from "vitest";
import { validHostedMode } from "../src/lib/deployment-policy";

const provider = vi.hoisted(() => ({ createClient: vi.fn(), cookies: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: provider.createClient }));
vi.mock("next/headers", () => ({ cookies: provider.cookies }));
import { supabase } from "../src/lib/storage";
import { hasPreviewAccess } from "../src/lib/staging-server";
import { paymobEnabled } from "../src/lib/payment-settings";

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

test.each([
  ["production", false, true, true],
  ["production", true, false, false],
  ["production", false, false, false],
  ["deploy-preview", true, false, true],
  ["deploy-preview", false, true, false],
  ["deploy-preview", false, false, false],
  ["branch-deploy", true, false, true],
  ["branch-deploy", true, true, false],
  ["unknown", false, false, false],
  ["", false, true, false],
])("hosted context %s enforces staging=%s prelaunch=%s", (context, staging, prelaunch, allowed) => {
  expect(validHostedMode(staging, prelaunch, { CONTEXT: context, NETLIFY: "true" })).toBe(allowed);
});

test("ordinary local development remains available without hosting signals", () => {
  expect(validHostedMode(false, false, { NODE_ENV: "development" })).toBe(true);
  expect(validHostedMode(false, false, { CONTEXT: "dev", NODE_ENV: "development" })).toBe(true);
  expect(validHostedMode(false, false, { CONTEXT: "dev", NODE_ENV: "production" })).toBe(false);
  expect(validHostedMode(false, false, { NODE_ENV: "production" })).toBe(false);
  expect(validHostedMode(true, true, { NODE_ENV: "production" })).toBe(false);
  expect(validHostedMode(false, true, { NODE_ENV: "production" })).toBe(true);
});

test.each([
  ["production", false, true, true],
  ["production", true, false, false],
  ["production", false, false, false],
  ["production", true, true, false],
  ["preview", true, false, true],
  ["preview", false, true, false],
  ["preview", false, false, false],
  ["preview", true, true, false],
  ["development", false, true, false],
  ["unknown", false, true, false],
  ["", false, true, false],
])("Vercel %s requires staging=%s prelaunch=%s", (context, staging, prelaunch, allowed) => {
  expect(validHostedMode(staging, prelaunch, { VERCEL: "1", VERCEL_ENV: context, NODE_ENV: "production" })).toBe(allowed);
});

test.each([
  { VERCEL: "1" },
  { VERCEL_ENV: "production" },
  { VERCEL: "true", VERCEL_ENV: "production" },
  { VERCEL: "", VERCEL_ENV: "production" },
  { VERCEL: "1", VERCEL_ENV: "production", CONTEXT: "production" },
  { VERCEL: "1", VERCEL_ENV: "production", NETLIFY: "false" },
  { VERCEL: "1", VERCEL_ENV: "production", MATBA3TY_DEMO: "true" },
  { NETLIFY: "false", CONTEXT: "production" },
  { NETLIFY: "true", CONTEXT: "production", MATBA3TY_DEMO: "true" },
])("malformed or conflicting provider configuration fails closed: %j", environment => {
  expect(validHostedMode(false, true, environment)).toBe(false);
});

test("Vercel Preview rejects copied production authority before any provider access", async () => {
  vi.stubEnv("VERCEL", "1"); vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "false");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "true");
  vi.stubEnv("SITE_URL", "https://www.matba3ty.store");
  vi.stubEnv("PRELAUNCH_PROJECT_REF", "lzsholmnnqjuloakzzjb");
  vi.stubEnv("PRELAUNCH_SERVICE_ROLE_KEY", "fictional-production-key-never-valid".repeat(2));
  expect(() => supabase()).toThrow("Invalid hosted deployment mode");
  expect(await hasPreviewAccess()).toBe(false);
  expect(paymobEnabled()).toBe(false);
  expect(provider.createClient).not.toHaveBeenCalled();
  expect(provider.cookies).not.toHaveBeenCalled();
});

test("a local demo flag cannot bypass a Vercel production build", async () => {
  vi.stubEnv("VERCEL", "1"); vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("MATBA3TY_DEMO", "true");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "false");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "false");
  await expect(import("../next.config")).rejects.toThrow("Invalid hosted deployment mode");
});

test.each(["production", "deploy-preview", "branch-deploy", ""])(
  "missing hosted mode in %j denies before provider or cookie access and disables payment", async context => {
    vi.stubEnv("NETLIFY", "true"); vi.stubEnv("CONTEXT", context);
    vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "false");
    vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "false");
    vi.stubEnv("SUPABASE_URL", "https://fictional.example.invalid");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fictional-service-key");
    vi.stubEnv("SITE_URL", "https://fictional.example.invalid");
    vi.stubEnv("PAYMOB_SECRET_KEY", "fictional-secret");
    vi.stubEnv("PAYMOB_PUBLIC_KEY", "fictional-public");
    vi.stubEnv("PAYMOB_HMAC_SECRET", "fictional-hmac");
    vi.stubEnv("PAYMOB_INTEGRATION_ID", "1");
    vi.stubEnv("PAYMOB_VERIFIED", "true");
    expect(() => supabase()).toThrow("Invalid hosted deployment mode");
    expect(await hasPreviewAccess()).toBe(false);
    expect(paymobEnabled()).toBe(false);
    expect(provider.createClient).not.toHaveBeenCalled();
    expect(provider.cookies).not.toHaveBeenCalled();
  },
);

test("branch-scoped Vercel Preview demo is allowed, production demo never", () => {
  const demo = { VERCEL: "1", MATBA3TY_DEMO: "true", NODE_ENV: "production" };
  expect(validHostedMode(false, false, { ...demo, VERCEL_ENV: "preview" })).toBe(true);
  expect(validHostedMode(true, false, { ...demo, VERCEL_ENV: "preview" })).toBe(false);
  expect(validHostedMode(false, true, { ...demo, VERCEL_ENV: "preview" })).toBe(false);
  expect(validHostedMode(false, false, { ...demo, VERCEL_ENV: "production" })).toBe(false);
  expect(validHostedMode(false, false, { ...demo, VERCEL_ENV: "preview", MATBA3TY_DEMO: "false" })).toBe(false);
});
