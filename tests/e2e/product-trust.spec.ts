import type { ShopConfig } from "../../src/lib/schema";
import { openSection } from "./helpers";
import { expect, test } from "./staff-fixture";

// What lets a customer trust a page: a design that arrives with the order,
// plain answers about paying and delivery, and photos of real work.

const image = { name: "كارت النور.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64") };

test("a design uploaded on the product page reaches the staff with the order", async ({ page, context, employee, browser }) => {
  let message = "";
  await context.route(/wa\.me|whatsapp\.com/, (route) => {
    message = decodeURIComponent(route.request().url());
    return route.fulfill({ body: "chat" });
  });
  await page.goto("/products/flyers");
  const upload = page.locator(".design-upload");
  await upload.locator("input[type=file]").setInputFiles(image);
  await expect(upload.getByRole("listitem")).toContainText(image.name);
  await page.getByRole("button", { name: "أضف إلى السلة" }).click();
  await expect(page.locator(".bag b")).toHaveText("1");
  await page.goto("/cart");
  await expect(page.locator(".cart-line .design-upload")).toContainText(image.name);
  const recorded = page.waitForResponse((answer) => answer.url().endsWith("/api/v1/whatsapp-leads") && answer.request().method() === "POST");
  await page.getByRole("link", { name: /أكد على واتساب/ }).click();
  expect((await recorded).status()).toBe(201);
  expect(message).toContain("ورفعته على الموقع");
  const code = message.match(/W-[2-9A-Z]{5}/)?.[0];
  expect(code).toBeTruthy();

  const staff = await employee.newPage();
  try {
    await staff.goto("/admin");
    await openSection(staff, "leads");
    const file = staff.locator(".design-file-links a").filter({ hasText: image.name }).first();
    const address = (await file.getAttribute("href"))!;
    const answer = await employee.request.get(address);
    expect(answer.status()).toBe(200);
    expect((await answer.body()).equals(image.buffer)).toBe(true);
    // Nobody else opens it, the customer's own browser included.
    const stranger = await browser.newContext({ baseURL: new URL(staff.url()).origin });
    expect((await stranger.request.get(address)).status()).toBe(401);
    expect((await page.request.get(address)).status()).toBe(401);
    await stranger.close();
  } finally { await staff.close(); }
});

test("without a file the order still opens, and says where the design is coming", async ({ page, context }) => {
  let message = "";
  await context.route(/wa\.me|whatsapp\.com/, (route) => {
    message = decodeURIComponent(route.request().url());
    return route.fulfill({ body: "chat" });
  });
  await page.goto("/products/flyers");
  const panel = page.getByLabel("ملخص السعر والطلب");
  await expect(panel.locator(".price")).toContainText(/\d/);
  await panel.getByRole("link", { name: "أكد على واتساب" }).click();
  await expect.poll(() => message).toContain("وهبعت التصميم هنا");
  // Paying and delivery are answered on the page, with nothing promised.
  await expect(page.locator(".pay-deliver")).toContainText("الدفع");
  await expect(page.locator(".pay-deliver")).toContainText("الاستلام");
});

test("a design uploaded after the order button still reaches that order", async ({ page, context }) => {
  const sent: { code: string; files?: { id: string }[]; notes: string; tracking?: unknown }[] = [];
  await context.route(/wa\.me|whatsapp\.com/, (route) => route.fulfill({ body: "chat" }));
  page.on("request", (request) => { if (request.url().endsWith("/api/v1/whatsapp-leads")) sent.push(request.postDataJSON()); });
  await page.goto("/products/flyers");
  const panel = page.getByLabel("ملخص السعر والطلب");
  await expect(panel.locator(".price")).toContainText(/\d/);
  await panel.getByRole("link", { name: "أكد على واتساب" }).click();
  const next = page.locator(".what-next");
  await expect(next).toContainText("ابعت ملف التصميم");
  const upload = page.locator(".design-upload");
  await upload.locator("input[type=file]").setInputFiles(image);
  await expect(upload.getByRole("listitem")).toContainText(image.name);
  await expect(next).not.toContainText("ابعت ملف التصميم");
  expect(sent).toHaveLength(2);
  expect(sent[1].code).toBe(sent[0].code);
  expect(sent[0].files).toBeUndefined();
  expect(sent[1].files).toHaveLength(1);
  // The same order is not a second lead for the ad platforms.
  expect(sent[1].tracking).toBeUndefined();
  // Taking it out tells the order too, and the keyboard stays in place.
  await upload.getByRole("button", { name: `شيل ${image.name}` }).click();
  await expect(next).toContainText("ابعت ملف التصميم");
  expect(sent[2].files).toBeUndefined();
  await expect(upload.locator("input[type=file]")).toBeFocused();
  // A record that cannot be reached is said, never hidden.
  await page.route("**/api/v1/whatsapp-leads", (route) => route.abort());
  await upload.locator("input[type=file]").setInputFiles(image);
  await expect(page.getByText("ما اتسجّلش مع الطلب اللي بعته")).toBeVisible();
  await expect(next).toHaveCount(0);
});

