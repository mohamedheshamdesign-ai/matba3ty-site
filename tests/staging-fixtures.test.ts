import { afterEach, expect, test, vi } from "vitest";
import { stagingFixtures } from "../src/lib/staging-fixtures";
import { gate, validTicket } from "../src/lib/staging-access";
import { stagingConfig } from "../src/lib/staging-server";
import { checkBackup, shopBackup } from "../src/lib/backup";
import { publicCatalog } from "../src/lib/pricing";
import { paymobEnabled } from "../src/lib/payment-settings";
import { isDemo } from "../src/lib/storage";
import { randomBytes } from "node:crypto";
import { demoConfig } from "../src/lib/seed";
import { importedConfig } from "../src/lib/catalog-import";

const origin = "https://preview--testing.netlify.app";
const owner = { id: "30000000-0000-4000-8000-000000000001", role: "owner" as const, permissions: [], name: "Demo owner", active: true };
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

function configure() {
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_STAGING", "true");
  vi.stubEnv("STAGING_PROJECT_REF", "hqaifsdftuchvtqsjyzf");
  vi.stubEnv("SITE_URL", origin);
  vi.stubEnv("STAGING_PASSWORD", randomBytes(32).toString("hex"));
  vi.stubEnv("STAGING_SERVICE_ROLE_KEY", randomBytes(32).toString("hex"));
}

test("preview keeps the original catalog, private links, and unpaid orders", () => {
  configure();
  const {state, objects} = stagingFixtures(owner);
  expect(checkBackup(shopBackup(state))).toMatchObject({orders:6, quotations:3, uploads:14, distinctObjects:14});
  expect(state.config.products).toEqual([...demoConfig.products, ...importedConfig().products.filter(item => !["printing-business-cards","printing-flyers"].includes(item.id))]);
  // The preview's home page is what the shop shows on its own: eight cards.
  expect(state.config.settings.home?.featured).toHaveLength(8);
  expect(state.orders.every(order => order.payment === "cod" && !order.paymentVerified)).toBe(true);
  expect(state.orders.filter(order => order.job)).toHaveLength(3);
  expect(objects.map(object => object.path)).toEqual(state.uploads.map(file => file.path));
  expect(stagingFixtures(owner).state).toEqual(state);
  expect(publicCatalog(state.config)).toMatchObject({staging:true, demo:false, checkoutOpen:true, settings:{pricesVerified:false, transferEnabled:false}});
});

test("staging fails closed on missing or mixed settings", async () => {
  configure();
  expect(stagingConfig().url).toMatch(/\.supabase\.co$/);
  vi.stubEnv("MATBA3TY_DEMO", "true");
  vi.stubEnv("PAYMOB_VERIFIED", "true");
  expect(isDemo()).toBe(false);
  expect(paymobEnabled()).toBe(false);
  expect(() => stagingConfig()).toThrow();
  expect((await gate(new Request(origin),{origin,password:"",project:""}))?.status).toBe(503);
});

test("the private preview is pinned to its approved project", () => {
  configure();
  vi.stubEnv("STAGING_PROJECT_REF", "aaaaaaaaaaaaaaaaaaaa");
  expect(() => stagingConfig()).toThrow("Invalid private staging configuration");
  vi.stubEnv("STAGING_PROJECT_REF", "lzsholmnnqjuloakzzjb");
  expect(() => stagingConfig()).toThrow("Invalid private staging configuration");
});

test("the private gate covers the shop and API while allowing offline assets", async () => {
  configure();
  const headers = {host:new URL(origin).host};
  for (const path of ["/", "/admin", "/api/v1/catalog", "/api/v1/admin"]) {
    const response = await gate(new Request(origin + path, {headers}), stagingConfig());
    expect(response?.status).toBe(401);
    expect(response?.headers.get("x-robots-tag")).toContain("noindex");
  }
  const config = stagingConfig();
  for (const path of ["/robots.txt", "/manifest.webmanifest", "/sw.js", "/offline.html", "/shop/icon-180.png", "/shop/icon-192.png", "/shop/icon-512.png", "/fonts/arabic-regular.woff2", "/fonts/arabic-bold.woff2", "/fonts/latin-regular.woff2", "/fonts/latin-bold.woff2"]) {
    expect(await gate(new Request(origin + path, {headers}),config)).toBeUndefined();
  }
  expect((await gate(new Request(origin + "/sitemap.xml", {headers}),config))?.status).toBe(404);
  const login = await gate(new Request(origin,{method:"POST",headers:{origin,"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({password:config.password})}),config);
  expect(login?.status).toBe(303);
  const ticket = login?.headers.get("set-cookie")?.split(";")[0].split("=")[1];
  expect(await validTicket(config,ticket)).toBe(true);
  expect(await validTicket({...config, project:"b".repeat(20)},ticket)).toBe(false);
  vi.useFakeTimers();
  vi.setSystemTime(Date.now() + 13 * 3600 * 1000);
  expect(await validTicket(config,ticket)).toBe(false);
});

test.each(["SITE_URL", "STAGING_PROJECT_REF", "STAGING_PASSWORD", "STAGING_SERVICE_ROLE_KEY"])("missing %s blocks access to hosted state", name => {
  configure();
  vi.stubEnv(name, undefined);
  expect(() => stagingConfig()).toThrow("Invalid private staging configuration");
});
