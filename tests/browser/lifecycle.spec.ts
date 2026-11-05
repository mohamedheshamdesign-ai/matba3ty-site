import { expect, test, type Page } from "@playwright/test";

/**
 * Phase C browser journeys (desktop + mobile projects share this file):
 * - admin order status transitions and notes,
 * - customer visibility (internal notes never leak),
 * - admin quote reply -> accepted -> order conversion,
 * - duplicate submissions are harmless,
 * - staff authorization and visitor rejection.
 *
 * All data is created through the real UI against the isolated browser-test
 * database/upload directory from scripts/browser-server.ts.
 */

const ADMIN_EMAIL = "browser-admin@example.com";
const ADMIN_PASSWORD = "Browser-Test-Password-123";
const STAFF_EMAIL = "browser-staff@example.com";
const STAFF_PASSWORD = "Browser-Staff-Password-123";

test.beforeEach(async ({ page }) => {
  await page.request.post("/api/test-hooks", {
    data: { action: "expire-login-limits" },
  });
  await page.request.post("/api/test-hooks", {
    data: { action: "expire-rate-limits" },
  });
});

async function login(page: Page, email: string, password: string) {
  await page.goto("/admin/login");
  await page.getByLabel(/البريد الإلكتروني/).fill(email);
  await page.getByLabel(/كلمة المرور/).fill(password);
  await page.getByRole("button", { name: /دخول لوحة الإدارة/ }).click();
  await expect(page).toHaveURL(/\/admin\/?$/);
}

function numberFromUrl(url: string, segment: "order" | "quote"): string {
  const variants = segment === "order" ? "orders?" : "quotes?";
  const pathname = new URL(url).pathname;
  const match = pathname.match(new RegExp(`/(?:${variants})/([^/?#]+)$`));
  if (!match?.[1]) throw new Error(`No ${segment} number in URL: ${url}`);
  return decodeURIComponent(match[1]);
}

