import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./staff-fixture";
import { answer, openQuote, openSection } from "./helpers";

test.use({ actionTimeout: 15_000 });

/** Reloads, and says whether the browser asked before losing the page. */
async function reloadAsks(page: Page) {
  let asked = false;
  page.once("dialog", (dialog) => { asked = dialog.type() === "beforeunload"; void dialog.accept(); });
  await page.reload();
  page.removeAllListeners("dialog");
  await expect(page.locator(".admin-main")).toBeVisible();
  return asked;
}

test("an order or an offer that is still being written is not lost in silence", async ({ employee, page: buyer, baseURL }) => {
  const headers = { Origin: new URL(baseURL!).origin };
  const asked = await buyer.request.post("/api/v1/quotations", { headers, data: {
    key: randomUUID(), name: `Fictional ${randomUUID().slice(0, 8)}`, phone: "01000000000", destination: "الجيزة",
    items: [{ product: "", quantity: 3, files: [], notes: "بند تجريبي" }],
  } });
  const { number } = await asked.json();
  const staff = await employee.newPage();
  try {
    await staff.goto("/admin");
    // Looking at an offer is not writing one.
    let quote = await openQuote(staff, number);
    await quote.getByLabel(/إجمالي العرض شامل التسليم/).click();
    expect(await reloadAsks(staff)).toBe(false);
    quote = await openQuote(staff, number);
    await quote.getByLabel(/إجمالي العرض شامل التسليم/).fill("900");
    expect(await reloadAsks(staff)).toBe(true);

    // A catalogue order stays open behind another page.
    await openSection(staff, "pos");
    const choose = staff.getByRole("group", { name: "نوع الطلب" });
    const paper = staff.getByRole("radio", { name: /^350 جرام/ });
    await expect(choose).toBeVisible();
    await staff.getByRole("group", { name: "ورق الكروت" }).getByText("350 جرام").click();
    await expect(paper).toBeChecked();
    await openSection(staff, "leads");
    await openSection(staff, "pos");
    await expect(paper).toBeChecked();
    await choose.getByRole("button", { name: "بسعر متفق عليه" }).click();
    await answer(staff);
    const form = staff.getByRole("form", { name: "طلب جديد" });
    await form.getByLabel("اسم العميل").fill("عميل تجريبي");
    expect(await reloadAsks(staff)).toBe(true);
  } finally { await staff.close(); }
});

test("the quote form names the field that is wrong and opens like the product page", async ({ page }) => {
  await page.goto("/quote");
  const review = page.getByRole("button", { name: "راجع طلبك" });
  const quantity = page.locator("[name=quantity]"), notes = page.locator("[name=notes]"), phone = page.locator("[name=phone]");
  await review.click();
  await expect(quantity).toBeFocused();
  await expect(quantity).toHaveAttribute("aria-invalid", "true");
  await expect(quantity).toHaveAccessibleDescription(/اكتب الكمية/);
  await quantity.fill("-5");
  await review.click();
  await expect(quantity).toBeFocused();
  await quantity.fill("5");
  await expect(quantity).not.toHaveAttribute("aria-invalid", "true");
  await review.click();
  await expect(notes).toBeFocused();
  await notes.fill("بند تجريبي");
  await page.locator("[name=name]").fill("عميل تجريبي");
  await phone.fill("0123");
  await page.locator("[name=destination]").selectOption("القاهرة");
  await review.click();
  await expect(phone).toBeFocused();
  await expect(phone).toHaveAccessibleDescription(/11 رقم/);
  await phone.fill("01000000000");
  // The same product opens with the same choices as on its own page.
  await page.getByRole("combobox").first().fill("كروت شخصية");
  await page.getByRole("option", { name: "كروت شخصية", exact: true }).click();
  await quantity.fill("100");
  await expect(page.getByRole("region", { name: "ملخص اختياراتك" })).toContainText("وش واحد");
  await review.click();
  await expect(page.getByRole("heading", { name: "راجع طلب التسعير" })).toBeVisible();
});

test("the home page fits the narrowest phones", async ({ page }) => {
  for (const width of [320, 344]) {
    await page.setViewportSize({ width, height: 640 });
    await page.goto("/");
    const cut = await page.locator(".hero *").evaluateAll((all) => all.filter((item) => {
      const box = item.getBoundingClientRect();
      return box.width > 2 && (box.left < -1 || box.right > innerWidth + 1);
    }).map((item) => item.className));
    expect(cut).toEqual([]);
  }
});
