import { afterEach, expect, test, vi } from "vitest";
import preview from "../netlify/edge-functions/preview.js";
import { cookie } from "../src/lib/staging-access";

const origin = "https://preview--fictional.netlify.app";
const previewEnvironment = {
  MATBA3TY_STAGING_GATE: "true",
  NEXT_PUBLIC_MATBA3TY_STAGING: "true",
  NEXT_PUBLIC_MATBA3TY_PRELAUNCH: "false",
  SITE_URL: origin,
  STAGING_PROJECT_REF: "a".repeat(20),
  STAGING_PASSWORD: "fictional-preview-password-for-tests",
};

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function invocation(environment: Record<string, string>, deployContext = "deploy-preview") {
  vi.stubGlobal("Netlify", { env: { get: (name: string) => environment[name] } });
  const next = vi.fn(async () => new Response("Fictional application"));
  return { next, deploy: { context: deployContext } };
}

test("explicit production mode serves the public storefront without a preview cookie", async () => {
  const context = invocation({
    MATBA3TY_STAGING_GATE: "false", NEXT_PUBLIC_MATBA3TY_STAGING: "false",
    NEXT_PUBLIC_MATBA3TY_PRELAUNCH: "true",
  }, "production");
  const response = await preview(new Request("https://shop.example/"), context);
  expect(response.status).toBe(200);
  expect(context.next).toHaveBeenCalledOnce();
});

test.each(["/", "/robots.txt", "/api/v1/catalog", "/admin", "/_next/static/fictional.js"])(
  "build flags alone cannot supply missing Edge runtime configuration on %s", async path => {
    vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "true");
    vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "false");
    vi.stubEnv("MATBA3TY_STAGING_GATE", "false");
    const context = invocation({}, "production");
    const response = await preview(new Request("https://shop.example" + path), context);
    expect(response.status).toBe(503);
    expect(await response.text()).toBe("");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive, nosnippet");
    expect(context.next).not.toHaveBeenCalled();
  },
);

test.each(["deploy-preview", "branch-deploy", "dev", ""])(
  "a public flag cannot bypass the gate in context %j", async deployContext => {
    const context = invocation({
      MATBA3TY_STAGING_GATE: "false", NEXT_PUBLIC_MATBA3TY_STAGING: "false",
      NEXT_PUBLIC_MATBA3TY_PRELAUNCH: "true",
    }, deployContext);
    expect((await preview(new Request(origin), context)).status).toBe(503);
    expect(context.next).not.toHaveBeenCalled();
  },
);

test.each([
  {},
  { ...previewEnvironment, MATBA3TY_STAGING_GATE: "false" },
  { ...previewEnvironment, MATBA3TY_STAGING_GATE: "" },
  { ...previewEnvironment, NEXT_PUBLIC_MATBA3TY_STAGING: "false" },
  { ...previewEnvironment, NEXT_PUBLIC_MATBA3TY_PRELAUNCH: "true" },
  { ...previewEnvironment, STAGING_PASSWORD: "" },
  { ...previewEnvironment, STAGING_PROJECT_REF: "" },
])("missing or contradictory preview settings fail closed", async environment => {
  const context = invocation(environment);
  const response = await preview(new Request(origin), context);
  expect(response.status).toBe(503);
  expect(response.headers.get("x-robots-tag")).toContain("noindex");
  expect(context.next).not.toHaveBeenCalled();
});

test("protected requests require an origin-bound ticket and retain noindex", async () => {
  const context = invocation(previewEnvironment);
  expect((await preview(new Request(origin), context)).status).toBe(401);
  expect(context.next).not.toHaveBeenCalled();
  const login = await preview(new Request(origin + "/admin", {
    method: "POST", headers: { origin, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ password: previewEnvironment.STAGING_PASSWORD }),
  }), context);
  expect(login.status).toBe(303);
  const ticket = login.headers.get("set-cookie")!.split(";")[0];
  expect(ticket).toContain(cookie);
  const response = await preview(new Request(origin + "/api/v1/catalog", {
    headers: { cookie: ticket },
  }), context);
  expect(response.status).toBe(200);
  expect(response.headers.get("x-robots-tag")).toContain("noindex");
  expect(context.next).toHaveBeenCalledOnce();
  const other = await preview(new Request("https://other.example/api/v1/catalog", {
    headers: { cookie: ticket },
  }), context);
  expect(other.status).toBe(403);
  expect(context.next).toHaveBeenCalledOnce();
});

test("a production deployment cannot accidentally become a password-protected preview", async () => {
  const context = invocation(previewEnvironment, "production");
  expect((await preview(new Request(origin), context)).status).toBe(503);
  expect(context.next).not.toHaveBeenCalled();
});
