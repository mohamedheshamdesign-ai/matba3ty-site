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
