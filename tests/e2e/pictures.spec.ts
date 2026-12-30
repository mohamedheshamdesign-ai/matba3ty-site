import { expect, test } from "@playwright/test";

// Pictures, clips and small movements, as a customer meets them.

test("the clip has its own place under the pictures, plays there, and has its own pause", async ({ page, isMobile }) => {
  await page.goto("/products/flyers");
  await expect(page.locator(".gallery-main video")).toHaveCount(0);
  await expect(page.locator(".gallery").getByRole("button", { name: "فيديو" })).toHaveCount(0);
  const clip = page.locator(".product-motion"), video = clip.locator("video");
  const top = async (selector: string) => (await page.locator(selector).first().boundingBox())!.y;
  expect(await top(".product-motion")).toBeGreaterThan(await top(".gallery-disclosure"));
  // On a phone the choices come first, then the clip.
  if (isMobile) expect(await top(".product-motion")).toBeGreaterThan(await top(".price-panel"));
  await clip.scrollIntoViewIfNeeded();
  await expect.poll(() => video.evaluate((clip: HTMLVideoElement) => !clip.paused && clip.muted)).toBe(true);
  await page.getByRole("button", { name: /^وقّف الفيديو/ }).click();
  await expect.poll(() => video.evaluate((clip: HTMLVideoElement) => clip.paused)).toBe(true);
  await page.getByRole("button", { name: /^شغّل الفيديو/ }).click();
  await expect.poll(() => video.evaluate((clip: HTMLVideoElement) => clip.paused)).toBe(false);
  // Paused is not stopped: it goes on from the same moment.
  await expect.poll(() => video.evaluate((clip: HTMLVideoElement) => clip.currentTime)).toBeGreaterThan(0.6);
  await page.getByRole("button", { name: /^وقّف الفيديو/ }).click();
  const paused = await video.evaluate((clip: HTMLVideoElement) => clip.currentTime);
  await page.waitForTimeout(300);
  expect(await video.evaluate((clip: HTMLVideoElement) => clip.currentTime)).toBeCloseTo(paused, 1);
});

test("the keyboard and the thumbnails keep their place", async ({ page }) => {
  await page.goto("/products/flyers");
  await page.getByRole("button", { name: "تكبير الصورة" }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".gallery-main")).toBeFocused();
  await expect(page.locator(".gallery button").nth(1)).toHaveAttribute("aria-pressed", "true");
  // Every thumbnail is whole while its picture is on the stage.
  const count = await page.locator(".gallery button").count(), top = await page.evaluate(() => window.scrollY);
  for (let at = 2; at < count; at++) await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".gallery button").last()).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.locator(".gallery").evaluate((row) => {
    const [a, b] = [row.getBoundingClientRect(), row.lastElementChild!.getBoundingClientRect()];
    return b.left >= a.left - 1 && b.right <= a.right + 1;
  })).toBe(true);
  expect(await page.evaluate(() => window.scrollY)).toBe(top);
});

test("the home stage waits for the keyboard even after the mouse left", async ({ page, isMobile }) => {
  test.skip(isMobile, "a mouse is needed");
  await page.goto("/");
  const clip = page.locator(".hero-stage video"), tab = page.locator(".hero-stage-tabs button").first();
  await expect.poll(() => clip.evaluate((video: HTMLVideoElement) => !video.paused)).toBe(true);
  await tab.focus();
  await expect.poll(() => clip.evaluate((video: HTMLVideoElement) => video.paused)).toBe(true);
  await tab.hover();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(400);
  expect(await clip.evaluate((video: HTMLVideoElement) => video.paused)).toBe(true);
});

test.describe("less motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });
  test("nothing moves or downloads a clip by itself", async ({ page }) => {
    const clips: string[] = [];
    page.on("request", (request) => { if (request.url().includes(".mp4")) clips.push(request.url()); });
    await page.goto("/");
    await expect(page.getByRole("button", { name: "شغّل الحركة" })).toBeVisible();
    await expect(page.locator(".hero-stage-line")).toHaveCount(0);
    await page.goto("/products/flyers");
    await page.locator(".product-motion").scrollIntoViewIfNeeded();
    await expect(page.getByRole("button", { name: /^شغّل الفيديو/ })).toBeVisible();
    expect(clips).toEqual([]);
    // Asked for by hand, it plays.
    await page.getByRole("button", { name: /^شغّل الفيديو/ }).click();
    await expect.poll(() => page.locator(".product-motion video").evaluate((clip: HTMLVideoElement) => clip.paused)).toBe(false);
    // The price changes at once, with no numbers in between.
    await page.locator(".quantity-table button").nth(2).click();
    await expect(page.locator(".price-panel .counting-shown")).toHaveText("");
  });
});

