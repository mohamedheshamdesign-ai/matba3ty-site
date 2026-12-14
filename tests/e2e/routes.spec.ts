import { test, expect } from "@playwright/test";
import redirects from "../../redirects.json";
test("legacy links reach their own destinations and product pages fit the screen", async ({
  request,
  page,
}, info) => {
  test.setTimeout(90000);
  for (const { source, destination } of redirects) {
    const redirected = await request.get(source, { maxRedirects: 0 });
    expect(redirected.status(), source).toBe(301);
    const target = new URL(redirected.headers().location, redirected.url());
    expect(target.pathname + target.search + target.hash).toBe(destination);
    expect((await request.get(destination)).status()).toBe(200);
  }
  await page.goto("/products/business-cards");
  await expect(page.locator(".price")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `.data/screenshots/product-${info.project.name}.png`,
    fullPage: true,
  });
});
