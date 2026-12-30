import { expect, test } from "./staff-fixture";
import { answer, awake, openSection } from "./helpers";

test.use({ actionTimeout: 15_000 });

test("search, alerts, setup lists and the month's sheet work from the dashboard", async ({ employee }) => {
  const page = await employee.newPage();
  try {
    await page.goto("/admin");
    const main = page.locator("#main");
    await expect(main).toHaveAttribute("data-tab", "overview");
    await expect(page.getByRole("region", { name: "أرقام المتجر" })).toContainText("طلبات واتساب");
    // One search for everything: a section by what it is for, then a product.
    const phoneSearch = page.getByRole("button", { name: "ابحث في الداشبورد" });
    if (await phoneSearch.isVisible()) await phoneSearch.click();
    await page.locator("input[role=combobox]").fill("تليجرام");
    await page.getByRole("option", { name: /التنبيهات/ }).click();
    await expect(main).toHaveAttribute("data-tab", "alerts");
    await expect(main).toContainText("TELEGRAM_BOT_TOKEN");

    await openSection(page, "choiceGroups");
    await page.getByRole("button", { name: "ضيف التوضيح ده" }).click();
    await expect(page.locator(".admin-table")).toContainText("المقاس (رول أب)");
    await expect(page.getByRole("button", { name: "ضيف التوضيح ده" })).toHaveCount(0);
    await page.getByRole("button", { name: "إلغاء التعديلات" }).click();
    await answer(page);

    await openSection(page, "money");
    const [sheet] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "نزّل الشهر إكسل" }).click()]);
    expect(sheet.suggestedFilename()).toMatch(/^matba3ty-money-\d{4}-\d{2}\.xlsx$/);
  } finally { await page.close(); }
});

test("a second step shows its recovery codes before it can be switched on", async ({ employee }) => {
  const page = await employee.newPage();
  const sent: { action: string }[] = [];
  let on = false;
  const codes = Array.from({ length: 8 }, (_, index) => `AAAA-BBBB-CCCC-DDD${index + 2}`);
  // The provider is not part of the local demo, so its answers are written here.
  await page.route("**/api/v1/auth/security", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { demo: false, secondStep: on, codesReady: on, devices: [
      { id: "a".repeat(64), name: "كروم على ويندوز", at: "2026-12-30T10:00:00Z", current: true, open: true },
      { id: "b".repeat(64), name: "سفاري على آيفون", at: "2026-12-29T10:00:00Z", current: false, open: true },
    ] } });
    const body = route.request().postDataJSON() as { action: string };
    sent.push(body);
    if (body.action === "confirm") on = true;
    return route.fulfill({ json: body.action === "start" ? { qr: "data:image/svg+xml;utf-8,<svg xmlns='http://www.w3.org/2000/svg'/>", secret: "FICTIONAL", codes } : { ok: true } });
  });
  try {
    await page.goto("/admin/account");
    await page.getByRole("button", { name: "شغّل الدخول بخطوتين" }).click();
    await page.locator("input[autocomplete=current-password]").fill("fictional-password");
    await page.getByRole("button", { name: "كمّل", exact: true }).click();
    await expect(page.getByText(codes[0])).toBeVisible();
    await expect(page.getByAltText("كود QR لتطبيق التحقق")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "شغّله" })).toBeDisabled();
    await page.getByRole("checkbox", { name: /حفظتهم/ }).check();
    await expect(page.getByAltText("كود QR لتطبيق التحقق")).toBeVisible();
    await page.getByLabel(/اكتب الـ6 أرقام/).fill("١٢٣٤٥٦");
    await page.getByRole("button", { name: "شغّله" }).click();
    await expect(page.getByText("الدخول محتاج كلمة المرور وكود من موبايلك")).toBeVisible();
    expect(sent.map((item) => item.action)).toEqual(["start", "confirm"]);
    expect(sent[1]).toMatchObject({ code: "123456" });
    await page.getByRole("button", { name: "خرّج سفاري على آيفون" }).click();
    await expect.poll(() => sent.at(-1)).toMatchObject({ action: "end", id: "b".repeat(64) });
  } finally { await page.close(); }
});

