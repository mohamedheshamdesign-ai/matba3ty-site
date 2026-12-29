import { expect, test } from "./staff-fixture";
import { openSection } from "./helpers";

const product = "/products/business-cards";
type Config = { shipping: object[]; discounts: object[]; settings: object; products: { id: string; slug: string }[] };

test.beforeEach(({ context }) =>
  context.route(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//, (route) => route.fulfill({ body: "blocked in tests" })));

test("the fee and the code reach the cart, the message and the order staff write", async ({ page, employee }, info) => {
  test.setTimeout(90_000);
  const headers = { Origin: "http://127.0.0.1:3100" };
  const read = async () => (await employee.request.get("/api/v1/admin")).json();
  const save = async (section: keyof Config, value: unknown) => {
    const { version } = await read();
    const reply = await employee.request.patch("/api/v1/admin", { headers, data: { section, value, version } });
    expect(reply.status(), await reply.text()).toBe(200);
  };
  const before: Config = (await read()).config;
  const name = `سلة وهمية ${info.project.name}`;
  const total = page.locator(".cart-total");
  try {
    await save("shipping", [{ id: "cairo", name: "القاهرة", fee: "60", enabled: true }, { id: "giza", name: "الجيزة", fee: "0", enabled: false }]);
    await save("discounts", [{ code: "FAKE10", percent: 10, minimum: "100", expires: new Date(Date.now() + 86_400_000).toISOString(), active: true }]);

    await page.goto(product);
    await page.getByRole("button", { name: "أضف إلى السلة", exact: true }).click();
    await page.goto("/cart");
    await expect(page.locator(".cart-line-price")).toHaveText(/\d/);
    const print = Number((await page.locator(".cart-line-price").textContent())!.replace(/[^0-9.]/g, "").replace(/\.$/, ""));
    await expect(total).toContainText("الشحن يتم تأكيده حسب المحافظة والعنوان على واتساب.");
    const message = async () => decodeURIComponent((await page.getByRole("link", { name: /أكد على واتساب/ }).getAttribute("href"))!);
    expect(await message()).toContain("قبل الشحن");

    // A governorate without a fee keeps today's words.
    await page.getByLabel("المحافظة").selectOption("الجيزة");
    await expect(total).toContainText("الشحن يتم تأكيده");
    await page.getByLabel("المحافظة").selectOption("القاهرة");
    await expect(total).toContainText(`${print + 60}`);
    await expect(total).toContainText("شحن القاهرة");
    expect(await message()).toContain(`الشحن (القاهرة): 60 جنيه`);

    // A wrong code says why and changes nothing.
    await page.getByText("عندك كود خصم؟").click();
    await page.getByLabel("الكود").fill("nope");
    await page.getByRole("button", { name: "طبّق الكود" }).click();
    await expect(page.locator("#coupon-problem")).toContainText("مش شغّال");
    await expect(total).toContainText(`${print + 60}`);
    await page.getByLabel("الكود").fill("fake10");
    await page.getByRole("button", { name: "طبّق الكود" }).click();
    const off = Math.round(print / 10), due = print - off + 60;
    await expect(total).toContainText(`${due}`);
    await expect(total).toContainText("FAKE10");
    // The keyboard stays where the work is, both ways.
    const remove = page.getByRole("button", { name: "شيل الكود" });
    await expect(remove).toBeFocused();
    await remove.click();
    await expect(page.getByLabel("الكود")).toBeFocused();
    await expect(total).toContainText(`${print + 60}`);
    await page.getByLabel("الكود").fill("fake10");
    await page.keyboard.press("Enter");
    await expect(total).toContainText(`${due}`);
    expect(await message()).toContain(`كود الخصم FAKE10 (10٪): خصم ${off} جنيه`);
    expect(await message()).toContain(`شامل الشحن:* ${due} جنيه`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({ path: info.outputPath("cart.png"), fullPage: true });

    await page.reload();
    await expect(total).toContainText(`${due}`);
    await page.getByLabel("الاسم", { exact: true }).fill(name);
    const opened = page.context().waitForEvent("page");
    await page.getByRole("link", { name: /أكد على واتساب/ }).click();
    await (await opened).close();
    const find = async () => (await read()).whatsappLeads.find((lead: { customerName?: string }) => lead.customerName === name);
    await expect.poll(find).toMatchObject({ shownPrice: String(due), printPrice: String(print), coupon: { code: "FAKE10", discount: String(off) }, shipping: { name: "القاهرة", fee: "60" } });

    // Staff start from the same figures.
    const staff = await employee.newPage();
    await staff.goto("/admin");
    await openSection(staff, "leads");
    await staff.getByLabel("بحث في طلبات واتساب").fill(name);
    const row = staff.getByLabel("طلبات واتساب", { exact: true }).locator("tbody tr");
    await expect(row).toContainText("بكود FAKE10");
    await staff.screenshot({ path: info.outputPath("lead.png") });
    await row.getByRole("button", { name: "سجّله طلب" }).first().click();
    const form = staff.getByRole("form", { name: "طلب جديد" });
    await expect(form.getByLabel("مبلغ التوصيل")).toHaveValue("60");
    await expect(form.getByLabel(/خصم كود/)).toHaveValue(String(off));
    await expect(form.locator(".staff-total")).toContainText(`${due}`);
    await staff.screenshot({ path: info.outputPath("order.png"), fullPage: true });
    await staff.close();
  } finally {
    await save("shipping", before.shipping);
    await save("discounts", before.discounts);
  }
  await page.goto("/cart");
  await expect(total).toContainText("إجمالي");
  await expect(page.getByText("عندك كود خصم؟")).toHaveCount(0);
});

test("a price is approved from the price review, and «تراجع» takes it back", async ({ employee }, info) => {
  const headers = { Origin: "http://127.0.0.1:3100" };
  const read = async () => (await employee.request.get("/api/v1/admin")).json();
  const { config }: { config: { products: { id: string; name: string; slug: string; saleMode: string; pricingMode: string; inquiries: boolean; active: boolean; seededPrice: boolean; combinationPrices: { price: string }[] }[] } } = await read();
  const item = config.products.find((entry) => (entry.active || entry.inquiries) && entry.saleMode === "detailed" && entry.pricingMode === "fixed" &&
    entry.combinationPrices.length && entry.seededPrice && !/business-cards|flyers/.test(entry.slug))!;
  const now = async () => (await read()).config.products.find((entry: { id: string }) => entry.id === item.id);
  const page = await employee.newPage();
  page.on("dialog", (dialog) => void dialog.accept());
  try {
    await page.goto("/admin");
    await openSection(page, "prices");
    await page.getByPlaceholder("ابحث باسم المنتج…").fill(item.name);
    await page.getByRole("button", { name: `اعتمد سعر ${item.name}`, exact: true }).click();
    await expect(page.getByText(`سعر «${item.name}» بقى معتمد.`)).toBeVisible();
    expect(await now()).toMatchObject({ seededPrice: false, approvedPrice: expect.stringMatching(/^\d/) });
    await page.screenshot({ path: info.outputPath("approved.png") });
    await page.getByPlaceholder("ابحث باسم المنتج…").fill(item.name);
    await page.getByRole("button", { name: `تراجع عن اعتماد سعر ${item.name}`, exact: true }).click();
    await expect(page.getByText(`رجع سعر «${item.name}» مبدئي لحد ما تعتمده.`)).toBeVisible();
    expect((await now()).seededPrice).toBe(true);
    expect((await now()).approvedPrice).toBeUndefined();

    // Two at once, chosen one by one.
    await page.getByPlaceholder("ابحث باسم المنتج…").fill("");
    const picks = page.locator(".price-table").getByRole("checkbox");
    await picks.nth(0).check();
    await picks.nth(1).check();
    await page.screenshot({ path: info.outputPath("picked.png") });
    await page.getByRole("button", { name: "اعتمد المختار (2)" }).click();
    await expect(page.getByText(/اتعتمدت أسعار/)).toBeVisible();
  } finally {
    const { version } = await read();
    const changed = (await read()).config.products.filter((entry: { id: string; seededPrice: boolean }) =>
      !entry.seededPrice && config.products.find((old) => old.id === entry.id)?.seededPrice).map((entry: { id: string }) => entry.id);
    if (changed.length) expect((await employee.request.post("/api/v1/admin/price-approval", { headers, data: { ids: changed, approved: false, version } })).status()).toBe(200);
    await page.close();
  }
});

test("editing a price in the product page says it is approved, and can be undone", async ({ employee }, info) => {
  const headers = { Origin: "http://127.0.0.1:3100" };
  const read = async () => (await employee.request.get("/api/v1/admin")).json();
  const find = async () => (await read()).config.products.find((entry: { id: string }) => entry.id === "thank-you");
  const original = await find();
  const page = await employee.newPage();
  page.on("dialog", (dialog) => void dialog.accept());
  try {
    await page.goto("/admin");
    await openSection(page, "products");
    await page.locator('tr[data-product-id="thank-you"]').first().getByRole("button", { name: /^إجراءات/ }).click();
    await page.getByRole("menuitem", { name: "تعديل كامل" }).click();
    const cell = page.locator('.pc-money input[aria-label^="سعر "]').first();
    await cell.fill(String(Number(await cell.inputValue()) + 11));
    await page.locator('[data-action="save"]').click();
    await expect(page.getByText(/السعر ده بقى معتمد/)).toBeVisible();
    expect(await find()).toMatchObject({ seededPrice: false, approvedPrice: expect.stringMatching(/^\d/) });
    await page.screenshot({ path: info.outputPath("edited.png") });
    await page.getByRole("button", { name: "تراجع", exact: true }).click();
    await expect(page.getByText(/الرقم نفسه ما اتغيّرش/)).toBeVisible();
    expect((await find()).seededPrice).toBe(true);
  } finally {
    const { version } = await read();
    expect((await employee.request.patch("/api/v1/admin", { headers, data: { section: "products", item: original, version } })).status()).toBe(200);
    await page.close();
  }
});

test("a page older than the price never goes back to its old numbers", async ({ page }) => {
  // The server answers 50 more than the numbers this page was built with.
  await page.route("**/api/v1/line-prices", async (route) => {
    const reply = await route.fetch();
    const data = await reply.json();
    for (const line of data.lines) line.price = String(Number(line.price) + 50);
    await new Promise((done) => setTimeout(done, 300));
    await route.fulfill({ response: reply, json: data });
  });
  await page.goto(product);
  const table = page.locator(".quantity-table");
  await expect(table).toContainText("بيتحدّث…");
  const price = page.locator(".price-panel .price");
  const first = await price.textContent();
  await table.getByRole("button", { name: /^اختيار كمية/, pressed: false }).nth(1).click();
  await expect(price).toHaveText("جاري الحساب…");
  await expect(table).toContainText("بيتحدّث…");
  await expect(price).toHaveText(/\d/);
  expect(await price.textContent()).not.toBe(first);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});
