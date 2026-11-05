import { expect, test } from "@playwright/test";

/**
 * Phase E storefront journeys not covered by store.spec.ts:
 * header/mobile menus, quote-only products, configurator a11y,
 * order lookup, WhatsApp handoff, RTL and responsive viewports.
 */

test.beforeEach(async ({ page }) => {
  await page.request.post("/api/test-hooks", {
    data: { action: "expire-rate-limits" },
  });
});

test("header exposes quote nav and mobile menu opens and closes with Escape", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");

  const nav = page.getByRole("navigation", { name: "التنقل الرئيسي" });
  if (await nav.isVisible().catch(() => false)) {
    await expect(
      nav.getByRole("link", { name: "طلب عرض سعر" }),
    ).toHaveAttribute("href", "/quote");
  }

  const menuButton = page.getByRole("button", { name: "فتح القائمة" });
  if (await menuButton.isVisible().catch(() => false)) {
    await menuButton.click();
    const mobileNav = page.getByRole("navigation", { name: "تنقل الجوال" });
    await expect(mobileNav).toBeVisible();
    await expect(
      mobileNav.getByRole("link", { name: "طلب عرض سعر" }),
    ).toHaveAttribute("href", "/quote");
    await page.keyboard.press("Escape");
    await expect(mobileNav).toBeHidden();
  }

  // Desktop-only active-path highlighting was intentionally dropped in the
  // Phase F header split (server-rendered desktop nav); the mobile menu keeps
  // `aria-current="page"`. Verify the server-rendered nav still exposes the
  // quote link on large screens without requiring client JS.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/quote");
  await expect(
    page.getByRole("navigation", { name: "التنقل الرئيسي" }).getByRole("link", { name: "طلب عرض سعر" }),
  ).toBeVisible();
});

test("quote-only product offers quotation and never a cart or checkout flow", async ({
  page,
}) => {
  await page.goto("/products/e2e-quote-product");
  await expect(
    page.getByRole("heading", { name: "منتج يحتاج عرض سعر" }),
  ).toBeVisible();
  await expect(page.getByText(/السعر حسب مواصفاتك/)).toBeVisible();
  await expect(page.getByRole("button", { name: /أضف للسلة/ })).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: /اطلب عرض سعر/ }).first(),
  ).toHaveAttribute("href", /\/quote/);
});

test("direct product configurator announces prices via aria-live", async ({
  page,
}) => {
  await page.goto("/products/e2e-product");
  const status = page.locator('[aria-live="polite"][role="status"]');
  await expect(status).toContainText(/السعر الإجمالي/);
  await expect(page.locator("#field-paperSheets")).toBeVisible();
  await expect(page.locator("#configurator-quantity")).toBeVisible();
});

test("customer order lookup shows validation state without a match", async ({
  page,
}) => {
  await page.goto("/order/lookup");
  await expect(
    page.getByRole("heading", { name: "متابعة طلب" }),
  ).toBeVisible();
  await page.getByLabel(/رقم الطلب/).fill("MTB-20990101-XXXXX");
  await page.getByLabel(/رقم الهاتف/).fill("01099999999");
  await page.getByRole("button", { name: "عرض الطلب" }).click();
  await expect(
    page.locator('[role="alert"]', { hasText: /لم نجد طلباً بهذا الرقم/ }),
  ).toBeVisible();
});

test("footer WhatsApp link uses international format", async ({ page }) => {
  await page.goto("/");
  const whatsapp = page
    .locator("footer")
    .getByRole("link", { name: /واتساب/ });
  await expect(whatsapp).toHaveAttribute(
    "href",
    "https://wa.me/201000000000",
  );
});

test("responsive viewports keep navigation and product grid usable", async ({
  page,
}) => {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1280, height: 800 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
    { width: 360, height: 740 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/products");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow, `horizontal overflow at ${viewport.width}px`).toBeLessThanOrEqual(1);
    await expect(
      page.getByRole("heading", { name: /المنتجات/ }).first(),
    ).toBeVisible();
  }
});
