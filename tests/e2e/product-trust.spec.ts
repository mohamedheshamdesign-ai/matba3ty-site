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
  expect(message).toContain("مرفوع");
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
