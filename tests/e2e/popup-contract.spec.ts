import type { Page } from "@playwright/test";
import { test, expect } from "./staff-fixture";

// Popup contract (owner UX 2026-12-21) on the choice-group editor:
// visible X, Esc and outside click close; unsaved changes ask
// «حفظ التغييرات؟» on every close path; focus returns to the opener.
// Demo data only — nothing is saved.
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

test("choice-group popup: Esc, outside, X, unsaved prompt, focus return", async ({ page }) => {
  await openChoiceGroups(page);
  const edit = page.locator('[data-action="edit-choice-group"]').first();
  await expect(edit).toBeVisible();
  const modal = page.locator(".admin-modal");

  // Clean close with Esc; focus returns to the edit button.
  await edit.click();
  await expect(modal).toBeVisible();
  await expect(modal.getByRole("button", { name: "إغلاق" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
  await expect(edit).toBeFocused();

  // Unsaved change: Esc asks first; cancel keeps editing.
  await edit.click();
  await expect(modal).toBeVisible();
  const name = modal.getByLabel(/اسم المجموعة كما يظهر للعميل/);
  await name.fill(`${await name.inputValue()} تجريبي`);
  await page.keyboard.press("Escape");
  const prompt = page.locator(".admin-modal-prompt");
  await expect(prompt).toBeVisible();
  await expect(prompt).toContainText("حفظ التغييرات؟");
  await prompt.getByRole("button", { name: "إلغاء" }).click();
  await expect(prompt).toBeHidden();
  await expect(modal).toBeVisible();

  // Outside click also asks; discard closes without saving.
  await page.locator(".admin-modal-backdrop").click({ position: { x: 4, y: 4 } });
  await expect(prompt).toBeVisible();
  await prompt.getByRole("button", { name: "خروج من غير حفظ" }).click();
  await expect(modal).toBeHidden();
  await expect(edit).toBeFocused();

  // X asks too when dirty.
  await edit.click();
  await expect(modal).toBeVisible();
  await name.fill(`${await name.inputValue()} تاني`);
  await modal.getByRole("button", { name: "إغلاق" }).click();
  await expect(prompt).toBeVisible();
  await prompt.getByRole("button", { name: "خروج من غير حفظ" }).click();
  await expect(modal).toBeHidden();
});
