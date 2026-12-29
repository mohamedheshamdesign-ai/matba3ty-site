import type { BrowserContext, Page } from "@playwright/test";
import { expect, test } from "./staff-fixture";
import { openSection } from "./helpers";

// The whole ordering model end to end, with fictional data: discovery,
// configuration, cart, the WhatsApp record, the dashboard and access rules.
// WhatsApp itself is never opened: every request to it is dropped.

const product = "/products/business-cards";
const amount = (text: string | null) =>
  Number((text ?? "").replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632)).replace(/[^\d.]/g, "").replace(/\.$/, ""));
const panelPrice = (page: Page) => page.getByLabel("ملخص السعر والطلب").locator(".price");

async function closeWhatsApp(context: BrowserContext) {
  await context.route(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//, (route) => route.fulfill({ body: "blocked in tests" }));
}
async function shownPrice(page: Page) {
  await expect(panelPrice(page)).toHaveText(/\d/);
  return amount(await panelPrice(page).textContent());
}
async function addToCart(page: Page) {
  await page.getByRole("button", { name: "أضف إلى السلة", exact: true }).click();
  await expect(page.getByText("اتضاف للسلة.")).toBeVisible();
}
async function adminData(employee: BrowserContext) {
  return (await employee.request.get("/api/v1/admin")).json();
}

test.beforeEach(async ({ context }) => closeWhatsApp(context));

test("A: a visitor reaches a product from the home page and from search", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toHaveCount(1);
  await page.goto("/products?q=" + encodeURIComponent("كروت شخصية"));
  await page.locator(`main a[href="${product}"]`).first().click();
  // The first visit compiles the page in development.
  await expect(page).toHaveURL(new RegExp(product), { timeout: 20_000 });
  await expect(page.getByRole("heading", { level: 1 })).toContainText("كروت شخصية");
  await expect(page.getByRole("link", { name: "أكد على واتساب" }).first()).toHaveAttribute("href", /^https:\/\/wa\.me\/20\d{10}\?text=/);
});

test("A2: a returning visitor repeats the last WhatsApp request from the same device", async ({ page, context }) => {
  await page.goto("/cart");
  await expect(page.getByRole("heading", { name: "السلّة فاضية" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "اطلب تاني" })).toHaveCount(0);
  await page.goto(product);
  await shownPrice(page);
  const popup = context.waitForEvent("page");
  await page.locator(".price-panel").getByRole("link", { name: "أكد على واتساب" }).click();
  await (await popup).close();
  await page.goto("/track");
  await expect(page.getByRole("heading", { name: "اطلب تاني" })).toBeVisible();
  // An old saved price must never come back as today's price.
  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("mt_recent")!);
    saved[0].items[0].price = "1";
    localStorage.setItem("mt_recent", JSON.stringify(saved));
  });
  await page.reload();
  await page.getByRole("button", { name: /^اطلب .+ تاني$/ }).click();
  await expect(page).toHaveURL(/\/cart$/);
  const line = page.locator(".cart-line");
  await expect(line).toHaveCount(1);
  await expect(line).toContainText("نفس تصميم طلبي السابق");
  await expect.poll(async () => amount(await line.locator(".cart-line-price").textContent())).toBeGreaterThan(1);
  await expect(page.getByRole("heading", { name: "اطلب تاني" })).toHaveCount(0);
  const saved = page.waitForRequest((request) => request.url().endsWith("/api/v1/whatsapp-leads"));
  const second = context.waitForEvent("page");
  await page.getByRole("link", { name: /أكد على واتساب/ }).last().click();
  await (await second).close();
  expect((await saved).postDataJSON().notes).toContain("نفس تصميم طلبي السابق");
  await line.getByRole("button", { name: /احذف/ }).click();
  await page.getByRole("button", { name: "امسح القايمة" }).click();
  await expect(page.getByRole("heading", { name: "اطلب تاني" })).toHaveCount(0);
});

test("B: the price follows the choices and matches the server", async ({ page }) => {
  await page.goto(product);
  const first = await shownPrice(page);
  const answered = page.waitForResponse((reply) => reply.url().includes("/api/v1/line-prices") && reply.ok());
  await page.locator(".quantity-table tbody tr").last().getByRole("button").click();
  const { prices, lines } = await (await answered).json();
  await expect.poll(async () => amount(await panelPrice(page).textContent())).not.toBe(first);
  const shown = await shownPrice(page);
  expect(shown).toBeGreaterThan(first);
  expect(JSON.stringify(prices ?? lines)).toContain(String(shown));
});

