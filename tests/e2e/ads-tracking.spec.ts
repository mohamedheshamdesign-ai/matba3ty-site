import type { BrowserContext, Page } from "@playwright/test";
import { expect, test } from "./staff-fixture";
import { fakePlatforms, openSection, setTracking } from "./helpers";

// Fake numbers, and no request ever leaves this computer: the platforms'
// scripts are answered here with an empty file, so what the shop said to each
// of them stays in its queue and can be read.
type Said = { meta: string[]; metaIds: string[]; ga4: string[]; tiktok: string[] };
async function closeTheOutside(page: Page, how: "empty" | "blocked" = "empty") {
  const outside: string[] = [];
  await page.context().route((url) => !["127.0.0.1", "localhost"].includes(url.hostname), (route) => {
    const url = route.request().url();
    if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(url)) return route.fulfill({ body: "blocked in tests" });
    outside.push(url);
    return how === "blocked" ? route.abort() : route.fulfill({ contentType: "text/javascript", body: "" });
  });
  return outside;
}
const said = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { fbq?: { queue: unknown[][] }; dataLayer?: ArrayLike<unknown>[]; ttq?: unknown[][] };
  const list = (args: ArrayLike<unknown>) => Array.from(args) as [string, string, unknown, { eventID?: string }];
  const meta = (w.fbq?.queue ?? []).map(list).filter(([kind]) => kind === "track");
  return {
    meta: meta.map(([, name]) => name), metaIds: meta.map((args) => args[3]?.eventID ?? ""),
    ga4: (w.dataLayer ?? []).map(list).filter(([kind]) => kind === "event").map(([, name]) => name),
    tiktok: Array.from(w.ttq ?? []).map(list).filter(([kind]) => kind === "track" || kind === "page").map(([kind, name]) => kind === "page" ? "page" : name),
  };
}) as Promise<Said>;
/** The scripts wait for a quiet page and come one by one. */
const scripts = (outside: string[], many = 3) => expect.poll(() => new Set(outside.filter((url) => /fbevents\.js|gtag\/js|pixel\/events\.js/.test(url))).size, { timeout: 15_000 }).toBe(many);
const count = (list: string[], name: string) => list.filter((item) => item === name).length;
const agree = (page: Page) => page.locator(".consent-bar").getByRole("button", { name: "قبول الكل" }).click();
/** The settings, opened from the footer, with these kinds switched on. */
async function choose(page: Page, wanted: string[]) {
  await page.locator(".footer").getByRole("button", { name: "إعدادات الكوكيز" }).click();
  const panel = page.getByRole("dialog", { name: "إعدادات الكوكيز" });
  for (const name of ["تحسين الموقع", "الإعلانات"]) await panel.getByRole("switch", { name }).setChecked(wanted.includes(name));
  await panel.getByRole("button", { name: "حفظ اختياراتي" }).click();
  await expect(panel).toHaveCount(0);
}
const product = "/products/business-cards";
const settingsRead = (page: Page) => page.waitForResponse((reply) => reply.url().endsWith("/api/v1/tracking-settings"));
const logOf = async (employee: BrowserContext) => (await (await employee.request.get("/api/v1/admin/tracking")).json()).log as { event_id: string; event: string; platform: string; channel: string; status: string }[];

test.beforeEach(({ employee }) => setTracking(employee, { platforms: fakePlatforms }));
test.afterEach(({ employee }) => setTracking(employee));

