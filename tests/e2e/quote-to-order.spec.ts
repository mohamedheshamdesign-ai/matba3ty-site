import { expect, test } from "./staff-fixture";
import { randomUUID } from "node:crypto";
import { openOrder, openQuote, openSection, picks } from "./helpers";

// A step that never comes fails here, not at the end of the test.
test.use({ actionTimeout: 15_000 });

// The whole road of one job the catalogue cannot price: the customer asks,
// staff price it by hand, the customer accepts from a private link, staff
// turn it into an order, and it is printed, delivered and paid in two parts.
test("a custom quote becomes an order and ends with its money written down", async ({ employee, browser, page: buyer, baseURL }, info) => {
  test.setTimeout(150_000);
  const headers = { Origin: new URL(baseURL!).origin };
  const name = `Fictional road ${randomUUID().slice(0, 8)}`;
  const staff = await employee.newPage();
  const phone = await browser.newContext({ baseURL });
  const fits = async (page: typeof staff) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  try {
    const asked = await buyer.request.post("/api/v1/quotations", { headers, data: {
      key: randomUUID(), name, phone: "01000000000", destination: "الجيزة",
      items: [{ product: "business-cards", quantity: 730, width: 85, height: 55, files: [], notes: "ورق خاص", selectedChoices: await picks(buyer.request, "business-cards") }],
    } });
    expect(asked.status()).toBe(201);
    const { number } = await asked.json();

    await staff.goto("/admin");
    const quote = await openQuote(staff, number);
    await expect(quote).toContainText("8.5 × 5.5");
    await quote.getByLabel(/إجمالي العرض شامل التسليم/).fill("1234");
    await quote.getByLabel(/العرض ساري لحد/).fill(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
    await quote.getByLabel(/هيجهز في/).fill("4 أيام شغل");
    await quote.getByLabel(/العربون المطلوب/).fill("500");
    await quote.getByLabel(/المواصفات المتفق عليها/).fill("شروط تجريبية للاختبار");
    await quote.getByRole("button", { name: "نشر العرض للعميل" }).click();
    await quote.getByRole("button", { name: "جهّز رابط العرض للعميل" }).click();
    const link = decodeURIComponent((await quote.getByRole("link", { name: "ابعته للعميل على واتساب" }).getAttribute("href"))!).split("\n").at(-1)!;
    expect(new URL(link).search).toBe("");

    // Another phone, with no session of its own: the link alone opens it.
    const customer = await phone.newPage();
    await customer.goto(link);
    const offer = customer.locator("#quotes article");
    await expect(offer).toContainText("1,234");
    await expect(offer).toContainText("4 أيام شغل");
    expect(customer.url()).not.toContain(number);
    await fits(customer);
    await customer.screenshot({ path: info.outputPath("offer.png"), fullPage: true });
    await offer.getByRole("button", { name: /أوافق على العرض|أسجّل موافقتي/ }).click();
    await expect(offer).toContainText("تم قبول العرض");

    await staff.reload();
    await (await openQuote(staff, number)).getByRole("button", { name: "حوّل العرض لطلب" }).click();
    const form = staff.getByRole("form", { name: "طلب جديد" });
    await expect(form.getByLabel("اسم العميل")).toHaveValue(name);
    await expect(form.getByLabel("العربون المتفق عليه")).toHaveValue("500");
    await form.getByLabel("العنوان بالتفصيل").fill("شارع تجريبي 12، الدور التالت");
    await form.getByText("مستنيينه من العميل").click();
    await fits(staff);
    await staff.screenshot({ path: info.outputPath("form.png"), fullPage: true });
    await form.getByRole("button", { name: /سجّل الطلب/ }).click();
    const done = staff.getByRole("status", { name: "الطلب اتسجّل" });
    await expect(done).toContainText("1,234");
    const order = await done.locator("h2 bdi").innerText();
    await staff.screenshot({ path: info.outputPath("saved.png"), fullPage: true });
    await done.getByRole("button", { name: "افتح الطلب" }).click();

    const invoice = staff.locator(".invoice");
    await expect(invoice.locator("h2").first()).toHaveText(order);
    await expect(invoice).toContainText("8.5 × 5.5");
    await expect(invoice).toContainText("سعر متفق عليه");
    await staff.screenshot({ path: info.outputPath("order.png"), fullPage: true });
    await invoice.getByRole("button", { name: /سجّل العربون/ }).click();
    await invoice.getByRole("button", { name: "سجّل المبلغ" }).click();
    await expect(invoice.locator(".money-box")).toContainText("734");

    await invoice.getByRole("button", { name: "ابدأ مراجعة التصميم" }).click();
    await invoice.locator("input[type=file]").setInputFiles({ name: "proof.png", mimeType: "image/png",
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
    await invoice.getByRole("button", { name: "نشر المعاينة للعميل" }).click();
    await expect(invoice).toContainText("في انتظار موافقة العميل");
    // The customer presses the same link in the chat again.
    await customer.goto(link);
    await customer.getByRole("button", { name: /متابعة الطلب المرتبط/ }).click();
    const track = customer.locator(".tracking-wrap section[aria-live]").first();
    await expect(track).toContainText("معاينة تصميمك جاهزة");
    const file = customer.waitForEvent("download");
    await track.getByRole("button", { name: "تحميل نسخة المراجعة" }).click();
    await file;
    await track.getByRole("button", { name: /أوافق على طباعتها/ }).click();
    await expect(track).toContainText("التصميم معتمد");

    await staff.reload();
    await openSection(staff, "orders");
    await openOrder(staff, order);
    await invoice.getByRole("button", { name: "ابدأ الطباعة" }).click();
    await expect(invoice.locator(".next-step")).toContainText("في الطباعة");
    const { orders } = await (await staff.request.get("/api/v1/admin")).json();
    const { job } = orders.find((item: { number: string }) => item.number === order);
    expect((await staff.request.patch("/api/v1/admin/jobs", { headers, data: { kind: "job", number: order, value: { ...job, checked: true } } })).ok()).toBe(true);
    await staff.reload();
    await openSection(staff, "production");
    for (const move of ["خلص، جاهز للتسليم", "خرج للعميل", "اتسلّم للعميل"])
      await staff.getByRole("button", { name: `${move}: ${order}` }).click();
    await expect(staff.locator(".board")).not.toContainText(order);

    await openSection(staff, "money");
    const month = staff.locator("#main");
    await expect(month).toContainText(order);
    await expect(month.locator("li, tr").filter({ hasText: order }).first()).toContainText("734");
    await fits(staff);
    await staff.screenshot({ path: info.outputPath("money.png"), fullPage: true });
  } finally { await staff.close(); await phone.close(); }
});

test("typed work survives, and nothing saved is called unsaved", async ({ employee, page: buyer, baseURL }) => {
  const headers = { Origin: new URL(baseURL!).origin };
  const name = `Fictional draft ${randomUUID().slice(0, 8)}`;
  // Customers are grouped by phone, so this run needs one of its own.
  const phone = `010000${String(Date.now()).slice(-5)}`;
  const staff = await employee.newPage();
  const dialogs: string[] = [];
  staff.on("dialog", (dialog) => { dialogs.push(dialog.message()); void dialog.accept(); });
  try {
    const asked = await buyer.request.post("/api/v1/quotations", { headers, data: {
      key: randomUUID(), name, phone, destination: "الجيزة",
      items: [{ product: "", quantity: 3, files: [], notes: "بند تجريبي" }],
    } });
    const { number, token } = await asked.json();
    await buyer.request.post("/api/v1/whatsapp-leads", { headers, data: { origin: "product", productName: name, choices: "ورق أصفر · الكمية: 100", quantity: 100 } });

    await staff.goto("/admin");
    let quote = await openQuote(staff, number);
    await quote.getByLabel(/إجمالي العرض شامل التسليم/).fill("١٥٠٠");
    await quote.getByLabel(/المواصفات المتفق عليها/).fill("نص لسه ما اتبعتش");
    await openSection(staff, "orders");
    quote = await openQuote(staff, number);
    await expect(quote.getByLabel(/إجمالي العرض شامل التسليم/)).toHaveValue("1500");
    await expect(quote.getByLabel(/المواصفات المتفق عليها/)).toHaveValue("نص لسه ما اتبعتش");
    await quote.getByRole("button", { name: "نشر العرض للعميل" }).click();

    // The shop takes the offer back while the customer is reading it.
    await buyer.goto(`/track#q=${number}&t=${token}`);
    const offer = buyer.locator("#quotes article");
    await expect(offer).toContainText("1,500");
    await quote.getByRole("button", { name: /اسحب العرض/ }).click();
    await expect(quote.getByRole("button", { name: "نشر العرض للعميل" })).toBeVisible();
    await offer.getByRole("button", { name: "أوافق على العرض" }).click();
    await expect(offer).toContainText("المطبعة بتعدّل العرض");
    await expect(offer).toContainText(number);

    // A press becomes an order; the old quantity stays out of the words.
    dialogs.length = 0;
    await openSection(staff, "leads");
    await staff.getByRole("searchbox", { name: /ابحث|بحث/ }).last().fill(name);
    await staff.locator("#main").getByRole("button", { name: "سجّله طلب" }).first().click();
    const form = staff.getByRole("form", { name: "طلب جديد" });
    await expect(form.getByLabel("المواصفات")).toHaveValue("ورق أصفر");
    await form.getByLabel("اسم العميل").fill(name);
    await form.getByLabel("رقم الموبايل").fill(phone);
    await form.getByLabel("السعر كله").fill("250");
    await form.getByLabel("العنوان بالتفصيل").fill("شارع تجريبي 12، الدور التالت");
    await form.getByText("مستنيينه من العميل").click();
    await form.getByRole("button", { name: /سجّل الطلب/ }).click();
    await expect(staff.getByRole("status", { name: "الطلب اتسجّل" })).toBeVisible();

    // Leaving the saved order for another job asks nothing.
    await openSection(staff, "customers");
    await staff.locator("#main").getByRole("searchbox").last().fill(name);
    await staff.locator("#main").getByRole("button", { name: new RegExp(name) }).first().click();
    await staff.locator("#main").getByLabel(/^إجراءات MT-/).first().click();
    await staff.getByText("كرّر الطلب", { exact: true }).first().click();
    await expect(form.getByLabel("السعر كله")).toHaveValue("250");
    expect(dialogs).toEqual([]);
  } finally { await staff.close(); }
});