test("the cart asks about the design of a line that never said", async ({ page, context }) => {
  let message = "";
  await context.route(/wa\.me|whatsapp\.com/, (route) => {
    message = decodeURIComponent(route.request().url());
    return route.fulfill({ body: "chat" });
  });
  await page.goto("/products/flyers");
  await page.getByRole("button", { name: "أضف إلى السلة" }).click();
  await expect(page.locator(".bag b")).toHaveText("1");
  // A ready set adds its lines without an answer.
  await page.evaluate(() => {
    for (const [key, value] of Object.entries(localStorage)) {
      if (!value.includes('"design":')) continue;
      localStorage.setItem(key, value.replace(/"design":"[^"]*",?/g, ""));
    }
  });
  await page.goto("/cart");
  const line = page.locator(".cart-line");
  await expect(line.getByRole("group", { name: "التصميم جاهز؟" })).toBeVisible();
  await expect(line.getByRole("radio", { checked: true })).toHaveCount(0);
  await line.getByText("عندي تصميم جاهز").click();
  await expect(line.locator(".design-upload")).toBeVisible();
  await page.getByRole("link", { name: /أكد على واتساب/ }).click();
  await expect.poll(() => message).toContain("عندي تصميم جاهز، وهبعت التصميم هنا");
});

test("on a phone the clip comes after the choices, in the page as on the screen", async ({ page }) => {
  await page.goto("/products/business-cards");
  const clip = page.locator(".product-motion");
  await expect(clip).toBeVisible();
  expect(await clip.evaluate((element) => !!(document.querySelector(".config")!.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  const [gallery, box] = [await page.locator(".gallery-disclosure").boundingBox(), await clip.boundingBox()];
  expect(box!.y).toBeGreaterThan(gallery!.y);
  if (page.viewportSize()!.width >= 900) expect(box!.y - gallery!.y).toBeLessThan(120);
});

test("work photos show only with permission and only from three up", async ({ page, employee }) => {
  const origin = new URL((await employee.request.get("/api/v1/catalog")).url()).origin;
  const state = async () => (await employee.request.get("/api/v1/admin")).json() as Promise<{ config: ShopConfig; version: string }>;
  const save = async (work: ShopConfig["work"]) => {
    const { version } = await state();
    const saved = await employee.request.patch("/api/v1/admin", { headers: { Origin: origin }, data: { section: "work", value: work, version } });
    expect(saved.status(), await saved.text()).toBe(200);
  };
  const before = (await state()).config.work;
  const photo = (await state()).config.products.find((item) => item.id === "flyers")!.image || "flyers-printing-egypt-main";
  const job = (id: string, permission: boolean) => ({ id, photo, name: `شغل وهمي ${id}`, note: "", productId: "", permission, visible: true });
  try {
    await save([job("a", true), job("b", true), job("c", false)]);
    // What was saved is what the next read returns.
    expect((await state()).config.work).toHaveLength(3);
    await page.goto("/products/flyers");
    await expect(page.locator(".our-work")).toHaveCount(0);
    expect(await (await page.request.get("/api/v1/catalog")).text()).not.toContain("شغل وهمي");

    const staff = await employee.newPage();
    await staff.goto("/admin");
    await openSection(staff, "work");
    await staff.getByRole("button", { name: "شغل وهمي c", exact: true }).click();
    await staff.getByLabel(/العميل وافق/).check();
    await staff.locator('[data-action="save"]').click();
    await expect(staff.getByText("اتحفظ.", { exact: true })).toBeVisible();
    await staff.close();

    await expect(async () => {
      await page.goto("/products/flyers");
      await expect(page.locator(".our-work-photos li")).toHaveCount(3, { timeout: 2000 });
    }).toPass();
  } finally { await save(before); }
});