test("C: the cart keeps, changes and removes a line", async ({ page }) => {
  await page.goto(product);
  const price = await shownPrice(page);
  await addToCart(page);
  await page.goto("/cart");
  const line = page.locator(".cart-line");
  await expect(line).toHaveCount(1);
  await expect.poll(async () => amount(await line.locator(".cart-line-price").textContent())).toBe(price);
  await page.reload();
  await expect(line).toHaveCount(1);
  await line.getByRole("button", { name: /^زوّد كمية/ }).click();
  await expect.poll(async () => amount(await line.locator(".cart-line-price").textContent())).toBeGreaterThan(price);
  await line.getByRole("button", { name: /^احذف/ }).click();
  await expect(page.getByRole("heading", { name: "السلّة فاضية" })).toBeVisible();
});

test("D: confirming on WhatsApp records the full request without claiming an order", async ({ page, context, employee }, info) => {
  const name = `عميل وهمي ${info.project.name}`;
  await page.goto(product);
  const price = await shownPrice(page);
  await addToCart(page);
  await page.goto("/cart");
  await page.getByLabel("الاسم", { exact: true }).fill(name);
  await page.getByLabel("رقم الموبايل").fill("01000000001");
  const confirm = page.getByRole("link", { name: /أكد على واتساب/ });
  await expect(confirm).toBeVisible();
  const text = decodeURIComponent((await confirm.getAttribute("href"))!.split("?text=")[1]);
  expect(text).toContain("كروت شخصية");
  expect(text).toContain(name);
  expect(text).toContain(String(price));

  const opened = context.waitForEvent("page");
  await confirm.click();
  await (await opened).close();
  await expect.poll(async () => (await adminData(employee)).whatsappLeads
    .filter((lead: { customerName?: string }) => lead.customerName === name).length).toBe(1);
  const lead = (await adminData(employee)).whatsappLeads.find((item: { customerName?: string }) => item.customerName === name);
  expect(lead).toMatchObject({ customerPhone: "01000000001", origin: "cart", status: "new", shownPrice: String(price) });
  expect(lead.productName).toContain("كروت شخصية");
  expect(Date.parse(lead.createdAt)).toBeGreaterThan(Date.now() - 120_000);

  // Opening WhatsApp is not an order: the cart stays and nothing says so.
  await expect(page.locator(".cart-line")).toHaveCount(1);
  await expect(page.getByText(/تم تأكيد (الطلب|طلبك)/)).toHaveCount(0);

  const admin = await employee.newPage();
  await admin.goto("/admin");
  await openSection(admin, "leads");
  await admin.getByLabel("بحث في طلبات واتساب").fill(name);
  await expect(admin.getByLabel("طلبات واتساب", { exact: true }).locator("tbody tr")).toHaveCount(1);
  await admin.close();
});

test("E: the owner edits a product; unsaved work is protected and drafts stay private", async ({ page, employee }) => {
  const admin = await employee.newPage();
  await admin.goto("/admin");
  await openSection(admin, "products");
  const row = admin.locator('tr[data-product-id="business-cards"]').first();
  await row.getByRole("button", { name: /^إجراءات/ }).click();
  await admin.getByRole("menuitem", { name: "تعديل كامل" }).click();
  const brief = admin.locator("textarea[name=description]");
  const before = await brief.inputValue();
  await brief.fill("وصف تجريبي من الاختبار");

  // Leaving asks first, and refusing keeps the text.
  admin.once("dialog", (dialog) => void dialog.dismiss());
  await openSection(admin, "papers");
  await expect(brief).toHaveValue("وصف تجريبي من الاختبار");

  // The session ends: the dashboard closes, the edit survives a new login.
  await admin.route("**/api/v1/auth", (route) => route.request().method() === "GET"
    ? route.fulfill({ status: 401, json: { error: "test" } }) : route.fallback());
  await admin.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(admin.getByText(/جلسة الدخول انتهت/)).toBeVisible();
  await expect(brief).toBeHidden();
  await admin.unroute("**/api/v1/auth");
  await admin.getByRole("button", { name: "إعادة التحقق من الدخول" }).click();
  await expect(brief).toHaveValue("وصف تجريبي من الاختبار");

  await admin.locator('[data-action="save"]').click();
  await expect(admin.getByText(/^اتحفظ «/)).toBeVisible();
  const saved = (await adminData(employee)).config.products.find((item: { id: string }) => item.id === "business-cards");
  expect(saved.description).toBe("وصف تجريبي من الاختبار");
  await page.goto(product);
  await expect(page.locator("body")).toContainText("وصف تجريبي من الاختبار");

  // Put it back.
  const data = await adminData(employee);
  const restored = await employee.request.patch("/api/v1/admin", {
    headers: { Origin: "http://127.0.0.1:3100" },
    data: { section: "products", item: { ...saved, description: before }, version: data.version },
  });
  expect(restored.status()).toBe(200);
  await admin.close();
});

