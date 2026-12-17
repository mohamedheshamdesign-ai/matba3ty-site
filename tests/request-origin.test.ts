import { afterEach, beforeEach, expect, test, vi } from "vitest";

const provider = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: provider.createClient }));
import { guardOrigin } from "../src/lib/security";

const canonical = "https://www.matba3ty.store";
const review = "https://prelaunch-review--matba3ty-demo-f1562b86.netlify.app";
const alternate = "https://immutable.example.invalid";
const paths = ["/api/v1/uploads", "/api/v1/quotations", "/api/v1/auth", "/api/v1/admin/orders"];

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "true");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "false");
  vi.stubEnv("SITE_URL", canonical);
  vi.stubEnv("PRELAUNCH_PROJECT_REF", "lzsholmnnqjuloakzzjb");
  vi.stubEnv("PRELAUNCH_SERVICE_ROLE_KEY", "fictional-service-key-for-origin-tests");
  vi.stubEnv("PRELAUNCH_REVIEW_ORIGIN", undefined);
});
afterEach(() => { expect(provider.createClient).not.toHaveBeenCalled(); vi.unstubAllEnvs(); vi.clearAllMocks(); });

test.each(paths)("canonical Origin cannot authorize an alternate destination for %s", async path => {
  await expect(guardOrigin(new Request(alternate + path, {
    method: "POST", headers: { origin: canonical, host: "www.matba3ty.store", "x-forwarded-host": "www.matba3ty.store" },
  }))).rejects.toMatchObject({ status: 403 });
});

test("public mutations accept their canonical destination and matching Origin", async () => {
  await expect(guardOrigin(new Request(canonical + paths[0], { method: "POST", headers: { origin: canonical } }))).resolves.toBeUndefined();
});

test("review mutations require the explicitly configured destination and its own Origin", async () => {
  const request = new Request(review + paths[0], { method: "POST", headers: { origin: review } });
  await expect(guardOrigin(request)).rejects.toMatchObject({ status: 403 });
  vi.stubEnv("PRELAUNCH_REVIEW_ORIGIN", review);
  await expect(guardOrigin(request)).resolves.toBeUndefined();
  for (const [destination, origin] of [[canonical, review], [review, canonical], [alternate, canonical], [alternate, review]]) {
    await expect(guardOrigin(new Request(destination + paths[0], { method: "POST", headers: { origin } }))).rejects.toMatchObject({ status: 403 });
  }
});

test.each([undefined, "null", "https://unrelated.example.invalid"])("missing or unrelated Origin %j cannot authorize a public mutation", async origin => {
  await expect(guardOrigin(new Request(canonical + paths[0], { method: "POST", headers: origin ? { origin } : {} }))).rejects.toMatchObject({ status: 403 });
});

test("ordinary local operation retains configured origin validation", async () => {
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "false");
  vi.stubEnv("SITE_URL", "http://127.0.0.1:3100");
  await expect(guardOrigin(new Request("http://127.0.0.1:3100" + paths[0], {
    method: "POST", headers: { origin: "http://127.0.0.1:3100" },
  }))).resolves.toBeUndefined();
});

test("protected staging retains its configured origin requirement", async () => {
  const staging = "https://preview--fictional.netlify.app";
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "false");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "true");
  vi.stubEnv("SITE_URL", staging);
  vi.stubEnv("STAGING_PROJECT_REF", "hqaifsdftuchvtqsjyzf");
  vi.stubEnv("STAGING_PASSWORD", "fictional-staging-password-for-origin-tests");
  vi.stubEnv("STAGING_SERVICE_ROLE_KEY", "fictional-staging-service-key-for-origin-tests");
  await expect(guardOrigin(new Request(staging + paths[0], { method: "POST", headers: { origin: staging } }))).resolves.toBeUndefined();
  await expect(guardOrigin(new Request(staging + paths[0], { method: "POST", headers: { origin: canonical } }))).rejects.toMatchObject({ status: 403 });
});

test("fictional local demo without SITE_URL still requires its own Origin", async () => {
  const local = "http://127.0.0.1:3100";
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "false");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "false");
  vi.stubEnv("MATBA3TY_DEMO", "true");
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("SITE_URL", undefined);
  await expect(guardOrigin(new Request(local + paths[0], { method: "POST", headers: { origin: local } }))).resolves.toBeUndefined();
  await expect(guardOrigin(new Request(local + paths[0], { method: "POST", headers: { origin: canonical } }))).rejects.toMatchObject({ status: 403 });
});