test("nothing leaves the shop before a yes, a no is kept, and the choice can be changed later", async ({ page }, info) => {
  const outside = await closeTheOutside(page);
  await page.goto(product);
  const bar = page.locator(".consent-bar");
  await expect(bar).toBeVisible();
  await page.screenshot({ path: info.outputPath("consent.png") });
  // Yes is the navy one, and every way to answer is easy to press.
  expect(await bar.getByRole("button", { name: "قبول الكل" }).evaluate((button) => getComputedStyle(button).backgroundColor)).toBe("rgb(23, 32, 57)");
  expect(await bar.getByRole("button").evaluateAll((all) => all.every((button) => button.clientHeight >= 44))).toBe(true);
  // The bar never lies over the price or the order button.
  const covered = await page.evaluate(() => {
    const box = document.querySelector(".consent-bar")!.getBoundingClientRect();
    return [...document.querySelectorAll(".sticky-order-bar.visible, .sticky-order-bar.visible *")].some((item) => {
      const other = item.getBoundingClientRect();
      return other.width > 0 && other.top < box.bottom && other.bottom > box.top;
    });
  });
  expect(covered).toBe(false);
  expect(outside).toEqual([]);
  expect((await page.context().cookies()).filter((cookie) => /^_|consent/.test(cookie.name))).toEqual([]);
  // Looking at the settings and leaving them is not an answer.
  await bar.getByRole("button", { name: "إعدادات الكوكيز" }).click();
  const panel = page.getByRole("dialog", { name: "إعدادات الكوكيز" });
  await expect(panel.getByRole("switch")).toHaveCount(2);
  for (const item of await panel.getByRole("switch").all()) await expect(item).not.toBeChecked();
  await page.screenshot({ path: info.outputPath("choices.png") });
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "إعدادات الكوكيز" })).toBeFocused();
  // Closing the bar keeps the necessary ones only.
  await bar.getByRole("button", { name: /الاكتفاء بالكوكيز الضرورية/ }).click();
  await expect(bar).toBeHidden();
  const read = settingsRead(page);
  await page.reload();
  await read;
  const again = page.locator(".footer").getByRole("button", { name: "إعدادات الكوكيز" });
  await expect(again).toBeVisible();
  await expect(bar).toBeHidden();
  expect(outside).toEqual([]);
  await again.click();
  await panel.getByRole("button", { name: "قبول الكل" }).click();
  await scripts(outside);
  // Changing back to no opens a clean page without the scripts, and without
  // the numbers they wrote.
  await page.evaluate(() => { document.cookie = "_fbp=fb.1.1700000000000.1234; Path=/"; });
  await Promise.all([page.waitForEvent("load"), choose(page, [])]);
  await expect(page.locator("head script[src^='https:']")).toHaveCount(0);
  expect((await page.context().cookies()).filter((cookie) => cookie.name === "_fbp")).toEqual([]);
});

test("each kind opens its own platforms and no other, and the choice is kept", async ({ page }) => {
  const outside = await closeTheOutside(page);
  await page.goto(`${product}?fbclid=IwAR-fictional-click`);
  await expect(page.locator(".consent-bar")).toBeVisible();
  await choose(page, ["تحسين الموقع"]);
  await expect(page.locator(".consent-bar")).toHaveCount(0);
  await scripts(outside, 1);
  await page.waitForTimeout(1500);
  expect(outside.filter((url) => !url.includes("googletagmanager"))).toEqual([]);
  // Google hears that ads were not agreed to, and the ad's number is not kept.
  const google = () => page.evaluate(() => JSON.stringify(((window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer).map((item) => Array.from(item)).filter(([kind, what]) => kind === "consent" && what === "update")));
  expect(await google()).toContain('"ad_storage":"denied"');
  expect(await google()).toContain('"analytics_storage":"granted"');
  expect(await page.evaluate(() => localStorage.getItem("mt_clicks"))).toBeNull();
  // Ads alone: Google Analytics goes, the two ad platforms come.
  outside.length = 0;
  await Promise.all([page.waitForEvent("load"), choose(page, ["الإعلانات"])]);
  await scripts(outside, 2);
  await page.waitForTimeout(1500);
  expect(outside.filter((url) => url.includes("googletagmanager"))).toEqual([]);
  await page.locator(".footer").getByRole("button", { name: "إعدادات الكوكيز" }).click();
  const panel = page.getByRole("dialog", { name: "إعدادات الكوكيز" });
  await expect(panel.getByRole("switch", { name: "الإعلانات" })).toBeChecked();
  await expect(panel.getByRole("switch", { name: "تحسين الموقع" })).not.toBeChecked();
});

test("without the question, a no still closes what is already open", async ({ page, employee }) => {
  await setTracking(employee, { platforms: fakePlatforms, consent: { mode: "always" } });
  const outside = await closeTheOutside(page);
  await page.goto("/contact");
  await scripts(outside);
  await Promise.all([page.waitForEvent("load"), choose(page, [])]);
  const read = settingsRead(page);
  await page.reload();
  await read;
  await expect(page.locator("head script[src^='https:']")).toHaveCount(0);
  expect(await page.evaluate(() => "fbq" in window)).toBe(false);
});

test("each page is counted once, each action once, and the server's copy carries the same number", async ({ page, employee }) => {
  const outside = await closeTheOutside(page);
  await page.goto(`${product}?fbclid=IwAR-fictional-click`);
  await agree(page);
  await expect.poll(async () => (await said(page)).meta).toEqual(["PageView", "ViewContent"]);
  // Said before any script was there, and kept for it.
  await scripts(outside);
  expect(outside.filter((url) => url.includes("fbevents.js"))).toHaveLength(1);
  expect(outside.filter((url) => url.includes("googletagmanager"))).toHaveLength(1);
  const sent = page.waitForRequest((request) => request.url().endsWith("/api/v1/tracking-event"));
  await page.getByRole("button", { name: "أضف إلى السلة" }).first().click();
  const body = (await sent).postDataJSON();
  expect(body).toMatchObject({ name: "add_to_cart", productId: "business-cards", clicks: { fbclid: "IwAR-fictional-click" } });
  expect(body.page).not.toContain("?");
  let now = await said(page);
  expect(now.metaIds[now.meta.indexOf("AddToCart")]).toBe(body.eventId);
  expect(now.ga4).toEqual(["view_item", "add_to_cart"]);
  expect(now.tiktok).toEqual(["page", "ViewContent", "AddToCart"]);
  // Moving inside the shop keeps the page: one more page view, not two.
  await page.locator('a[href="/cart"]:visible').first().click();
  await expect(page).toHaveURL(/\/cart/);
  await expect.poll(async () => count((await said(page)).meta, "PageView")).toBe(2);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(product));
  await expect.poll(async () => count((await said(page)).meta, "PageView")).toBe(3);
  now = await said(page);
  expect(count(now.meta, "AddToCart")).toBe(1);
  expect(count(now.tiktok, "page")).toBe(3);
  await expect.poll(async () => (await logOf(employee)).filter((row) => row.event_id === body.eventId).map((row) => `${row.platform} ${row.channel}`).sort())
    .toEqual(["ga4 browser", "meta browser", "tiktok browser"]);
});