test("thumbnails and cards download small copies, kept for a year", async ({ page }) => {
  await page.goto("/products/flyers");
  const used = await page.locator(".gallery button img").evaluateAll((images: HTMLImageElement[]) =>
    Promise.all(images.map(async (image) => { await image.decode(); return image.currentSrc; })));
  expect(used.length).toBeGreaterThan(3);
  // A browser may show the copy it already has for the stage; that costs nothing.
  const stage = await page.locator(".gallery-main img").evaluateAll((images: HTMLImageElement[]) => images.map((image) => image.currentSrc));
  const own = used.filter((address) => !stage.includes(address));
  expect(own.length).toBeGreaterThan(2);
  for (const address of own) expect(address).toContain("/w320/");
  const answer = await page.request.get(own[0]);
  expect(answer.headers()["cache-control"]).toContain("immutable");
  expect((await answer.body()).length).toBeLessThan(15_000);
  await page.goto("/products");
  const card = page.locator(".product-card img").first();
  await expect.poll(() => card.evaluate((image: HTMLImageElement) => image.currentSrc)).toMatch(/\/w(320|640)\//);
  expect(await page.locator(".product-picture .artwork").first().evaluate((box) => box.clientWidth / box.clientHeight)).toBeCloseTo(4 / 3, 1);
});

test("the headline price follows the product on the stage", async ({ page }) => {
  await page.goto("/");
  const line = page.locator(".hero-price-anchor"), stage = page.locator(".hero-stage");
  const { items } = await (await page.request.get("/api/v1/listing?q=منيو")).json();
  await stage.getByRole("button", { name: "منيو" }).click();
  await expect(line).toContainText(String(items[0].price.price));
  await expect(stage.getByRole("link")).toHaveAttribute("href", "/products/printing-menus");
  // Chosen by hand, it stays.
  await expect(page.locator(".hero-stage-line")).toHaveCount(0);
});

test("the size drawing follows the chosen size", async ({ page }) => {
  await page.goto("/products/printing-roll-up");
  const guide = page.locator(".size-guide");
  await expect(guide).toHaveCount(1);
  // It opens on the size its starting price is for.
  await expect(guide.getByRole("img")).toHaveAccessibleName(/80 × 200 سم جنب شخص طوله 170/);
  await page.locator(".choice-option").filter({ hasText: "150 × 200" }).click();
  await expect(guide.getByRole("img")).toHaveAccessibleName(/150 × 200/);
  // «وسط» has no measurement, so nothing is drawn for it.
  await page.goto("/products/printing-paper-bags");
  await expect(page.locator(".choice-option").first()).toBeVisible();
  await expect(page.locator(".size-guide")).toHaveCount(0);
});

test("after the order button, the page says what happens next, with the code in the message", async ({ page, context }) => {
  await context.route(/wa\.me|whatsapp\.com/, (route) => route.fulfill({ body: "chat" }));
  await page.goto("/products/flyers");
  const panel = page.getByLabel("ملخص السعر والطلب");
  await expect(panel.locator(".price")).toContainText(/\d/);
  const chat = context.waitForEvent("page");
  await panel.getByRole("link", { name: "أكد على واتساب" }).click();
  const code = decodeURIComponent((await chat).url()).match(/W-[2-9A-Z]{5}/)?.[0];
  const next = page.locator(".what-next");
  await expect(next).toContainText("ابعت الرسالة");
  expect(code).toBeTruthy();
  await expect(next).toContainText(code!);
  await expect(next).toBeInViewport();
  // The same order pressed again brings the page back to it.
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  await expect(next).not.toBeInViewport();
  await panel.getByRole("link", { name: "أكد على واتساب" }).dispatchEvent("click");
  await expect(next).toBeInViewport();
  // Another quantity is another order.
  await page.locator(".quantity-table button").nth(1).click();
  await expect(next).toHaveCount(0);
});

test("adding to the cart leaves nothing behind and counts once", async ({ page }) => {
  await page.goto("/products/flyers");
  await page.getByRole("button", { name: "أضف إلى السلة" }).click();
  await expect(page.locator(".bag b")).toHaveText("1");
  await expect(page.locator(".flying-picture")).toHaveCount(0);
});

test("resting the mouse on a card shows a second picture of it", async ({ page, isMobile }) => {
  test.skip(isMobile, "a phone has no mouse");
  await page.goto("/products");
  const card = page.locator(".product-card").first();
  await expect(card.locator("img")).toHaveCount(1);
  await expect(async () => {
    await page.mouse.move(0, 0);
    await card.hover();
    await expect(card.locator("img")).toHaveCount(2, { timeout: 500 });
  }).toPass();
  await expect(card.locator(".product-peek")).toHaveCSS("opacity", "1");
  await page.mouse.move(0, 0);
  await expect(card.locator(".product-peek")).toHaveCSS("opacity", "0");
});
