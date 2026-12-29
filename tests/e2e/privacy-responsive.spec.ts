import { expect, test } from "./staff-fixture";
import { fakePlatforms, setTracking } from "./helpers";

const widths = [360, 390, 768, 1024, 1280, 1440];

test("sensitive routes never load analytics; public storefront stays discoverable", async ({
  page,
  baseURL,
  employee,
}) => {
  await setTracking(employee, { platforms: fakePlatforms });
  // Even a visitor who agreed is measured on public pages only.
  await page.context().addCookies([{ name: "mt_consent", value: "yes", url: baseURL! }]);
  const externalRequests: string[] = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(baseURL!).origin) {
      externalRequests.push(url.hostname);
      return route.abort();
    }
    return route.continue();
  });

  await page.goto("/admin?utm_campaign=123456789ABCDEF");
  await expect(page.locator("main.login")).toBeVisible();
  expect(await page.locator("head script[src^='https:']").count()).toBe(0);
  expect(await page.evaluate(() => sessionStorage.getItem("mt_attribution"))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("mt_attribution"))).toBeNull();
  expect(externalRequests).toEqual([]);

  await page.goto("/track?utm_campaign=123456789ABCDEF");
  await expect(page.locator("main h1")).toBeVisible();
  expect(await page.locator("head script[src^='https:']").count()).toBe(0);
  expect(await page.evaluate(() => sessionStorage.getItem("mt_attribution"))).toBeNull();
  expect(externalRequests).toEqual([]);

  await page.goto("/");
  await expect(page.locator("main h1")).toBeVisible();
  await expect(page.locator(".product-card").first()).toBeVisible();
  await expect(page.locator("head script[src^='https://www.googletagmanager.com/']")).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator("head script[src^='https://connect.facebook.net/']")).toHaveCount(1, { timeout: 15_000 });
  expect(externalRequests).toContain("www.googletagmanager.com");
  expect(externalRequests).toContain("connect.facebook.net");
  await setTracking(employee);
});

test("current storefront and authorized dashboard fit six viewport widths with current screenshots", async ({
  page,
  employee,
}, info) => {
  test.setTimeout(180000);
  const staffPage = await employee.newPage();
  const noOverflow = async () =>
    page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  const readyImages = async (loadAll: boolean) =>
    page.evaluate(async (loadAll) => {
      await document.fonts.ready;
      const images = [...document.images].filter((image) => image.checkVisibility());
      const selected = loadAll
        ? images
        : images.filter((image) => {
            const rect = image.getBoundingClientRect();
            return rect.bottom > 0 && rect.top < innerHeight;
          });
      for (const image of selected) {
        image.scrollIntoView({ block: "center" });
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      const failed: string[] = [];
      await Promise.all(selected.map(async (image) => {
        if (!image.complete) {
          await Promise.race([
            new Promise<void>((resolve) => {
              image.addEventListener("load", () => resolve(), { once: true });
              image.addEventListener("error", () => resolve(), { once: true });
            }),
            new Promise<void>((resolve) => window.setTimeout(resolve, 5000)),
          ]);
        }
        try {
          if (!image.complete || image.naturalWidth === 0) throw new Error("Image did not load");
          await image.decode();
        } catch {
          failed.push(image.currentSrc || image.src);
        }
      }));
      window.scrollTo(0, 0);
      return failed;
    }, loadAll);

  try {
    await staffPage.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      return url.origin === "http://127.0.0.1:3100"
        ? route.continue()
        : route.abort();
    });
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      await expect(page.locator("main h1")).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      expect(await noOverflow(), `home overflow at ${width}px`).toBe(true);
      const fullPage = width === 360 || width === 390 || width === 1440;
      const missingHomeImages = await readyImages(fullPage);
      expect(missingHomeImages, `missing home images at ${width}px`).toEqual([]);
      await page.screenshot({
        path: info.outputPath(`home-${width}.png`),
        fullPage,
      });

      await page.goto("/products/flyers");
      await expect(page.locator("main h1")).toBeVisible();
      expect(await noOverflow(), `product overflow at ${width}px`).toBe(true);
      const missingProductImages = await readyImages(fullPage);
      expect(missingProductImages, `missing product images at ${width}px`).toEqual([]);
      await page.screenshot({
        path: info.outputPath(`product-flyers-${width}.png`),
        fullPage,
      });

      await staffPage.setViewportSize({ width, height: 900 });
      await staffPage.goto("/admin");
      await expect(staffPage.locator("main.admin-main h1")).toBeVisible();
      expect(
        await staffPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        `admin overflow at ${width}px`,
      ).toBe(true);
      await staffPage.screenshot({
        path: info.outputPath(`admin-${width}.png`),
        fullPage: width === 360 || width === 390 || width === 1440,
      });
    }
  } finally {
    await staffPage.close();
  }
});
