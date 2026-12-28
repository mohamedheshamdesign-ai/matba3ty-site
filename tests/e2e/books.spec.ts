import { randomUUID } from "node:crypto";
import type { APIRequestContext, Page } from "@playwright/test";
import { openOrder, openSection, picks, rowAction } from "./helpers";
import { expect, test } from "./staff-fixture";

async function newOrder(request: APIRequestContext, origin: string, name: string, phone: string) {
  const headers = { Origin: origin };
  const upload = await request.post("/api/v1/uploads", { headers, multipart: { purpose: "design",
    file: { name: "order.pdf", mimeType: "application/pdf", buffer: Buffer.from(`%PDF-1.7 fictional ${randomUUID()}`) } } });
  expect(upload.status()).toBe(201);
  const input = { idempotencyKey: randomUUID(), customer: { name, phone, email: "", address: "Fictional street 100" }, payment: "whatsapp", shippingId: "cairo",
    lines: [{ productId: "business-cards", sizeId: "card", paperId: "coated-350", quantity: 200, sides: 2, finishingIds: [], uploadId: (await upload.json()).id,
      selectedChoices: await picks(request, "business-cards", { quantity: "qty-200" }) }] };
  const reviewed = await (await request.post("/api/v1/orders/preview", { headers, data: input })).json();
  const created = await request.post("/api/v1/orders", { headers, data: { ...input, expectedTotal: reviewed.total, reviewId: reviewed.reviewId } });
  expect(created.status()).toBe(201);
  return { number: (await created.json()).number as string, total: Number(reviewed.total) };
}
const phoneNumber = () => `010${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const noSideScroll = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

test("a deposit, the rest and a mistake: the order always says what is left", async ({ employee, page: buyer, baseURL }) => {
  const name = `Fictional payer ${randomUUID().slice(0, 6)}`;
  const phone = phoneNumber();
  const { number, total } = await newOrder(buyer.request, new URL(baseURL!).origin, name, phone);
  const staff = await employee.newPage();
  try {
    await staff.goto("/admin");
    await openSection(staff, "orders");
    await openOrder(staff, number);
    const box = staff.getByRole("region", { name: "فلوس الطلب" });
    await box.getByRole("button", { name: "سجّل مبلغ وصلك" }).click();
    // Arabic digits, as many phones type them.
    await box.getByLabel("المبلغ بالجنيه").fill("١٠٠");
    await box.getByText("إنستاباي").click();
    await box.getByRole("button", { name: "سجّل المبلغ" }).click();
    await expect(box.locator(".entry-saved")).toContainText("100");
    await expect(box.locator(".figure").nth(2)).toContainText(String(total - 100));
    // A message is only prepared; nothing is sent or claimed.
    const link = await box.getByRole("link", { name: "جهّز رسالة للعميل" }).getAttribute("href");
    expect(decodeURIComponent(link!)).toContain(`https://wa.me/2${phone}`);
    expect(decodeURIComponent(link!)).toContain(number);
    await box.getByRole("button", { name: "سجّل مبلغ وصلك" }).click();
    await box.getByRole("button", { name: "الباقي كله" }).click();
    await box.getByRole("button", { name: "سجّل المبلغ" }).click();
    await expect(box.locator(".figure").nth(2)).toHaveAttribute("data-tone", "good");
    await expect(box.getByRole("button", { name: "سجّل مبلغ وصلك" })).toHaveCount(0);
    staff.once("dialog", (dialog) => dialog.accept());
    await rowAction(staff, /^إجراءات دفعة/, "اتسجلت غلط؟ الغيها");
    await expect(box.locator(".figure").nth(2)).toHaveAttribute("data-tone", "due");
    await noSideScroll(staff);

    // The customer's tracking page never shows who recorded what.
    const tracked = await buyer.request.post("/api/v1/tracking", { headers: { Origin: new URL(baseURL!).origin }, data: { number } });
    expect(await tracked.text()).not.toContain("instapay");
    expect((await buyer.request.post("/api/v1/admin/books", { headers: { Origin: new URL(baseURL!).origin }, data: {} })).status()).toBe(401);

    // The same customer, and the same job again with today's price.
    await openSection(staff, "customers");
    await staff.getByRole("searchbox", { name: "بحث باسم العميل أو الموبايل" }).fill(phone);
    await staff.getByRole("button", { name }).click();
    await expect(staff.locator(".admin-edit-page")).toContainText("الباقي عليه");
    await rowAction(staff, `إجراءات ${number}`, "كرّر الطلب");
    await expect(staff.locator("input[name=name]")).toHaveValue(name);
    await expect(staff.locator("input[name=phone]")).toHaveValue(phone);
    await expect(staff.getByRole("heading", { name: new RegExp(`تكرار الطلب`) })).toContainText(number);
  } finally { await staff.close(); }
});

