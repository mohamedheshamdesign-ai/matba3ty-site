import { test, expect } from "./staff-fixture";
import { answer, openSection, rowAction } from "./helpers";

test("an offer made in the dashboard is sold at its own price, and leaves when it is deleted", async ({ employee, browser, baseURL }, info) => {
  const page = await employee.newPage();
  const name = `عرض تجربة ${info.project.name}`;
  await page.goto("/admin");
  await openSection(page, "offers");
  const save = page.locator("[data-action=save]");
  await page.getByRole("button", { name: "عرض جديد" }).click();
  await page.getByLabel("اسم العرض").fill(name);
  const search = page.getByPlaceholder("اكتب اسم المنتج");
  for (let index = 0; index < 2; index++) {
    await search.fill("كروت شخصية");
    await page.locator(".sadd-list button").first().click();
    await expect(page.locator(".offer-item")).toHaveCount(index + 1);
  }
  await page.locator(".offer-item").last().getByRole("textbox").fill("تصميم تاني");
  await page.getByLabel(/سعر العرض كله/).fill("777");
  await save.click();
  await expect(save).toBeHidden();
  await page.goto("/admin/offers");
  await expect(page.locator("tr").filter({ hasText: name })).toContainText("ظاهر للعميل");

  const visitor = await browser.newContext({ baseURL });
  const shop = await visitor.newPage();
  await shop.goto("/categories/offers");
  const card = shop.locator(".product-card").filter({ hasText: name });
  await expect(card).toContainText("777");
  await expect(card).not.toContainText("ابتداءً من");
  await card.getByRole("link", { name }).click();
  await expect(shop.locator(".offer-contents li")).toHaveCount(2);
  await expect(shop.locator(".price-panel .price")).toContainText("777");
  const order = shop.locator(".price-panel a.whatsapp");
  await expect(order).toHaveText(/أكد على واتساب/);
  const message = decodeURIComponent((await order.getAttribute("href"))!);
  expect(message).toContain(name);
  expect(message).toContain("تصميم تاني");
  expect(message).toContain("777 جنيه");
  await shop.getByRole("button", { name: "أضف إلى السلة" }).click();
  await expect(shop.getByText("اتضاف للسلة")).toBeVisible();
  await shop.goto("/cart");
  await expect(shop.locator(".cart-line")).toContainText("عرض كامل");
  await expect(shop.locator(".cart-line-price")).toContainText("777");

  await rowAction(page, new RegExp(`^إجراءات ${name}`), "حذف");
  await answer(page);
  await save.click();
  await expect(save).toBeHidden();
  await shop.reload();
  await expect(shop.locator(".cart-line")).toContainText("مش متاح دلوقتي");
  await visitor.close();
  await page.close();
});
