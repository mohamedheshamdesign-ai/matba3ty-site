import type { Page } from "@playwright/test";
import { test, expect } from "./staff-fixture";
import { openSection } from "./helpers";

// Tables contract (owner direction 2026-12-24): dashboard work is
// table-based, each row carries a 3-dot menu, and full edit opens a
// full page view — no popout editors. Demo data only.
async function openChoiceGroups(page: Page) {
  await page.goto("/admin");
  await openSection(page, "choiceGroups");
  await expect(
    page.getByRole("searchbox", { name: /بحث في مجموعات الاختيارات/ }),
  ).toBeVisible();
}

test("choice groups: table, 3-dot menu, full-page edit, no popout", async ({ employee }) => {
  const page = await employee.newPage();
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
