import sharp from "sharp";
import type { Page } from "@playwright/test";
import { test, expect } from "./staff-fixture";

const ID = "printing-flex";
const save = async (page: Page) => {
  const reply = page.waitForResponse((r) => r.url().endsWith("/api/v1/admin") && r.request().method() === "PATCH");
  await page.locator(".admin-main").getByRole("button", { name: /^(حفظ|احفظ)/ }).first().click();
  const response = await reply;
  expect(response.status(), await response.text()).toBe(200);
};

test("a product's own choice picture and size comparison reach its page, and only its page", async ({ employee, page: buyer, baseURL }) => {
  const find = async (id: string) => {
    const catalog = await (await buyer.request.get("/api/v1/catalog")).json();
    return [...catalog.products, ...catalog.inquiries].find((item: { id: string }) => item.id === id);
  };
  const before = await (await employee.request.get("/api/v1/admin")).json();
  const page = await employee.newPage();
  try {
    await page.goto(`/admin/products/${ID}`);
    const sizes = page.locator(".pc-group").filter({ has: page.locator(".size-beside") });
    await sizes.locator("summary").click();

    // A moving picture on the first size.
    const frames = await Promise.all([20, 120, 220].map((r) => sharp({ create: { width: 240, height: 160, channels: 3, background: { r, g: 40, b: 120 } } }).png().toBuffer()));
    const gif = await sharp(frames, { join: { animated: true } }).gif().toBuffer();
    const upload = page.waitForResponse((r) => r.url().includes("/admin/media?"));
    await sizes.locator(".pc-picture input[type=file]").first().setInputFiles({ name: "move.gif", mimeType: "image/gif", buffer: gif });
    const { id } = await (await upload).json();
    expect(id).toContain("-moving-");
    await expect(sizes.locator(".pc-picture img").first()).toHaveAttribute("src", new RegExp(id));

    // A size written in a hurry is still drawn, beside the owner's own thing.
    await sizes.locator(".cell-text").first().fill("3*2 م");
    await sizes.locator('[name="sizeBeside"]').selectOption("custom");
    await expect(sizes.getByText("اكتب الاسم والمقاس عشان تظهر")).toBeVisible();
    await sizes.locator('[name="besideName"]').fill("كنبة");
    await sizes.locator('[name="besideSize"]').fill("200*90");
    await expect(sizes.locator(".size-guide").getByRole("img")).toHaveAccessibleName(/جنب كنبة/);
    await save(page);

    const product = await find(ID);
    await buyer.goto(`/products/${product.slug}`);
    const option = buyer.locator(".choice-option").filter({ hasText: "3*2 م" });
    await option.click();
    await expect(option.locator("img")).toHaveAttribute("src", new RegExp(id));
    await expect.poll(() => option.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(240);
    await expect(buyer.locator(".size-guide").getByRole("img")).toHaveAccessibleName("مقاس 3 × 2 متر جنب كنبة");
    await expect(buyer.locator(".size-guide")).toContainText("200 × 90");
    expect(await buyer.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(JSON.stringify(await find("printing-banners"))).not.toContain(id);

    // Back to the shared picture.
    await page.goto(`/admin/products/${ID}`);
    await sizes.locator("summary").click();
    await sizes.getByRole("button", { name: /^رجّع الصورة الأصلية/ }).click();
    await save(page);
    expect(JSON.stringify(await find(ID))).not.toContain(id);
  } finally {
    await page.close();
    const { version } = await (await employee.request.get("/api/v1/admin")).json();
    const item = before.config.products.find((entry: { id: string }) => entry.id === ID);
    expect((await employee.request.patch("/api/v1/admin", { headers: { Origin: new URL(baseURL!).origin }, data: { section: "products", item, version } })).status()).toBe(200);
  }
});