test("an expense in three steps, and a purchase that is counted once", async ({ employee }) => {
  const staff = await employee.newPage();
  const label = `Fictional paper ${randomUUID().slice(0, 6)}`;
  try {
    await staff.goto("/admin");
    await openSection(staff, "money");
    const form = staff.getByRole("form", { name: "تسجيل مصروف" });
    const amount = String(1000 + Math.floor(Math.random() * 8000));
    await form.getByLabel("المبلغ بالجنيه").fill(amount);
    await form.getByText("إيجار").click();
    await form.getByRole("button", { name: "سجّل المصروف" }).click();
    const list = staff.getByRole("list", { name: "المصاريف" });
    await expect(list).toContainText(Number(amount).toLocaleString("en-US"));
    await noSideScroll(staff);

    await openSection(staff, "stock");
    await staff.getByRole("button", { name: "خامة جديدة" }).click();
    await staff.getByLabel("اسم الخامة").fill(label);
    await staff.getByLabel(/نبّهني لما توصل/).fill("20");
    await staff.getByRole("button", { name: "ضيف الخامة" }).click();
    const move = staff.getByRole("form", { name: "تسجيل حركة" });
    await expect(move).toBeVisible();
    await move.getByText("اشتريت").click();
    await move.getByLabel("كام فرخ؟").fill("100");
    await move.getByLabel(/دفعت كام/).fill("777");
    await move.getByRole("button", { name: "سجّل", exact: true }).click();
    await expect(staff.locator(".figure").first()).toContainText("100");
    await move.getByText("استخدمت").click();
    await move.getByLabel("كام فرخ؟").fill("500");
    await move.getByRole("button", { name: "سجّل", exact: true }).click();
    await expect(staff.locator("#main").getByRole("alert")).toContainText("المتسجل عندك 100");
    await move.getByLabel("كام فرخ؟").fill("85");
    await move.getByRole("button", { name: "سجّل", exact: true }).click();
    await expect(staff.locator(".figure").first()).toContainText("15");
    await staff.getByRole("button", { name: "رجوع للمخزون" }).click();
    await expect(staff.getByRole("row", { name: new RegExp(label) })).toContainText("قربت تخلص");
    await noSideScroll(staff);
    await openSection(staff, "money");
    await expect(staff.getByRole("list", { name: "المصاريف" }).getByText(label)).toHaveCount(1);
  } finally { await staff.close(); }
});

test("the board moves a job by the same rules, and the metre calculator never guesses", async ({ employee, page: buyer, baseURL }) => {
  const { number } = await newOrder(buyer.request, new URL(baseURL!).origin, "Fictional board", phoneNumber());
  const staff = await employee.newPage();
  try {
    await staff.goto("/admin");
    await openSection(staff, "production");
    await staff.getByPlaceholder("ابحث برقم الطلب أو العميل أو المنتج…").fill(number);
    const card = staff.locator(".board-card");
    await expect(card).toHaveCount(1);
    await card.getByRole("button", { name: /ابدأ مراجعة التصميم/ }).click();
    // Waiting for the customer's approval, so there is no way to start printing here.
    await expect(card).toContainText("جهّز معاينة");
    await expect(card.locator(".chip-button")).toHaveCount(0);
    await noSideScroll(staff);
    await card.locator(".board-open").click();
    await expect(staff.locator(".invoice h2")).toHaveText(number);

    await openSection(staff, "products");
    await staff.locator('.admin-tabs [data-section="simulator"]').click();
    await staff.getByRole("button", { name: "بانر واستيكر بالمتر" }).click();
    const add = staff.getByRole("button", { name: "+ خامة" });
    if (await add.isVisible()) await add.click();
    const name = `Fictional roll ${randomUUID().slice(0, 6)}`;
    await staff.getByLabel("اسم الخامة").fill(name);
    await staff.getByRole("button", { name: "حفظ الخامة" }).click();
    const result = staff.getByRole("region", { name: "السعر" });
    await expect(result).toContainText("لسه ما اتكتبش");
    await result.getByRole("button", { name: "اكتبه دلوقتي" }).click();
    await staff.getByLabel("سعر البيع لمتر الطباعة المربع").fill("200");
    await staff.getByRole("button", { name: "حفظ الخامة" }).click();
    await expect(result.locator(".roll-total")).toContainText("140");
    await expect(result).toContainText("مش معروف لحد ما تكتب التكلفة");
    await noSideScroll(staff);
  } finally { await staff.close(); }
});
