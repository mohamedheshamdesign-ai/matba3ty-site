import { afterEach, expect, test, vi } from "vitest";
import { proxy } from "../src/proxy";
import { validHostedMode } from "../src/lib/deployment-policy";

const host = "matba3ty-site-git-fictional-review.vercel.app";
const origin = `https://${host}`;
const password = "fictional-vercel-preview-password-32-chars";
const project = "hqaifsdftuchvtqsjyzf";

afterEach(() => vi.unstubAllEnvs());

function preview() {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("VERCEL_URL", host);
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "false");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "true");
  vi.stubEnv("STAGING_PROJECT_REF", project);
  vi.stubEnv("STAGING_PASSWORD", password);
  vi.stubEnv("STAGING_SERVICE_ROLE_KEY", "fictional-preview-service-key-never-valid");
}

test("anonymous Vercel preview pages show the password gate and APIs stay private", async () => {
  preview();
  const page = await proxy(new Request(origin + "/") as never);
  expect(page?.status).toBe(401);
  expect(page?.headers.get("x-robots-tag")).toContain("noindex");
  expect(await page?.text()).toContain("كلمة مرور المعاينة");
  const api = await proxy(new Request(origin + "/api/v1/catalog") as never);
  expect(api?.status).toBe(401);
  const internal = await proxy(new Request(origin + "/_next/static/chunk.js") as never);
  expect(internal?.status).toBe(401);
});

test("Vercel preview password tickets are bound to the deployment host", async () => {
  preview();
  const response = await proxy(new Request(origin + "/admin", {
    method: "POST",
    headers: { origin, "content-type": "application/x-www-form-urlencoded" },
    body: `password=${encodeURIComponent(password)}`,
  }) as never);
  expect(response?.status).toBe(303);
  const cookie = response?.headers.get("set-cookie")?.split(";")[0];
  expect(cookie).toMatch(/^__Host-mt-preview=\d+\.[a-f0-9]{64}$/);
  const cookieHeaders = new Headers();
  cookieHeaders.set("cookie", cookie!);
  const allowed = await proxy(new Request(origin + "/api/v1/catalog", { headers: cookieHeaders }) as never);
  expect(allowed).toBeUndefined();
  const otherHost = await proxy(new Request("https://matba3ty-site-git-other-review.vercel.app/api/v1/catalog", {
    headers: cookieHeaders,
  }) as never);
  expect(otherHost?.status).toBe(403);
});

test("only a valid Vercel production prelaunch can pass through the project proxy", async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "true");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "false");
  expect(validHostedMode(false, true)).toBe(true);
  expect(await proxy(new Request("https://www.matba3ty.store/", { headers: { host: "www.matba3ty.store" } }) as never)).toBeUndefined();
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "false");
  vi.stubEnv("MATBA3TY_DEMO", "true");
  expect(validHostedMode(false, false)).toBe(false);
  expect((await proxy(new Request("https://www.matba3ty.store/") as never))?.status).toBe(503);
});

test("Vercel preview rejects production and ambiguous environment signals", async () => {
  preview();
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "false");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "true");
  expect(validHostedMode(false, true)).toBe(false);
  expect((await proxy(new Request(origin + "/") as never))?.status).toBe(503);
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "true");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "false");
  vi.stubEnv("CONTEXT", "production");
  expect(validHostedMode(true, false)).toBe(false);
  expect((await proxy(new Request(origin + "/") as never))?.status).toBe(503);
});

test("a partial Vercel signal cannot bypass the preview proxy", async () => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "false");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "true");
  expect((await proxy(new Request(origin + "/") as never))?.status).toBe(503);
});

test("production apex redirects 308 to www, preserving path and query", async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "true");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "false");
  const response = await proxy(new Request("https://matba3ty.store/cart?x=1", {
    headers: { host: "matba3ty.store" },
  }) as never);
  expect(response?.status).toBe(308);
  expect(response?.headers.get("location")).toBe("https://www.matba3ty.store/cart?x=1");
  // www, preview hosts and localhost never redirect.
  expect(await proxy(new Request("https://www.matba3ty.store/cart", {
    headers: { host: "www.matba3ty.store" },
  }) as never)).toBeUndefined();
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "false");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "true");
  vi.stubEnv("VERCEL_URL", host);
  vi.stubEnv("STAGING_PROJECT_REF", project);
  vi.stubEnv("STAGING_PASSWORD", password);
  vi.stubEnv("STAGING_SERVICE_ROLE_KEY", "fictional-preview-service-key-never-valid");
  const previewApex = await proxy(new Request("https://matba3ty.store/cart", {
    headers: { host: "matba3ty.store" },
  }) as never);
  expect(previewApex?.status).not.toBe(308);
});

test("branch-scoped demo preview passes the proxy with fake data only", async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("VERCEL_URL", host);
  vi.stubEnv("MATBA3TY_DEMO", "true");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "false");
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "false");
  expect(validHostedMode(false, false)).toBe(true);
  expect(await proxy(new Request(origin + "/") as never)).toBeUndefined();
  expect(await proxy(new Request(origin + "/admin") as never)).toBeUndefined();
});

test("a misconfigured preview explains itself instead of an empty 503", async () => {
  preview();
  vi.stubEnv("STAGING_PASSWORD", "");
  const response = await proxy(new Request(origin + "/") as never);
  expect(response?.status).toBe(503);
  expect(response?.headers.get("content-type")).toContain("text/html");
  expect(await response?.text()).toContain("معاينة غير مجهزة");
});
