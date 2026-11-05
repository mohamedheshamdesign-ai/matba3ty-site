import { expect, test } from "@playwright/test";

/**
 * Phase B Batch 1: browser-level session security.
 * Uses the gated test-hooks endpoint (E2E_TEST_HOOKS=1 only in the browser
 * harness; 404 in production) to expire sessions server-side.
 */

const EMAIL = "browser-admin@example.com";
const PASSWORD = "Browser-Test-Password-123";

test.beforeEach(async ({ page }) => {
  await page.request.post("/api/test-hooks", { data: { action: "expire-login-limits" } });
});

async function login(page: import("@playwright/test").Page) {
  await page.goto("/admin/login");
  await page.getByLabel(/البريد الإلكتروني/).fill(EMAIL);
  await page.getByLabel(/كلمة المرور/).fill(PASSWORD);
  await page.getByRole("button", { name: /دخول لوحة الإدارة/ }).click();
  // The expect below retries until the Server Action redirect completes.
  await expect(page).toHaveURL(/\/admin\/?$/);
}

test("valid session grants access to protected admin pages", async ({ page }) => {
  await login(page);
  await expect(page.getByRole("heading", { name: /لوحة التحكم/ })).toBeVisible();
  await page.goto("/admin/orders");
  await expect(page).toHaveURL(/\/admin\/orders/);
});

test("invalid session cookie is rejected", async ({ page }) => {
  await page.context().addCookies([
    { name: "mtb_session", value: "totally-invalid-token-value-1234567890", url: "http://127.0.0.1:3212/" },
  ]);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.goto("/admin/orders/MTB-TEST");
  await expect(page).toHaveURL(/\/admin\/login/);
});

test("expired session is rejected from admin and order pages", async ({ page }) => {
  await login(page);
  const cookies = await page.context().cookies();
  const token = cookies.find((c) => c.name === "mtb_session")?.value;
  expect(token).toBeTruthy();
  const res = await page.request.post("/api/test-hooks", {
    data: { action: "expire-session", token },
  });
  expect(res.ok()).toBeTruthy();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.goto("/admin/orders/MTB-TEST-ORDER");
  await expect(page).toHaveURL(/\/admin\/login/);
});

test("logout invalidates the session even if the old cookie is replayed", async ({ page }) => {
  await login(page);
  const cookies = await page.context().cookies();
  const token = cookies.find((c) => c.name === "mtb_session")?.value;
  expect(token).toBeTruthy();
  await page.getByRole("button", { name: /تسجيل الخروج|خروج/ }).first().click();
  await expect(page).toHaveURL(/\/admin\/login/);
  // Replay the pre-logout token
  await page.context().addCookies([
    { name: "mtb_session", value: token as string, url: "http://127.0.0.1:3212/" },
  ]);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
});