test("the sign-in page asks for the phone's code only when the account needs it", async ({ page }) => {
  const sent: { code?: string }[] = [];
  await page.route("**/api/v1/auth", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const body = route.request().postDataJSON() as { code?: string };
    sent.push(body);
    if (!body.code) return route.fulfill({ json: { ok: false, codeRequired: true } });
    return route.fulfill({ status: 401, json: { error: "الكود مش صح أو وقته عدّى." } });
  });
  await page.goto("/admin");
  await page.locator("input[name=email]").fill("owner");
  await expect(page.locator("input[name=code]")).toHaveCount(0);
  await page.locator("input[name=password]").fill("fictional-password");
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.locator("input[name=code]")).toBeFocused();
  await expect(page.locator("#login-error")).toHaveCount(0);
  await page.locator("input[name=code]").fill("000000");
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.locator("#login-error")).toContainText("الكود مش صح");
  expect(sent.map((item) => item.code)).toEqual([undefined, "000000"]);
});

test("another product opens over this one, unsaved work is asked about, and saving stays on the product", async ({ employee }) => {
  const page = await employee.newPage();
  await page.goto("/admin/products/business-cards");
  const editor = page.getByTestId("product-editor"), title = editor.locator(".pe-title h2");
  const open = async (words: string) => {
    if (await page.locator(".admin-jump-open").isVisible()) await page.locator(".admin-jump-open").click();
    const box = page.getByRole("combobox", { name: "ابحث في الداشبورد" });
    await awake(box);
    await box.fill(words);
    await expect(box).toHaveValue(words);
    await page.getByRole("option").first().click();
  };
  await expect(title).not.toBeEmpty();
  const cards = await title.innerText();
  await open("flyers");
  await expect(page).toHaveURL(/\/admin\/products\/flyers$/);
  await expect(title).not.toHaveText(cards);
  const flyers = await title.innerText();
  await page.evaluate(() => { history.back(); });
  await expect(title).toHaveText(cards);
  await page.evaluate(() => { history.forward(); });
  await expect(title).toHaveText(flyers);
  await expect(page).toHaveTitle(/^flyers · المنتجات/);

  // The same section, another record: typed words are not dropped quietly.
  const brief = editor.locator("textarea[name=description]"), before = await brief.inputValue();
  await brief.fill("وصف تجريبي جديد");
  await open("business-cards");
  await expect(page.getByRole("alertdialog", { name: "تخرج من غير ما تحفظ؟" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(brief).toHaveValue("وصف تجريبي جديد");

  await editor.locator('[data-action="save"]').click();
  await expect(page.getByText(/^اتحفظ «/)).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/products\/flyers$/);
  await expect(brief).toHaveValue("وصف تجريبي جديد");
  await expect(editor.locator(".pe-title small")).toHaveText("كل حاجة محفوظة");
  // A second save works on the new copy.
  await brief.fill(before);
  await editor.locator('[data-action="save"]').click();
  await expect(editor.locator(".pe-title small")).toHaveText("كل حاجة محفوظة");
  const { config } = await (await employee.request.get("/api/v1/admin")).json() as { config: { products: { id: string; description: string }[] } };
  expect(config.products.find((item) => item.id === "flyers")!.description).toBe(before);

  await page.goto("/admin/products/not-here");
  await expect(page.getByText("المنتج not-here مش موجود")).toBeVisible();
});

test("taking home edits back can be undone, and then nothing is unsaved", async ({ employee }) => {
  const page = await employee.newPage();
  await page.goto("/admin/home");
  const field = page.locator('.home-editor [name="headline"]'), before = await field.inputValue();
  await field.fill("عنوان تجريبي");
  await page.getByRole("button", { name: "الغي تعديلاتي" }).click();
  await expect(field).toHaveValue(before);
  await page.getByRole("button", { name: "رجّع تعديلاتي" }).click();
  await expect(field).toHaveValue("عنوان تجريبي");
  await page.getByRole("button", { name: "الغي تعديلاتي" }).click();
  // Nothing is unsaved now, so leaving asks nothing.
  await page.goto("/admin/customers");
  await expect(page).toHaveURL(/\/admin\/customers$/);
});
