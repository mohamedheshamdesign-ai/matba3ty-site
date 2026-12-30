import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import type { Page } from "@playwright/test";
import type { ShopConfig } from "../../src/lib/schema";
import { demoConfig } from "../../src/lib/seed";
import { test, expect } from "./staff-fixture";
import { answer, openSection, rowAction } from "./helpers";

type Product = ShopConfig["products"][number];
const saved = async (page: Page, path: string, action: () => Promise<void>) => {
  const reply = page.waitForResponse((r) => r.url().endsWith(`/api/v1/${path}`) && r.request().method() === "PATCH");
  await action();
  const response = await reply;
  expect(response.status(), await response.text()).toBe(200);
};

test('product edits stay locked if a recovery refresh is superseded and its replacement fails', async ({page}) => {
  let writes = 0;
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const snapshot = {
    person: {id: randomUUID(), name: 'Fictional catalog editor', role: 'sales', permissions: ['catalog'], active: true},
    authScope: '',
    permissions: ['catalog'], demo: true, version: 'fixture', config: demoConfig,
    orders: [], quotations: [], featured: [],
  };
  snapshot.authScope = createHash('sha256').update(JSON.stringify([snapshot.person.id, snapshot.person.role, snapshot.person.permissions, snapshot.person.active])).digest('hex');
  await page.route('**/api/v1/auth', route => route.fulfill({ json: {passwordChangeRequired:false, accountRecoveryRequired:false, scope:snapshot.authScope} }));
  let reads = 0;
  await page.route('**/api/v1/admin', async route => {
    if (route.request().method() === 'PATCH') {
      writes++;
      return route.abort('connectionreset');
    }
    const read = ++reads;
    if (read === 2) await held;
    if (read === 3) return route.fulfill({status: 503, json: {error: 'Refresh unavailable'}});
    return route.fulfill({json: snapshot});
  });
  await page.goto('/admin');
  await openSection(page, 'products');
  const work = page.locator('.pm-work');
  const retry = page.locator('.product-manager [role=alert] button');
  await rowAction(page, /^إجراءات/, 'نسخ كمسودة');
  await expect(retry).toBeVisible();
  await expect(work).toHaveJSProperty('disabled', true);
  const started = page.waitForRequest('**/api/v1/admin');
  await retry.click();
  await started;
  await page.locator('.refresh-data').click();
  await expect(page.locator('.admin-main > [role=alert]')).toHaveText('Refresh unavailable');
  release();
  await expect(page.locator('.pm-work')).toHaveAttribute('aria-busy', 'false');
  await expect(work).toHaveJSProperty('disabled', true);
  await expect(retry).toBeEnabled();
  await retry.click();
  await expect(work).toHaveJSProperty('disabled', false);
  expect(writes).toBe(1);
  expect(reads).toBe(4);
});

