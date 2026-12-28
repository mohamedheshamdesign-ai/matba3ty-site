import { test, expect } from "./staff-fixture";
import { openMenu } from "./helpers";

test("forced password gate keeps privileged data closed, validates locally and requires fresh login", async ({ page }, info) => {
  let status: "required" | "signed-out" = "required";
  let privileged = 0, changes = 0;
  await page.route("**/api/v1/auth", route => {
    if (route.request().method() === "DELETE") { status = "signed-out"; return route.fulfill({ json: { ok: true } }); }
    return route.fulfill(status === "required" ? { json: { passwordChangeRequired: true, accountRecoveryRequired: false } } : { status: 401, json: { error: "Signed out" } });
  });
  await page.route("**/api/v1/admin", route => { privileged++; return route.fulfill({ status: 503, json: { error: "Must not load" } }); });
  await page.route("**/api/v1/auth/password", async route => {
    changes++;
    expect(route.request().postDataJSON()).toEqual({ currentPassword: "fictional-start", newPassword: " fictional-replacement-123 " });
    status = "signed-out";
    return route.fulfill({ json: { ok: true, reauthenticationRequired: true } });
  });
  await page.goto("/admin");
  await expect(page.locator("#password-change-heading")).toBeFocused();
  expect(privileged).toBe(0);
  const form = page.locator("main.login form");
  await form.locator("[name=currentPassword]").fill("fictional-start");
  await form.locator("[name=newPassword]").fill("short");
  await form.locator("[name=confirmPassword]").fill("different");
  await form.getByRole("button", { name: "حفظ كلمة المرور الجديدة" }).click();
  await expect(form.locator("[name=newPassword]")).toBeFocused();
  expect(changes).toBe(0);
  // Capture native empty controls; keep fixture credentials out of image assets.
  await form.locator("input").evaluateAll(inputs => inputs.forEach(input => { (input as HTMLInputElement).value = ""; }));
  for (const width of info.project.name === "chromium" ? [360, 390, 768, 1024, 1280, 1440] : [390]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`password-validation-${width}.png`), fullPage: true });
  }
  await form.locator("[name=currentPassword]").fill("fictional-start");
  await form.locator("[name=newPassword]").fill(" fictional-replacement-123 ");
  await form.locator("[name=confirmPassword]").fill(" fictional-replacement-123 ");
  await form.getByRole("button", { name: "حفظ كلمة المرور الجديدة" }).click();
  await expect(page.locator("main.login h1")).toContainText("أهلًا");
  await expect(page.locator("main.login [role=status]")).toContainText("اتغيّرت");
  expect(changes).toBe(1);
  expect(privileged).toBe(0);
});

test("uncertain password update is never replayed and reload shows server recovery hold", async ({ page }, info) => {
  let recovery = false, changes = 0, privileged = 0;
  await page.route("**/api/v1/auth", route => route.fulfill({ json: { passwordChangeRequired: true, accountRecoveryRequired: recovery } }));
  await page.route("**/api/v1/admin", route => { privileged++; return route.fulfill({ status: 503, json: {} }); });
  await page.route("**/api/v1/auth/password", async route => { changes++; recovery = true; await route.abort("connectionreset"); });
  await page.goto("/admin");
  const form = page.locator("main.login form");
  await form.locator("[name=currentPassword]").fill("fictional-start");
  await form.locator("[name=newPassword]").fill("fictional-replacement-123");
  await form.locator("[name=confirmPassword]").fill("fictional-replacement-123");
  await form.getByRole("button", { name: "حفظ كلمة المرور الجديدة" }).click();
  await expect(page.locator("main.login [role=alert]")).toContainText("ما تبعتش الطلب تاني");
  await expect(form).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("password-uncertain.png"), fullPage: true });
  page.on("dialog", dialog => dialog.accept());
  await page.reload();
  await expect(page.locator("main.login h1")).toContainText("استعادة");
  expect(changes).toBe(1);
  expect(privileged).toBe(0);
});

test("account-scope change on foreground hides previous privileged data before reopening", async ({ employee }) => {
  const page = await employee.newPage();
  try {
  await page.goto("/admin");
  await expect(page.locator(".admin-main")).toBeVisible();
  await page.route("**/api/v1/auth", route => route.fulfill({ json: { passwordChangeRequired: false, accountRecoveryRequired: false, scope: "f".repeat(64) } }));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.locator(".admin-shell")).toHaveCount(0);
  await expect(page.locator("main.login [name=password]")).toBeVisible();
  } finally { await page.close(); }
});

test("locally confirmed logout clears the dashboard even when remote revocation is unresolved", async ({ employee }) => {
  const page = await employee.newPage();
  try {
  await page.goto("/admin");
  await expect(page.locator(".admin-main")).toBeVisible();
  await page.route("**/api/v1/auth", route => route.request().method() === "DELETE"
    ? route.fulfill({ status: 503, json: { localSignedOut: true, globalRevocationUnconfirmed: true, error: "Other sessions need review" } })
    : route.continue());
  await openMenu(page);
  await page.locator(".admin-tools summary").click();
  await page.locator(".admin-tools").getByRole("button", { name: "تسجيل الخروج", exact: true }).click();
  await expect(page.locator(".admin-shell")).toHaveCount(0);
  await expect(page.locator("main.login [name=password]")).toBeVisible();
  await expect(page.locator("main.login [role=status]")).toContainText("تعذّر تأكيد إنهاء الجلسات الأخرى");
  } finally { await page.close(); }
});

test("an old auth reply cannot reopen cached data after a hidden tab changes accounts", async ({ employee }) => {
  const page = await employee.newPage();
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  try {
    await page.goto('/admin');
    await expect(page.locator('.admin-main')).toBeVisible();
    let checks = 0;
    let entered!: () => void;
    const started = new Promise<void>(resolve => { entered = resolve; });
    await page.route('**/api/v1/auth', async route => {
      if (++checks === 1) {
        const response = await route.fetch(); entered(); await held;
        return route.fulfill({response}).catch(() => undefined);
      }
      return route.fulfill({json:{passwordChangeRequired:false,accountRecoveryRequired:false,scope:'f'.repeat(64)}});
    });
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await started;
    await page.evaluate(() => {
      Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.evaluate(() => {
      Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(() => checks).toBeGreaterThanOrEqual(2);
    await expect(page.locator('main.login [name=password]')).toBeVisible();
    release();
    await expect(page.locator('.admin-shell')).toHaveCount(0);
  } finally { release(); await page.close(); }
});
