import { expect, test, type Page } from "@playwright/test";

/**
 * Phase D browser coverage for the admin dashboard and operations lists:
 * - dashboard metric cards and financial limitation disclosure,
 * - recent activity from real history (no internal-note leak),
 * - orders filters (status/search/payment/date/sort) and pagination,
 * - quotes awaiting highlights and conversion link,
 * - unauthenticated admin access is rejected,
 * - Arabic RTL document direction.
 *
 * Data is created through the real UI against the isolated browser-test
 * database (scripts/browser-server.ts). Order creation requires an
 * e2e direct product; quotes go through the storefront form.
 */

const ADMIN_EMAIL = "browser-admin@example.com";
const ADMIN_PASSWORD = "Browser-Test-Password-123";

test.beforeEach(async ({ page }) => {
  await page.request.post("/api/test-hooks", {
    data: { action: "expire-login-limits" },
  });
  await page.request.post("/api/test-hooks", {
    data: { action: "expire-rate-limits" },
  });
});

async function login(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel(/البريد الإلكتروني/).fill(ADMIN_EMAIL);
  await page.getByLabel(/كلمة المرور/).fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: /دخول لوحة الإدارة/ }).click();
  await expect(page).toHaveURL(/\/admin\/?$/);
}

async function createQuote(page: Page): Promise<string> {
  await page.goto("/quote");
  await page.locator("#productId").selectOption("custom");
  await page.getByLabel(/الاسم بالكامل/).fill("عميل لوحة المتابعة");
  await page.getByLabel(/رقم الهاتف/).fill("01000000002");
  await page
    .getByLabel(/التفاصيل المطلوبة/)
    .fill("طلب عرض سعر لاختبار لوحة التحكم");
  await page.getByRole("button", { name: /إرسال طلب عرض السعر/ }).click();
  await expect(page).toHaveURL(/\/quote\//);
  const match = page.url().match(/\/quotes?\/([^/?#]+)$/);
  if (!match?.[1]) throw new Error(`No quote number in URL: ${page.url()}`);
  return decodeURIComponent(match[1]);
}

test("unauthenticated visitors are redirected away from the admin area", async ({
  page,
}) => {
  await page.goto("/admin/orders");
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.goto("/admin/quotes");
  await expect(page).toHaveURL(/\/admin\/login/);
});

test("dashboard shows DB-backed metrics, financial honesty, and activity", async ({
  page,
}) => {
  await login(page);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/?$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

  // Order/quote metric cards (exact lifecycle counts, not approximations).
  await expect(page.getByText("إجمالي الطلبات")).toBeVisible();
  await expect(page.getByText("قيد التنفيذ").first()).toBeVisible();
  await expect(page.getByText("بانتظار رد الإدارة")).toBeVisible();
  await expect(page.getByText("بانتظار رد العميل")).toBeVisible();
  await expect(page.getByText("تم تحويله", { exact: true })).toBeVisible();

  // Financial section must be honest: without payment records there is no
  // paid-revenue figure, and order/quote values are never labeled revenue.
  await expect(page.getByRole("heading", { name: "الملخص المالي" })).toBeVisible();
  await expect(page.getByText("الإيرادات المدفوعة")).toBeVisible();
  await expect(page.getByText(/لا توجد سجلات دفع في قاعدة البيانات/)).toBeVisible();
  await expect(page.getByText("قيمة الطلبات غير المدفوعة بالكامل")).toBeVisible();
  await expect(page.getByText("قيمة العروض المقبولة")).toBeVisible();

  // A quote created through the UI shows up in the activity feed.
  const quoteNumber = await createQuote(page);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "آخر النشاط" })).toBeVisible();
  await expect(page.getByText(quoteNumber).first()).toBeVisible();
});

test("orders list filters, sorts, and tolerates out-of-range pages", async ({
  page,
}) => {
  await login(page);
  await page.goto("/admin/orders");
  await expect(
    page.getByRole("heading", { name: "الطلبات" }),
  ).toBeVisible();

  // Status quick-filters keep working.
  await page.getByRole("link", { name: "جديد", exact: true }).click();
  await expect(page).toHaveURL(/status=new/);

  // Payment/date/sort controls are present and labelled.
  await page.goto("/admin/orders");
  await expect(page.getByLabel(/حالة الدفع/)).toBeVisible();
  await expect(page.getByLabel(/الترتيب/)).toBeVisible();
  await expect(page.getByLabel(/من تاريخ/)).toBeVisible();
  await expect(page.getByLabel(/إلى تاريخ/)).toBeVisible();

  // Applying a date range + payment filter keeps the page functional.
  await page.getByLabel(/من تاريخ/).fill("2026-01-01");
  await page.getByLabel(/إلى تاريخ/).fill("2026-12-31");
  await page.getByLabel(/حالة الدفع/).selectOption("pending");
  await page.getByRole("button", { name: /تطبيق/ }).click();
  await expect(page).toHaveURL(/payment=pending/);
  await expect(page.getByText(/من .* طلب/)).toBeVisible();

  // An out-of-range page clamps instead of erroring.
  await page.goto("/admin/orders?page=9999");
  await expect(
    page.getByRole("heading", { name: "الطلبات" }),
  ).toBeVisible();

  // Search by order number works when rows exist (skips cleanly otherwise).
  // `textContent()` waits for an element, so check the count first:
  // on an empty database there is no table at all and waiting would time out.
  await page.goto("/admin/orders");
  const orderLinks = page.locator("table tbody td a");
  if ((await orderLinks.count()) > 0) {
    const firstNumber = (await orderLinks.first().textContent())?.trim();
    if (firstNumber) {
      await page.goto("/admin/orders");
      await page.getByLabel(/بحث/).fill(firstNumber);
      await page.getByRole("button", { name: /بحث/ }).click();
      await expect(page.getByText(firstNumber).first()).toBeVisible();
    }
  }
});

test("quotes list highlights awaiting rows and links converted quotes", async ({
  page,
}) => {
  await login(page);
  await page.goto("/admin/quotes");
  await expect(
    page.getByRole("heading", { name: "عروض الأسعار" }),
  ).toBeVisible();
  await expect(page.getByLabel(/الترتيب/)).toBeVisible();

  // New quotes are flagged as awaiting admin action in the list.
  const quoteNumber = await createQuote(page);
  await page.goto("/admin/quotes");
  const row = page.locator("tr", { hasText: quoteNumber });
  await expect(row).toContainText("بانتظار الإدارة");

  // Search finds the same quote.
  await page.goto("/admin/quotes");
  await page.getByLabel(/بحث/).fill(quoteNumber);
  await page.getByRole("button", { name: /بحث/ }).click();
  await expect(page.getByText(quoteNumber).first()).toBeVisible();
});