test("a new product stays private as a draft, sells when published and disappears when archived", async ({ employee, page: buyer }, info) => {
  test.setTimeout(90_000);
  const id = `sample-${randomUUID().slice(0, 8)}`;
  const name = `بطاقات تجريبية ${id}`;
  const page = await employee.newPage();
  const state = async () => (await employee.request.get("/api/v1/admin")).json();
  const catalog = async () => JSON.stringify(await (await buyer.request.get("/api/v1/catalog")).json());
  // Saving stays on the product; the list is one press away.
  const save = async () => {
    await saved(page, "admin", () => page.locator('[data-action="save"]').click());
    await expect(page.locator(".pe-title small")).toHaveText("كل حاجة محفوظة");
    await page.getByRole("button", { name: "رجوع لجدول المنتجات" }).click();
  };
  // Everything rarely needed sits folded at the end of the edit page.
  const more = async (part: string) => {
    await page.locator("#pe-more > summary").click();
    await page.locator("#pe-more summary").filter({ hasText: part }).last().click();
  };

  await page.goto("/admin");
  await openSection(page, "products");
  await page.locator('[data-action="create"]').click();
  await page.locator('[name="name"]').fill(name);
  await page.locator('[name="categoryId"]').selectOption({ index: 1 });
  await more("النسخة الإنجليزية");
  await page.locator('[name="englishName"]').fill(`Press sample ${id}`);
  await page.locator("details[data-section=identifiers] summary").click();
  await page.locator('[name="id"]').fill(id);
  await page.locator('[name="slug"]').fill(id);
  const uploading = page.waitForResponse((r) => r.url().includes("/admin/media?"));
  const sample = await sharp({ create: { width: 240, height: 144, channels: 3, background: `#${id.slice(7, 13)}` } }).png().toBuffer();
  await page.locator('input[type=file][accept*="image"]').first().setInputFiles({ name: "sample.png", mimeType: "image/png", buffer: sample });
  const upload = await uploading;
  expect(upload.ok()).toBe(true);
  const uploaded = String((await upload.json()).id);
  // The cover is wider than the shop's 4:3, so the page says what is cut and
  // keeps the part that was pressed.
  await expect(page.locator(".cover-focus")).toContainText("20٪");
  await page.locator(".cover-focus-pick").click({ position: { x: 5, y: 20 } });
  // The preview of the shop card beside it shows the same part.
  await expect(page.locator(".pm-large img")).toHaveCSS("object-position", /^[0-9.]% /);
  await save();
  // The new product may sit past the first page of the table.
  await page.getByLabel("بحث في المنتجات").fill(id);
  await expect(page.locator("tr[data-product-id]").filter({ hasText: id })).toContainText("مسودة");
  const draft: Product = (await state()).config.products.find((item: Product) => item.id === id);
  expect(draft).toMatchObject({ name, active: false });
  expect(draft.imageFocus!.x).toBeLessThan(10);

  // Neither the page, the catalogue nor the photo is public yet.
  expect(await catalog()).not.toContain(id);
  // The status is 404 in a production build; the dev server streams the same
  // "not found" page with 200, so the content is checked here.
  const hidden = async () => {
    const page = await (await buyer.request.get(`/products/${id}`)).text();
    expect(page).toContain("noindex");
    expect(page).not.toContain(name);
  };
  await hidden();
  expect([draft.image, ...(draft.gallery ?? [])].join(" ")).toContain(uploaded);
  expect((await buyer.request.get(`/api/v1/media/${uploaded}`)).status()).toBe(404);

  await rowAction(page, `إجراءات ${name}`, "تعديل كامل");
  await page.locator('[name="mode"]').selectOption("inquiry");
  // The English page appears once the product has an English name and text.
  await more("النسخة الإنجليزية");
  await page.locator('[name="englishDescription"]').fill("Fictional cards for a test.");
  await save();
  expect(await catalog()).toContain(id);
  expect((await buyer.request.get(`/api/v1/media/${uploaded}`)).status()).toBe(200);
  await buyer.goto(`/products/${id}`);
  await expect(buyer.getByRole("heading", { level: 1 })).toHaveText(name);
  await expect(buyer.locator(".gallery-main img")).toHaveCSS("object-position", `${draft.imageFocus!.x}% ${draft.imageFocus!.y}%`);
  await expect(buyer.locator("main")).toContainText("واتساب");
  await buyer.screenshot({ path: info.outputPath("published.png") });
  await buyer.goto(`/en/products/${id}`);
  await expect(buyer.getByRole("heading", { level: 1 })).toHaveText(`Press sample ${id}`);

  // Hiding asks nothing, because one press brings it back exactly as it was.
  await saved(page, "admin", () => rowAction(page, `إجراءات ${name}`, "إيقاف (أرشفة)"));
  expect(await catalog()).not.toContain(id);
  await saved(page, "admin", () => page.getByRole("button", { name: "تراجع", exact: true }).click());
  expect(await catalog()).toContain(id);
  await saved(page, "admin", () => rowAction(page, `إجراءات ${name}`, "إيقاف (أرشفة)"));
  expect(await catalog()).not.toContain(id);
  await hidden();
  await page.close();
});

test("home content is previewed as a draft, published, then restored", async ({ employee, page: buyer }, info) => {
  test.setTimeout(75_000);
  const page = await employee.newPage();
  const mark = randomUUID().slice(0, 8);
  const headline = `مطبوعات تجريبية ${mark}`;
  await buyer.goto("/");
  const before = await buyer.locator("h1").innerText();
  await page.goto("/admin");
  await openSection(page, "storefront");
  await page.locator('[name="headline"]').fill(headline);
  await openSection(page, "orders");
  await answer(page, false);
  await expect(page.locator("[name=headline]")).toHaveValue(headline);
  await saved(page, "admin/home", () => page.locator('[data-action="draft"]').click());
  await buyer.reload();
  await expect(buyer.locator("h1")).toHaveText(before);
  await page.locator('[data-action="preview"]').click();
  await expect(page.frameLocator(".he-preview iframe").locator("h1")).toHaveText(headline);
  // The preview must be tall enough to judge the page, and fill its stage, in both modes.
  for (const mode of ["الهاتف", "شاشة واسعة"]) {
    await page.locator(".he-preview").getByRole("button", { name: mode }).click();
    await expect.poll(async () => {
      const stage = await page.locator(".he-stage").boundingBox();
      const frame = await page.locator(".he-stage iframe").boundingBox();
      if (!stage || !frame) return "no preview";
      if (stage.height < 400) return `stage is ${stage.height} px tall`;
      return Math.abs(stage.x - frame.x) < 2 && Math.abs(stage.width - frame.width) < 2 &&
        Math.abs(stage.height - frame.height) < 2 ? "fits" : JSON.stringify({ stage, frame });
    }).toBe("fits");
  }
  await page.screenshot({ path: info.outputPath("preview.png") });
  // Publishing first shows what visitors have now beside what they will get.
  await page.locator('[data-action="publish"]').click();
  const review = page.getByRole("region", { name: "اللي هيتغيّر للعميل" });
  await expect(review.locator("tbody tr").filter({ hasText: "العنوان الكبير" })).toContainText(headline);
  await expect(review.locator("tbody tr")).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("review.png") });
  await saved(page, "admin/home", () => page.locator('[data-action="confirm-publish"]').click());
  await buyer.reload();
  await expect(buyer.locator("h1")).toHaveText(headline);
  await page.reload();
  await openSection(page, "storefront");
  // One press puts back what visitors saw before.
  await saved(page, "admin/home", () => page.locator('[data-action="undo"]').click());
  await buyer.reload();
  await expect(buyer.locator("h1")).toHaveText(before);
  await page.close();
});
