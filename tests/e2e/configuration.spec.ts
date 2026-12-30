import type { Page } from "@playwright/test";
import { expect, test } from "./staff-fixture";
import { awake } from "./helpers";
import axe from "axe-core";

declare global {
  interface Window {
    axe: typeof axe;
  }
}

async function inspect(page: Page, state: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: test.info().outputPath(`${state}.png`),
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  if (!(await page.evaluate(() => !!window.axe)))
    await page.addScriptTag({ content: axe.source });
  const issues = await page.evaluate(async () =>
    (
      await window.axe.run({
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        },
      })
    ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  );
  expect(issues).toEqual([]);
}

test("English page leads to Arabic products, then a quote request is reviewed and sent", async ({
  page,
}) => {
  await page.goto("/en");
  await expect(page.locator("article[lang=en]")).toHaveCSS("direction", "ltr");
  await inspect(page, "english");
  await page.getByRole("link", { name: /^Find flyers/ }).click();
  await page.locator('main a[href^="/products/flyers"]').first().click();
  await expect(page.locator("#main")).toHaveCSS("direction", "rtl");
  await inspect(page, "product");
  await page.goto("/quote?product=flyers");
  await expect(page.locator("main").first()).toHaveCSS("direction", "rtl");
  await page.locator("[name=quantity]").fill("321");
  await page.getByText("مقاس خاص بالسنتيمتر").click();
  await page.locator("[name=width]").fill("14.8");
  await page.locator("[name=height]").fill("21");
  const notes = page.locator("[name=notes]");
  // A text longer than the manual limit is refused with a reason.
  await notes.evaluate((field) => field.removeAttribute("maxlength"));
  await notes.fill("x".repeat(1001));
  await expect(page.locator("main button[type=submit]")).toBeDisabled();
  await expect(page.locator("main label [role=alert]")).toBeVisible();
  const atLimit = "عينة تجريبية ".padEnd(999, "·") + "١";
  await notes.fill(atLimit);
  await expect(page.locator("main button[type=submit]")).toBeEnabled();
  await page.locator("[name=name]").fill("Fictional quote visitor");
  await page.locator("[name=phone]").fill("01000000000");
  await page.locator("[name=destination]").selectOption("القاهرة");
  await page.getByRole("button", { name: "راجع طلبك" }).click();
  for (const text of ["فلايرات", "321", "14.8 × 21", atLimit])
    await expect(page.locator(".brief-line")).toContainText(text);
  expect(page.url()).not.toMatch(/uploadId|price|artworkNote/);
  await inspect(page, "quote-review");
  await page.getByRole("button", { name: "تعديل المواصفات" }).click();
  await expect(notes).toHaveValue(atLimit);
  await page.locator("main button[type=submit]").click();
  await page.locator("main button[type=submit]").click();
  await expect(page.getByRole("button", { name: "نسخ رابط العرض" })).toBeVisible();
});

test('the buyer sees that one proof covers both items before approval', async ({ page }) => {
  const number = 'MT-FAKEA';
  const line = { productName: 'Fictional flyer', options: 'A5', quantity: 100, price: '10' };
  await page.route('**/api/v1/history', route => route.fulfill({ json: { orders: [{number, status: 'design_review'}], quotes: [] } }));
  await page.route('**/api/v1/tracking', route => route.fulfill({ json: {
    number, status: 'design_review', payment: 'cod', total: '20', history: [],
    lines: [line, {...line, productName: 'Fictional card'}], proof: {id: crypto.randomUUID()},
  } }));
  await page.goto('/track');
  await expect(page.locator('.tracking-wrap > form input').first()).toHaveValue(number);
  await page.getByRole("button", { name: "تتبّع الطلب", exact: true }).click();
  await expect(page.getByText(/الموافقة بتشمل كل بنود الطلب \(2\)/)).toBeVisible();
  await expect(page.getByRole('button', {name:/راجعت كل البنود/})).toBeDisabled();
  await inspect(page, 'shared-proof');
});