test("F: a price changed in the dashboard changes everywhere, saved carts included", async ({ page, employee }) => {
  await page.goto(product);
  const old = await shownPrice(page);
  await addToCart(page);
  const data = await adminData(employee);
  const original = data.config.products.find((item: { id: string }) => item.id === "business-cards");
  const patch = async (item: object) => {
    const { version } = await adminData(employee);
    const reply = await employee.request.patch("/api/v1/admin", {
      headers: { Origin: "http://127.0.0.1:3100" }, data: { section: "products", item, version },
    });
    expect(reply.status(), await reply.text()).toBe(200);
  };
  await patch({
    ...original,
    combinationPrices: original.combinationPrices.map((entry: { price: string }) => ({ ...entry, price: String(Number(entry.price) + 37) })),
  });
  try {
    await page.goto(product);
    await expect.poll(async () => amount(await panelPrice(page).textContent())).toBe(old + 37);
    await page.goto("/products?q=" + encodeURIComponent("كروت شخصية"));
    await expect(page.locator("main article, main li").filter({ has: page.locator(`a[href="${product}"]`) }).first())
      .toContainText(String(old + 37));
    await page.goto("/cart");
    await expect.poll(async () => amount(await page.locator(".cart-line-price").textContent())).toBe(old + 37);
    expect(decodeURIComponent((await page.getByRole("link", { name: /أكد على واتساب/ }).getAttribute("href"))!))
      .toContain(String(old + 37));
  } finally {
    await patch(original);
  }
});

test("G: the dashboard API is closed to visitors and to other sites", async ({ page, employee, request }) => {
  await page.goto("/");
  const origin = { Origin: "http://127.0.0.1:3100" };
  for (const path of ["", "/excel", "/backup", "/files/00000000-0000-4000-8000-000000000000"])
    expect((await request.get(`/api/v1/admin${path}`)).status(), path).toBe(401);
  for (const [method, path] of [
    ["PATCH", ""], ["POST", ""], ["POST", "/excel"], ["POST", "/master-data"], ["POST", "/media?scope=catalog"],
    ["PATCH", "/orders"], ["PATCH", "/quotations"], ["PATCH", "/whatsapp-leads"], ["POST", "/staff"], ["PATCH", "/staff"],
    ["PATCH", "/staff/password"], ["PATCH", "/jobs"], ["PATCH", "/home"], ["POST", "/home"], ["POST", "/simulate"],
  ]) {
    const status = (await request.fetch(`/api/v1/admin${path}`, { method, headers: origin, data: {} })).status();
    expect([401, 405], `${method} ${path} → ${status}`).toContain(status);
  }
  const { version } = await adminData(employee);
  const foreign = await employee.request.patch("/api/v1/admin", {
    headers: { Origin: "https://attacker.example.test" }, data: { section: "papers", value: [], version },
  });
  expect(foreign.status()).toBe(403);
  // Costs never reach the public catalogue.
  const catalog = await (await request.get("/api/v1/catalog")).text();
  for (const secret of ["markupPct", "clickCost", "pricePerUnit", "sessionHash"]) expect(catalog).not.toContain(secret);
});

test("H: main pages fit every width with one title each", async ({ page }, info) => {
  test.setTimeout(150_000);
  const widths = info.project.name === "mobile" ? [360, 390] : [768, 1024, 1440, 1920];
  for (const path of ["/", "/products", product, "/cart", "/quote", "/track", "/contact", "/policies", "/en"]) {
    await page.goto(path);
    await expect(page.locator("h1"), path).toHaveCount(1);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(extra, `${path} at ${width}`).toBeLessThanOrEqual(0);
    }
  }
});
