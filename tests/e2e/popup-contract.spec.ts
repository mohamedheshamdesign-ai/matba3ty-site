import type { Page } from "@playwright/test";
import { test, expect } from "./staff-fixture";

// Tables contract (owner direction 2026-12-24): dashboard work is
// table-based, each row carries a 3-dot menu, and full edit opens a
// full page view — no popout editors. Demo data only.
async function openChoiceGroups(page: Page) {
  await page.goto("/admin");
  const form = page.locator("main.login form");
  if (await form.isVisible().catch(() => false)) {
    await form.locator('input[name="email"]').fill("demo@example.com");
    await form.locator('input[name="password"]').fill("demo-only-123");
    await form.getByRole("button", { name: "تسجيل الدخول" }).click();
  }
  await expect(page.locator("main.admin-main h1")).toBeVisible();
  const menu = page.locator(".admin-menu-button");
  if ((await menu.isVisible()) && (await menu.getAttribute("aria-expanded")) === "false")
    await menu.click();
  await page.getByRole("button", { name: "اختيارات العميل", exact: true }).click();
  await expect(
    page.getByRole("searchbox", { name: /بحث في مجموعات الاختيارات/ }),
  ).toBeVisible();
}

test("choice groups: table, 3-dot menu, full-page edit, no popout", async ({ page }) => {
  await openChoiceGroups(page);
  await expect(page.locator(".admin-table")).toBeVisible();
  await expect(page.locator(".admin-modal")).toHaveCount(0);
  const dots = page.locator(".row-menu-button").first();
  await dots.click();
  await page.getByRole("menuitem", { name: "تعديل كامل" }).click();
  const editPage = page.locator(".admin-edit-page");
  await expect(editPage).toBeVisible();
  await expect(page.locator(".admin-modal")).toHaveCount(0);
  await editPage.getByRole("button", { name: "رجوع لجدول المجموعات" }).click();
  await expect(page.locator(".admin-table")).toBeVisible();
});
