import { expect, test } from "@playwright/test";

test("lists of products, trades and guides explain themselves to people and to search engines", async ({ page }) => {
  for (const path of ["/categories/cards", "/products?sector=restaurants"]) {
    await page.goto(path);
    const advice = page.locator(".landing-advice");
    // Restaurants read how to choose before the products, the rest after them.
    const above = path.includes("restaurants");
    await expect(page.locator(above ? ".landing-tips" : ".landing-advice").locator("dt").first()).toBeVisible();
    await expect(page.locator(above ? ".landing-advice" : ".landing-tips").locator("dt")).toHaveCount(0);
    await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", new RegExp(`${path.replace("?", "\\?")}$`));
    // Every question a search engine reads is on the page, word for word.
    const data = (await page.locator('script[type="application/ld+json"]').allTextContents()).flatMap((text) => JSON.parse(text)["@graph"] ?? JSON.parse(text));
    const asked = data.find((item: { "@type": string }) => item["@type"] === "FAQPage").mainEntity.map((item: { name: string }) => item.name);
    expect(await advice.locator("summary").allTextContents()).toEqual(asked);
  }
  // A list narrowed further is a tool, not a page about a trade.
  await page.goto("/products?sector=restaurants&category=cards");
  await expect(page.locator(".landing-advice")).toHaveCount(0);

  await page.goto("/guide/business-card-size");
  await expect(page.locator(".guide-picture svg[role=img]")).toBeVisible();
  await page.goto("/guide/matte-or-gloss-lamination");
  const shot = page.locator(".guide-picture img").first();
  await expect(shot).toBeVisible();
  expect(await shot.evaluate((image: HTMLImageElement) => image.decode().then(() => image.naturalWidth))).toBeGreaterThan(300);
  // The two languages point at each other.
  await page.goto("/en");
  await expect(page.locator("link[hreflang=ar-EG], link[hreflang=ar]").first()).toHaveAttribute("href", /\/$|store$|:\d+$/);
});

test("the cart does not jump while it opens, and adding keeps the keyboard's place", async ({ page }) => {
  await page.addInitScript(() => {
    const moved = window as unknown as { moved: number };
    moved.moved = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!entry.hadRecentInput) moved.moved += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/products/business-cards");
  const add = page.getByRole("button", { name: "أضف إلى السلة" });
  await expect(add).toBeEnabled();
  await add.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "اتضاف إلى السلة" })).toBeFocused();
  // A second press adds nothing more.
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("mt_cart")!).length)).toBe(1);

  await page.goto("/cart");
  await expect(page.locator(".cart-line-price")).toContainText(/\d/);
  await expect(page.locator(".cart-line").getByRole("link", { name: /^عدّل/ })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { moved: number }).moved)).toBeLessThan(0.1);

  // The same when the prices cannot be reached, and asking again keeps the place too.
  await page.route("**/api/v1/line-prices*", (route) => route.abort());
  await page.reload();
  const again = page.getByRole("button", { name: "راجع الأسعار تاني" });
  await expect(again).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { moved: number }).moved)).toBeLessThan(0.1);
  await again.focus();
  await page.keyboard.press("Enter");
  await expect(again).toBeFocused();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.keyboard.press("Enter");
  await expect(page.locator(".cart-line-price")).toContainText(/\d/);
});

test("a blocked service worker is tried once a visit, not on every page", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL });
  let asked = 0;
  await context.route("**/sw.js", (route) => { asked += 1; return route.abort(); });
  const page = await context.newPage();
  await page.goto("/");
  // The answer is remembered when the try has failed, not when it starts.
  await page.waitForFunction(() => sessionStorage.getItem("matba3ty:no-worker"));
  for (const path of ["/products", "/quote", "/"]) {
    await page.goto(path, { waitUntil: "load" });
    await page.waitForTimeout(400);
  }
  expect(asked).toBe(1);
  // The network coming back is worth another try.
  await context.setOffline(true);
  await context.setOffline(false);
  await expect.poll(() => asked).toBe(2);
  await context.close();
});
