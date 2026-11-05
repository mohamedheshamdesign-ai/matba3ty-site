import { expect, test, type Page } from "@playwright/test";

/**
 * Phase B Batch 1: staff vs admin authorization (browser level).
 * Server-side enforcement lives in requireUser/requireAdmin in the actions;
 * these tests prove the enforcement is not merely hidden buttons.
 *
 * Rate-limit tests submit the real login Server Action and wait for the POST
 * response before continuing. Waiting on `networkidle` is NOT reliable here:
 * the Server Action request starts asynchronously after the click, so the
 * next click could land while the submit button is still disabled
 * (`disabled={pending}`) and the submission would be dropped.
 */

const ADMIN_EMAIL = "browser-admin@example.com";
const ADMIN_PASSWORD = "Browser-Test-Password-123";
const STAFF_EMAIL = "browser-staff@example.com";
const STAFF_PASSWORD = "Browser-Staff-Password-123";

const BRUTE_EMAIL = "browser-brute@example.com";
const BRUTE_PASSWORD = "Browser-Brute-Password-123";

const BLOCKED_MESSAGE = /محاولات دخول كثيرة/;
const INVALID_MESSAGE = /بيانات الدخول غير صحيحة/;

test.beforeEach(async ({ page }) => {
  await page.request.post("/api/test-hooks", { data: { action: "expire-login-limits" } });
});

async function loginAs(page: Page, email: string, password: string) {
  await page.goto("/admin/login");
  await submitLogin(page, email, password);
  await expect(page).toHaveURL(/\/admin\/?$/);
}

/** Submits the login form and waits for the Server Action POST to finish. */
async function submitLogin(page: Page, email: string, password: string) {
  await page.getByLabel(/البريد الإلكتروني/).fill(email);
  await page.getByLabel(/كلمة المرور/).fill(password);
  const response = page.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().includes("/admin/login"),
    { timeout: 20_000 },
  );
  await page.getByRole("button", { name: /دخول لوحة الإدارة/ }).click();
  await response;
}

test("staff can access dashboard, orders, quotes, products and categories", async ({ page }) => {
  await loginAs(page, STAFF_EMAIL, STAFF_PASSWORD);
  for (const url of ["/admin/orders", "/admin/quotes", "/admin/products", "/admin/categories"]) {
    await page.goto(url);
    await expect(page).toHaveURL(new RegExp(url.replace(/\//g, "\\/")));
    await expect(page.getByRole("heading").first()).toBeVisible();
  }
});

test("staff is blocked from admin-only settings and pricing edit pages", async ({ page }) => {
  await loginAs(page, STAFF_EMAIL, STAFF_PASSWORD);
  await page.goto("/admin/settings");
  await expect(page).not.toHaveURL(/\/admin\/settings/);
  // Staff may view the pricing list (read-only), but the rule edit page and
  // all pricing actions require admin server-side.
  await page.goto("/admin/pricing/e2e-rule");
  await expect(page).not.toHaveURL(/\/admin\/pricing\/e2e-rule/);
});

test("admin can access admin-only pages", async ({ page }) => {
  await loginAs(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  await page.goto("/admin/settings");
  await expect(page).toHaveURL(/\/admin\/settings/);
  await page.goto("/admin/pricing");
  await expect(page).toHaveURL(/\/admin\/pricing/);
});

test("account lockout rejects both wrong and correct passwords, then expires", async ({ browser }) => {
  // Isolated IP + dedicated account so this test never pollutes buckets used
  // by other tests sharing the same server.
  const ctx = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": "203.0.113.99" },
  });
  const page = await ctx.newPage();
  await page.goto("/admin/login");

  // Account bucket allows 8 attempts per window: attempts 1..8 are verified
  // and fail on the password, so they show the invalid-credentials message.
  for (let i = 0; i < 8; i += 1) {
    await submitLogin(page, BRUTE_EMAIL, `wrong-password-value-${i}`);
    await expect(page.getByRole("alert").first()).toHaveText(INVALID_MESSAGE);
    await expect(page).toHaveURL(/\/admin\/login/);
  }

  // Attempt 9 exceeds the account limit and is rejected by the limiter
  // before the password is even checked.
  await submitLogin(page, BRUTE_EMAIL, "wrong-password-value-8");
  await expect(page.getByRole("alert").first()).toHaveText(BLOCKED_MESSAGE);
  await expect(page).toHaveURL(/\/admin\/login/);

  // The CORRECT password must also be rejected while the lockout is active.
  await submitLogin(page, BRUTE_EMAIL, BRUTE_PASSWORD);
  await expect(page.getByRole("alert").first()).toHaveText(BLOCKED_MESSAGE);
  await expect(page).toHaveURL(/\/admin\/login/);

  // Simulate window expiry via the gated test hook, then a legitimate login
  // works again (the lockout is temporary, never permanent).
  const res = await page.request.post("/api/test-hooks", {
    data: { action: "expire-login-limits" },
  });
  expect(res.ok()).toBeTruthy();
  await submitLogin(page, BRUTE_EMAIL, BRUTE_PASSWORD);
  await expect(page).toHaveURL(/\/admin\/?$/);

  await ctx.close();
});

test("IP lockout blocks a correct password across different accounts", async ({ browser }) => {
  // A single IP may make 30 login attempts per window regardless of account.
  const ctx = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": "203.0.113.77" },
  });
  const page = await ctx.newPage();
  await page.goto("/admin/login");

  // 30 attempts with rotating unknown accounts: each counts against the IP
  // bucket, while each account bucket only reaches 1.
  for (let i = 0; i < 30; i += 1) {
    await submitLogin(page, `unknown-${i}@example.com`, "wrong-password");
    await expect(page.getByRole("alert").first()).toHaveText(INVALID_MESSAGE);
  }

  // Attempt 31 uses a real account and the CORRECT password, but the IP
  // bucket is exhausted, so it must be rejected before password verification.
  await submitLogin(page, BRUTE_EMAIL, BRUTE_PASSWORD);
  await expect(page.getByRole("alert").first()).toHaveText(BLOCKED_MESSAGE);
  await expect(page).toHaveURL(/\/admin\/login/);

  // Expiring the window restores access.
  const res = await page.request.post("/api/test-hooks", {
    data: { action: "expire-login-limits" },
  });
  expect(res.ok()).toBeTruthy();
  await submitLogin(page, BRUTE_EMAIL, BRUTE_PASSWORD);
  await expect(page).toHaveURL(/\/admin\/?$/);

  await ctx.close();
});