test("the order opens in WhatsApp and is one lead, a question is a contact, with every tracker blocked", async ({ page, employee }, info) => {
  const outside = await closeTheOutside(page, "blocked");
  await page.goto(product);
  await agree(page);
  await expect.poll(async () => (await said(page)).meta).toContain("ViewContent");
  await scripts(outside);
  const recorded = page.waitForRequest((request) => request.url().endsWith("/api/v1/whatsapp-leads"));
  const [chat] = await Promise.all([page.waitForEvent("popup"), page.getByRole("link", { name: /أكد على واتساب/ }).locator("visible=true").first().click()]);
  expect(chat.url()).toMatch(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//);
  const body = (await recorded).postDataJSON(), id = body.tracking.eventId;
  let now = await said(page);
  expect(count(now.meta, "Lead")).toBe(1);
  expect(count(now.meta, "Contact")).toBe(0);
  expect(now.metaIds[now.meta.indexOf("Lead")]).toBe(id);
  await expect.poll(async () => (await logOf(employee)).find((row) => row.event_id === id && row.platform === "meta")).toMatchObject({ event: "lead", channel: "browser", status: "failed" });
  // The same order pressed again is recorded by the shop as the same one, and
  // told to no platform a second time.
  await chat.close();
  const repeated = page.waitForRequest((request) => request.url().endsWith("/api/v1/whatsapp-leads"));
  await Promise.all([page.waitForEvent("popup"), page.getByRole("link", { name: /أكد على واتساب/ }).locator("visible=true").first().click()]);
  const second = (await repeated).postDataJSON();
  expect(second.code).toBe(body.code);
  expect(second.tracking).toBeUndefined();
  expect(count((await said(page)).meta, "Lead")).toBe(1);
  await page.goto("/contact");
  await expect.poll(async () => (await said(page)).meta).toContain("PageView");
  await Promise.all([page.waitForEvent("popup"), page.locator('main a[href*="wa.me"]').first().click()]);
  now = await said(page);
  expect(count(now.meta, "Lead")).toBe(0);
  expect(count(now.meta, "Contact")).toBe(1);
  await info.attach("log", { body: JSON.stringify((await logOf(employee)).slice(0, 10), null, 1) });
});

test("following an order and the dashboard open without anything from outside", async ({ page }) => {
  const outside = await closeTheOutside(page);
  await page.goto("/");
  await agree(page);
  await scripts(outside);
  for (const [path, seen] of [["/track", "main h1"], ["/admin", "main.login"]]) {
    outside.length = 0;
    const answer = await page.goto(path);
    expect(answer!.headers()["content-security-policy"]).not.toMatch(/https:/);
    await expect(page.locator(seen)).toBeVisible();
    await page.waitForTimeout(1200);
    expect(outside, path).toEqual([]);
    expect(await page.evaluate(() => "fbq" in window || "gtag" in window || "ttq" in window), path).toBe(false);
  }
  // From the shop too: the link is a full page load, so no script comes along.
  await page.goto("/contact");
  await page.locator('a[href="/track"]:visible').first().click();
  await expect(page).toHaveURL(/\/track$/);
  await expect(page.locator("main h1")).toBeVisible();
  expect(await page.evaluate(() => "fbq" in window || "gtag" in window)).toBe(false);
  // And back into the shop, where measuring may begin again.
  outside.length = 0;
  await page.locator('a[href="/"]:visible').first().click();
  await expect(page).toHaveURL(/:\d+\/$/);
  await scripts(outside);
});

test("the owner links a platform in the dashboard, and a wrong number says so", async ({ employee }, info) => {
  await setTracking(employee);
  const page = await employee.newPage();
  await page.goto("/admin");
  await openSection(page, "ads");
  const snap = page.getByRole("region", { name: /سناب شات/ });
  await expect(snap).toContainText("مش مربوط");
  await snap.getByRole("button", { name: "اربط" }).click();
  const number = snap.getByLabel("رقم البيكسل");
  await number.fill("not a number");
  await number.blur();
  await expect(snap.getByRole("alert")).toContainText("شكله مش مظبوط");
  await number.fill(" 0A1B2C3D-1111-2222-3333-444455556666 ");
  await number.blur();
  await expect(page.getByText("اتحفظ. هيظهر في المتجر خلال دقيقة.")).toBeVisible();
  await expect(snap).toContainText("مربوط، لسه مفيش حدث");
  const open = await (await employee.request.get("/api/v1/tracking-settings")).json();
  expect(open.platforms).toEqual({ snapchat: ["0a1b2c3d-1111-2222-3333-444455556666"] });
  for (const tab of ["المنصات", "الأحداث", "إثبات الدومين", "كتالوج المنتجات", "الخصوصية", "السجل", "روابط الحملات"]) {
    await page.getByRole("navigation", { name: "أجزاء الإعلانات والتتبّع" }).getByRole("button", { name: tab }).click();
    await expect(page.locator(".ads .panel, .ads table, .ads .empty, .ads fieldset").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), tab).toBe(true);
    await page.screenshot({ path: info.outputPath(`ads-${tab}.png`), fullPage: true });
  }
  await page.close();
});

