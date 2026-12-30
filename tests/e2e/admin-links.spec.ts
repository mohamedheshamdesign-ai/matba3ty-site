import { expect, test } from "./staff-fixture";
import { answer, openSection } from "./helpers";

test.use({ actionTimeout: 15_000 });

test("every dashboard page and record has a link that back, refresh and a new tab understand", async ({ employee, page: visitor }) => {
  const page = await employee.newPage();
  const place = () => new URL(page.url()).pathname;
  try {
    await page.goto("/admin");
    await openSection(page, "shipping");
    await expect.poll(place).toBe("/admin/shipping");
    await page.goBack();
    await expect(page.locator("#main")).toHaveAttribute("data-tab", "setup");
    await page.reload();
    await expect(page.locator("#main")).toHaveAttribute("data-tab", "setup");

    // A record opens at its own address, also in a tab of its own.
    await openSection(page, "products");
    await page.getByLabel("بحث في المنتجات").fill("business-cards");
    await page.locator('tr[data-product-id="business-cards"]').getByRole("button", { name: /^إجراءات/ }).click();
    await page.getByRole("menuitem", { name: "تعديل كامل" }).click();
    await expect.poll(place).toBe("/admin/products/business-cards");
    const second = await employee.newPage();
    await second.goto("/admin/products/business-cards");
    await expect(second.getByTestId("product-editor")).toBeVisible();
    await second.goto("/admin/orders/MT-0000000000");
    await expect(second.locator("#main")).toContainText("مش موجود، أو مش ضمن صلاحيات حسابك");
    await second.close();

    // Back asks before it drops typed work, and staying keeps the address too.
    const brief = page.locator("textarea[name=description]");
    await brief.fill("وصف تجريبي لسه ما اتحفظش");
    // A stopped move never finishes, so it is started from inside the page.
    const back = () => page.evaluate(() => { history.back(); });
    await back();
    const box = page.getByRole("alertdialog");
    await expect(box).toBeVisible();
    // Enter must never do the risky one.
    await expect(box.getByRole("button").nth(1)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(brief).toHaveValue("وصف تجريبي لسه ما اتحفظش");
    await expect.poll(place).toBe("/admin/products/business-cards");
    await back();
    await answer(page);
    await expect.poll(place).toBe("/admin/products");
    await expect(brief).toHaveCount(0);
  } finally { await page.close(); }

  // The address gives a stranger nothing but the sign-in page.
  await visitor.goto("/admin/products/business-cards");
  await expect(visitor.locator(".admin-main")).toHaveCount(0);
  await expect(visitor.locator("main.login")).toBeVisible();
});
