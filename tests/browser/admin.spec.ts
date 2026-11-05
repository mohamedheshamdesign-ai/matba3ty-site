import { expect, test } from "@playwright/test";

/**
 * Admin browser journeys (Phase A, first focused batch).
 * Credentials are seeded by scripts/browser-server.ts into an isolated
 * temporary database — never real accounts.
 */

const EMAIL = "browser-admin@example.com";
const PASSWORD = "Browser-Test-Password-123";

// Reset shared login rate-limit buckets before each test so cumulative
// attempts across projects cannot lock out unrelated tests.
test.beforeEach(async ({ page }) => {
  await page.request.post("/api/test-hooks", { data: { action: "expire-login-limits" } });
});

test("unauthenticated admin access redirects to login", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
  await expect(page.getByRole("heading", { name: /تسجيل الدخول/ })).toBeVisible();
});

test("admin login with wrong password shows an error and stays on login", async ({ page }) => {
  await page.goto("/admin/login");
  await page.getByLabel(/البريد الإلكتروني/).fill(EMAIL);
  await page.getByLabel(/كلمة المرور/).fill("wrong-password-value");
  await page.getByRole("button", { name: /دخول لوحة الإدارة/ }).click();
  await expect(page).toHaveURL(/\/admin\/login/);
  await expect(page.getByRole("alert").first()).toBeVisible();
});

test("admin login, dashboard navigation and logout", async ({ page }) => {
  await page.goto("/admin/login");
  await page.getByLabel(/البريد الإلكتروني/).fill(EMAIL);
  await page.getByLabel(/كلمة المرور/).fill(PASSWORD);
  await page.getByRole("button", { name: /دخول لوحة الإدارة/ }).click();

  await expect(page).toHaveURL(/\/admin\/?$/);
  await expect(page.getByRole("heading", { name: /لوحة التحكم/ })).toBeVisible();

  const links: Array<[string, RegExp]> = [
    ["الطلبات", /\/admin\/orders/],
    ["عروض الأسعار", /\/admin\/quotes/],
    ["المنتجات", /\/admin\/products/],
    ["التصنيفات", /\/admin\/categories/],
    ["قواعد التسعير", /\/admin\/pricing/],
    ["بيانات التسعير", /\/admin\/pricing\/data/],
    ["الإعدادات", /\/admin\/settings/],
    ["سجل النشاط", /\/admin\/audit/],
  ];
  for (const [label, url] of links) {
    await page.getByRole("link", { name: label }).first().click();
    await expect(page).toHaveURL(url);
    await page.goto("/admin");
  }

  await expect(page.getByRole("heading", { name: /لوحة التحكم/ })).toBeVisible();

  await page.getByRole("button", { name: /تسجيل الخروج|خروج/ }).first().click();
  await expect(page).toHaveURL(/\/admin\/login/);
});

test("admin pricing pages load for an authenticated admin", async ({ page }) => {
  await page.goto("/admin/login");
  await page.getByLabel(/البريد الإلكتروني/).fill(EMAIL);
  await page.getByLabel(/كلمة المرور/).fill(PASSWORD);
  await page.getByRole("button", { name: /دخول لوحة الإدارة/ }).click();
  await expect(page).toHaveURL(/\/admin\/?$/);

  await page.goto("/admin/pricing/data");
  await expect(page.getByRole("heading", { name: "بيانات التسعير" })).toBeVisible();

  await page.goto("/admin/categories");
  await expect(page.getByRole("heading", { name: /التصنيفات/ })).toBeVisible();

  await page.goto("/admin/products");
  await expect(page.getByText(/منتج E2E/).first()).toBeVisible();
});