test("a no after adding to the cart asks the server to forget that press", async ({ page }) => {
  await closeTheOutside(page);
  await page.goto(product);
  await agree(page);
  const sent = page.waitForRequest((request) => request.url().endsWith("/api/v1/tracking-event") && request.method() === "POST");
  await page.getByRole("button", { name: "أضف إلى السلة" }).first().click();
  const { eventId } = (await sent).postDataJSON();
  const forgotten = page.waitForRequest((request) => request.url().endsWith("/api/v1/tracking-event") && request.method() === "DELETE");
  await choose(page, []);
  expect((await forgotten).postDataJSON().eventIds).toContain(eventId);
});

test("a search for a phone number never shares a page with the platforms' scripts", async ({ page, employee }) => {
  await setTracking(employee, { platforms: fakePlatforms, consent: { mode: "always" } });
  const outside = await closeTheOutside(page);
  const search = `/products?q=${encodeURIComponent("كروت 01000000000")}`;
  await page.goto(search);
  // Leaving opens a new page, so going back cannot bring the old address to
  // a script that is already there.
  await Promise.all([page.waitForEvent("load"), page.locator('.footer a[href="/contact"], a[href="/contact"]').last().click()]);
  await expect(page).toHaveURL(/\/contact/);
  await page.evaluate(() => { history.back(); });
  await expect(page).toHaveURL(/q=/);
  expect(await page.evaluate(() => "gtag" in window)).toBe(false);
  expect(outside).toEqual([]);
});
