import { expect, test, type Page } from "@playwright/test";

/**
 * Customer browser journeys (Phase A, first focused batch).
 * Arabic RTL-first UI; selectors use roles/labels where possible.
 */

// Desktop + mobile projects share one server/IP. Order/quote creation has a
// production rate limit (6/10 min, 5/10 min); reset buckets so cumulative
// journeys do not block unrelated tests. Test-only hook (404 in production).
test.beforeEach(async ({ page }) => {
  await page.request.post("/api/test-hooks", {
    data: { action: "expire-rate-limits" },
  });
});

test("homepage navigation leads to products", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: /مطبعتي/ }).first()).toBeVisible();
  const nav = page.getByRole("navigation", { name: "التنقل الرئيسي" });
  if (await nav.isVisible().catch(() => false)) {
    await nav.getByRole("link", { name: "المنتجات والخدمات" }).click();
  } else {
    await page.getByRole("button", { name: "فتح القائمة" }).click();
    await page
      .getByRole("navigation", { name: "تنقل الجوال" })
      .getByRole("link", { name: "المنتجات والخدمات" })
      .click();
  }
  await expect(page).toHaveURL(/\/products/);
  await expect(page.getByRole("heading", { name: /المنتجات/ })).toBeVisible();
});

test("product discovery, details and direct pricing", async ({ page }) => {
  await page.goto("/products");
  await expect(page.getByRole("link", { name: /منتج E2E/ }).first()).toBeVisible();
  await page.getByRole("link", { name: /منتج E2E/ }).first().click();
  await expect(page).toHaveURL(/\/products\/e2e-product/);
  await expect(page.getByRole("heading", { name: "منتج E2E" })).toBeVisible();
  await expect(page.getByRole("button", { name: /أضف للسلة/ })).toBeVisible();
});

test("product search finds the direct product and empty state works", async ({ page }) => {
  await page.goto("/search?q=منتج%20E2E");
  await expect(page.getByText(/نتائج البحث عن/)).toContainText("منتج E2E");
  await expect(page.getByRole("link", { name: /منتج E2E/ }).first()).toBeVisible();

  await page.goto("/search?q=zzz-no-such-product-zzz");
  await expect(page.getByRole("heading", { name: "لا توجد نتائج مطابقة" })).toBeVisible();
  await expect(page.locator("#main-content").getByRole("link", { name: "كل المنتجات" })).toBeVisible();
});

test("quote request submission via the browser form", async ({ page }) => {
  await page.goto("/quote");
  await page.locator("#productId").selectOption("custom");
  await page.getByLabel(/الاسم بالكامل/).fill("عميل المتصفح");
  await page.getByLabel(/رقم الهاتف/).fill("01000000000");
  await page.getByLabel(/البريد الإلكتروني/).fill("browser-quote@example.com");
  await page.getByLabel(/التفاصيل المطلوبة/).fill("طلب عرض سعر من المتصفح");
  await page.getByRole("button", { name: /إرسال طلب عرض السعر/ }).click();
  await expect(page).toHaveURL(/\/quote\//);
  await expect(page.getByRole("heading", { name: /Q-\d{8}-/ })).toBeVisible();
});

async function createOrder(page: Page): Promise<void> {
  await page.goto("/products/e2e-product");
  await page.locator("#field-paperSheets").fill("100");
  await page.locator("#configurator-quantity").fill("500");
  await expect(page.getByRole("button", { name: /أضف للسلة/ })).toBeEnabled();
  await page.getByRole("button", { name: /أضف للسلة/ }).click();
  await page.waitForURL(/\/cart/);
  await expect(page.locator("#main-content").getByText(/2,000/).first()).toBeVisible();
  await page.getByRole("link", { name: /إتمام الطلب/ }).click();
  await expect(page).toHaveURL(/\/checkout/);
  await expect(page.locator("#main-content").getByText(/2,025/).first()).toBeVisible();
  await page.getByLabel(/الاسم بالكامل/).fill("عميل المتصفح");
  await page.getByLabel(/رقم الهاتف/).fill("01000000000");
  await page.getByLabel(/المدينة/).fill("القاهرة");
  await page.getByRole("button", { name: /تأكيد الطلب/ }).click();
  await expect(page).toHaveURL(/\/order\//);
}

test("cart to checkout to order confirmation and order details", async ({ page }) => {
  await createOrder(page);
  await expect(page.getByRole("heading", { name: /MTB-\d{8}-/ })).toBeVisible();
  await expect(page.getByText(/عميل المتصفح/)).toBeVisible();
});

test("design upload on the own order page", async ({ page }) => {
  await createOrder(page);
  const fileInput = page.locator('input[name="files"]');
  await expect(fileInput).toBeVisible();
  await fileInput.setInputFiles({
    name: "browser-design.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4 browser design placeholder"),
  });
  await page.getByRole("button", { name: /رفع الملفات/ }).click();
  await expect(page.getByText(/تم رفع \d+ ملف بنجاح/)).toBeVisible();
});

test("order details are hidden once the access cookie is gone", async ({ page, context }) => {
  await createOrder(page);
  const orderUrl = page.url();
  await context.clearCookies();
  await page.goto(orderUrl);
  await expect(page.getByText(/الطلب غير متاح/)).toBeVisible();
});