test('first file-free request survives a lost response without a second quotation',async({page,baseURL})=>{
  await page.goto('/quote');
  await awake(page.locator('[name=quantity]'));
  await page.fill('[name=quantity]','250');
  await page.fill('[name=notes]','Fictional brief without artwork');
  await page.fill('[name=name]','Fictional customer');
  await page.fill('[name=phone]','01000000000');
  await page.locator('[name=destination]').selectOption('القاهرة');
  const submit=page.locator('main button[type=submit]');
  await submit.click();
  // The review replaces the form; pressing before it is there sends nothing.
  await expect(page.locator('.brief-line')).toContainText('250');
  let committed='';
  let prepared=false;
  await page.route('**/api/v1/quotations',async route=>{
    if(route.request().postDataJSON().action==='prepare'){
      prepared=true;
      return route.continue();
    }
    expect(prepared).toBe(true);
    if(committed)return route.continue();
    const response=await route.fetch();
    expect(response.status()).toBe(201);
    committed=(await response.json()).number;
    await route.abort();
  });
  await submit.click();
  await expect(page.locator('main [role=alert]')).toBeVisible();
  await submit.click();
  await expect(page.locator('main')).toContainText('نفس المتصفح');
  await expect(page.locator('main')).toContainText(committed);
  const history=await page.request.post('/api/v1/history',{headers:{Origin:new URL(baseURL!).origin}});
  expect((await history.json()).quotes).toMatchObject([{number:committed}]);
});

test("slow tracking keeps one reference and a full cart prevents reorder requests", async ({
  page,
}) => {
  const number = "MT-FAKEA";
  await page.route("**/api/v1/history", (r) =>
    r.fulfill({
      json: {
        orders: [
          { number, status: "new" },
          { number: "MT-FAKEB", status: "new" },
        ],
        quotes: [],
      },
    }),
  );
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  let mutations = 0;
  await page.route("**/api/v1/tracking", async (r) => {
    if (r.request().method() === "PATCH") mutations++;
    await delayed;
    const line = {
      productName: "Fictional flyers",
      quantity: 100,
      price: "10",
      options: "A5",
    };
    await r.fulfill({
      json: {
        number,
        status: "approved",
        payment: "cod",
        total: "20",
        history: [],
        lines: [line, line],
      },
    });
  });
  await page.goto("/track");
  const history = page.locator('.tracking-wrap section[aria-label="آخر طلباتك"] button');
  await history.first().click();
  const form = page.locator(".tracking-wrap > form");
  await expect(history.last()).toBeDisabled();
  await expect(form.locator("input").first()).toBeDisabled();
  await expect(form.locator("input").last()).toBeDisabled();
  release();
  await expect(history.first()).toContainText("التصميم معتمد");
  await page.evaluate(() =>
    localStorage.setItem(
      "mt_cart",
      JSON.stringify(
        Array.from({ length: 19 }, (_, i) => ({
          key: String(i), name:'Fictional', options:'A5', price:'10', fileName:'sample.pdf',
          sizeId:'a5',paperId:'coated-170',quantity:250,sides:1,
          productId: "flyers",
          finishingIds: [],
        })),
      ),
    ),
  );
  await page.locator("section[aria-live] button").last().click();
  await expect(form.locator("[role=alert]")).toBeVisible();
  expect(mutations).toBe(0);
  await history.last().click();
  await expect(page.locator(".timeline")).toHaveCount(0);
});

test("switching quote references hides the prior offer while loading", async ({
  page,
}) => {
  const quotes = ["QA", "QB"].map((number) => ({ number, status: "offered" }));
  await page.route("**/api/v1/history", (r) =>
    r.fulfill({ json: { orders: [], quotes } }),
  );
  let release!: () => void;
  const response = new Promise<void>((resolve) => {
    release = resolve;
  });
  const versions: unknown[] = [];
  await page.route("**/api/v1/quotations", async (r) => {
    const { number, version } = r.request().postDataJSON();
    versions.push(version);
    if (number === "QB") await response;
    await r.fulfill({
      json: {
        number,
        version: 1,
        status: "offered",
        items: [],
        offer: { total: "10", message: `Sample ${number}` },
      },
    });
  });
  await page.goto("/track");
  const rows = page.locator("#quotes .history-row");
  await rows.first().click();
  await expect(page.locator("#quotes .offer")).toContainText("Sample QA");
  await rows.last().click();
  await expect(page.locator("#quotes .offer")).toHaveCount(0);
  release();
  await expect(page.locator("#quotes .offer")).toContainText("Sample QB");
  expect(versions).toEqual([undefined, undefined]);
});