async function createCustomerOrder(page: Page): Promise<string> {
  await page.goto("/products/e2e-product");
  await page.locator("#field-paperSheets").fill("100");
  await page.locator("#configurator-quantity").fill("500");
  await expect(page.getByRole("button", { name: /أضف للسلة/ })).toBeEnabled();
  await page.getByRole("button", { name: /أضف للسلة/ }).click();
  await page.waitForURL(/\/cart/);
  await page.getByRole("link", { name: /إتمام الطلب/ }).click();
  await expect(page).toHaveURL(/\/checkout/);
  await page.getByLabel(/الاسم بالكامل/).fill("عميل دورة الحياة");
  await page.getByLabel(/رقم الهاتف/).fill("01000000000");
  await page.getByLabel(/المدينة/).fill("القاهرة");
  await page.getByRole("button", { name: /تأكيد الطلب/ }).click();
  await expect(page).toHaveURL(/\/order\//);
  return numberFromUrl(page.url(), "order");
}

async function createCustomerQuote(page: Page): Promise<string> {
  await page.goto("/quote");
  await page.locator("#productId").selectOption("custom");
  await page.getByLabel(/الاسم بالكامل/).fill("عميل عرض الحياة");
  await page.getByLabel(/رقم الهاتف/).fill("01000000001");
  await page.getByLabel(/البريد الإلكتروني/).fill("lifecycle-quote@example.com");
  await page
    .getByLabel(/التفاصيل المطلوبة/)
    .fill("طلب عرض سعر لاختبار دورة الحياة");
  await page.getByRole("button", { name: /إرسال طلب عرض السعر/ }).click();
  await expect(page).toHaveURL(/\/quote\//);
  return numberFromUrl(page.url(), "quote");
}

test("admin order transitions expose customer message only and ignore duplicate submits", async ({
  browser,
}) => {
  const customerCtx = await browser.newContext();
  const customer = await customerCtx.newPage();
  const orderNumber = await createCustomerOrder(customer);

  const adminCtx = await browser.newContext();
  const admin = await adminCtx.newPage();
  await login(admin, ADMIN_EMAIL, ADMIN_PASSWORD);
  await admin.goto(`/admin/orders/${orderNumber}`);
  await expect(admin.getByRole("heading", { name: `طلب ${orderNumber}` })).toBeVisible();

  const customerNote = "تم تأكيد الطلب وسنتواصل معك قريباً.";
  const internalNote = "INTERNAL-ORDER-NOTE-DO-NOT-LEAK";

  // Only the current state plus allowed transitions are offered.
  const options = await admin.locator("#status option").allTextContents();
  expect(options).toContain("جديد");
  expect(options).toContain("مؤكد");
  expect(options).not.toContain("مكتمل");

  await admin.locator("#status").selectOption("confirmed");
  await admin.getByLabel(/رسالة للعميل/).fill(customerNote);
  await admin.getByLabel(/ملاحظة داخلية/).fill(internalNote);
  await admin.getByRole("button", { name: /حفظ الحالة/ }).click();
  await expect(admin).toHaveURL(/saved=status/);
  await expect(admin.getByText("تم حفظ التحديث.")).toBeVisible();
  await expect(admin.getByText(new RegExp(internalNote))).toBeVisible();

  // Replaying the same transition is harmless: no duplicate history entry.
  await admin.locator("#status").selectOption("confirmed");
  await admin.getByRole("button", { name: /حفظ الحالة/ }).click();
  await expect(admin).toHaveURL(/saved=same/);
  await expect(admin.getByText(/لم تُسجَّل حركة مكررة/)).toBeVisible();
  await expect(admin.getByText(new RegExp(customerNote))).toHaveCount(1);

  // The customer sees the status, the Arabic guidance, and the customer
  // message — never the internal note.
  await customer.reload();
  await expect(customer.getByText("مؤكد").first()).toBeVisible();
  await expect(customer.getByText(/تم تأكيد طلبك/)).toBeVisible();
  await expect(customer.getByText(new RegExp(customerNote))).toBeVisible();
  await expect(customer.getByText(new RegExp(internalNote))).toHaveCount(0);

  await customerCtx.close();
  await adminCtx.close();
});

test("admin reply, customer view, and quote-to-order conversion keep the snapshot", async ({
  browser,
}) => {
  const customerCtx = await browser.newContext();
  const customer = await customerCtx.newPage();
  const quoteNumber = await createCustomerQuote(customer);

  const adminCtx = await browser.newContext();
  const admin = await adminCtx.newPage();
  await login(admin, ADMIN_EMAIL, ADMIN_PASSWORD);
  await admin.goto(`/admin/quotes/${quoteNumber}`);
  await expect(
    admin.getByRole("heading", { name: `عرض سعر ${quoteNumber}` }),
  ).toBeVisible();

  const internalNote = "INTERNAL-QUOTE-NOTE-DO-NOT-LEAK";
  const customerNote = "تم إرسال عرض السعر، راجع التفاصيل.";
  const responseText = "عرض يشمل 500 بطاقة بطباعة ملونة.";

  await admin.locator("#status").selectOption("reviewing");
  await admin.getByLabel(/رسالة للعميل/).fill("بدأنا مراجعة طلبك.");
  await admin.getByLabel(/ملاحظة داخلية/).fill(internalNote);
  await admin.getByRole("button", { name: /حفظ وعرض للعميل/ }).click();
  await expect(admin).toHaveURL(/saved=1/);

  await admin.locator("#status").selectOption("quoted");
  await admin.locator("#quotedAmount").fill("1250.00");
  await admin.locator("#adminResponse").fill(responseText);
  await admin.getByLabel(/رسالة للعميل/).fill(customerNote);
  await admin.getByRole("button", { name: /حفظ وعرض للعميل/ }).click();
  await expect(admin).toHaveURL(/saved=1/);
  await expect(admin.getByText(new RegExp(internalNote))).toBeVisible();

  // Customer sees the quoted amount, response, and visible timeline.
  await customer.reload();
  await expect(customer.getByText(/1,250/).first()).toBeVisible();
  await expect(customer.getByText(responseText)).toBeVisible();
  await expect(customer.getByText(new RegExp(customerNote))).toBeVisible();
  await expect(customer.getByText(new RegExp(internalNote))).toHaveCount(0);

  // Accept and convert.
  await admin.locator("#status").selectOption("accepted");
  await admin.getByRole("button", { name: /حفظ وعرض للعميل/ }).click();
  await expect(admin).toHaveURL(/saved=1/);
  await admin.getByRole("button", { name: /تحويل إلى طلب/ }).click();
  await expect(admin).toHaveURL(/\/admin\/orders\/MTB-/);
  const orderNumber = numberFromUrl(admin.url(), "order");
  await expect(admin.getByRole("heading", { name: `طلب ${orderNumber}` })).toBeVisible();
  await expect(admin.getByText(/1,250\.00/).first()).toBeVisible();
  await expect(admin.getByText(/1,275\.00/).first()).toBeVisible();

  // Quote is converted and links to the resulting order.
  await admin.goto(`/admin/quotes/${quoteNumber}`);
  await expect(admin.getByText("تم تحويله لطلب").first()).toBeVisible();
  await expect(admin.getByText(/الطلب الناتج/)).toBeVisible();
  await expect(admin.getByRole("button", { name: /تحويل إلى طلب/ })).toHaveCount(0);

  // Customer timeline includes the conversion and the order number.
  await customer.reload();
  await expect(customer.getByText("تم تحويله لطلب").first()).toBeVisible();
  await expect(customer.getByText(/تم تحويل هذا الطلب إلى طلب/)).toBeVisible();
  await expect(customer.getByText(new RegExp(orderNumber)).first()).toBeVisible();
  await expect(customer.getByText(new RegExp(internalNote))).toHaveCount(0);

  await customerCtx.close();
  await adminCtx.close();
});

test("staff can update orders, while a visitor is redirected to login", async ({
  browser,
}) => {
  const customerCtx = await browser.newContext();
  const customer = await customerCtx.newPage();
  const orderNumber = await createCustomerOrder(customer);
  const orderUrl = `/admin/orders/${orderNumber}`;

  const staffCtx = await browser.newContext();
  const staff = await staffCtx.newPage();
  await login(staff, STAFF_EMAIL, STAFF_PASSWORD);
  await staff.goto(orderUrl);
  await expect(staff.getByRole("heading", { name: `طلب ${orderNumber}` })).toBeVisible();
  await staff.locator("#status").selectOption("confirmed");
  await staff.getByRole("button", { name: /حفظ الحالة/ }).click();
  await expect(staff).toHaveURL(/saved=status/);

  const visitorCtx = await browser.newContext();
  const visitor = await visitorCtx.newPage();
  await visitor.goto(orderUrl);
  await expect(visitor).toHaveURL(/\/admin\/login/);
  await visitor.goto(`/admin/quotes`);
  await expect(visitor).toHaveURL(/\/admin\/login/);

  await customerCtx.close();
  await staffCtx.close();
  await visitorCtx.close();
});
