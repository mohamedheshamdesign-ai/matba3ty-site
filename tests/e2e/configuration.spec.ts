import { expect, test, type Page } from "@playwright/test";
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

test("English discovery reaches an editable RTL quote with only public selections", async ({
  page,
}) => {
  await page.goto("/en");
  await expect(page.locator("article[lang=en]")).toHaveCSS("direction", "ltr");
  await page.getByRole("link", { name: "Find flyers" }).click();
  await page.locator('.product-card[href="/products/flyers"]').click();
  await expect(page.locator("main")).toHaveCSS("direction", "rtl");
  await expect(page.locator(".price")).toBeVisible();
  const controls = page.locator(".product-detail select");
  await controls.nth(2).selectOption("2");
  await controls.nth(3).selectOption("250");
  await page.locator(".finish-options input").first().check();
  await expect(page.locator(".price-row")).toContainText("250");
  await page.locator("main textarea").fill("Private fictional comment");
  const link = page.locator(".quote-help a");
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("[name=quantity]")).toHaveValue("250");
  expect(page.url()).not.toMatch(/Private|uploadId|price|artworkNote/);
  await expect(page.locator("[name=width]")).toHaveValue("148");
  await expect(page.locator("[name=height]")).toHaveValue("210");
  const notes = page.locator("[name=notes]");
  await expect(notes).toHaveValue(/170|١٧٠/);
  await expect(notes).toHaveValue(/وش وضهر/);
  await expect(notes).toHaveValue(/مط/);
  await expect(notes).not.toHaveValue(/Private/);
  // Simulate a catalog prefill longer than the manual input limit.
  const selections = await notes.inputValue();
  await notes.evaluate((field) => field.removeAttribute("maxlength"));
  await notes.fill(selections.padEnd(1001, "x"));
  await expect(page.locator("main button[type=submit]")).toBeDisabled();
  await expect(page.locator("main label [role=alert]")).toBeVisible();
  await inspect(page, "long-notes");
  const atLimit = selections.padEnd(999, " · عينة تجريبية ") + "١";
  await notes.fill(atLimit);
  await expect(page.locator("main button[type=submit]")).toBeEnabled();
  await expect(notes).toHaveAttribute("maxlength", "1000");
  await page.fill("[name=quantity]", "321");
  await page.fill("[name=name]", "Fictional customer");
  await page.fill("[name=phone]", "01000000000");
  await page.click("main button[type=submit]");
  await expect(page.locator(".brief-line")).toContainText(atLimit);
  await page.locator("main form .text-link").click();
  await expect(notes).toHaveValue(atLimit);
  await page.click("main button[type=submit]");
  await expect(page.locator(".brief-line")).toContainText("321");
  await inspect(page, "quote-review");
  await page.click("main button[type=submit]");
  await expect(page.locator("main code")).toBeVisible();
  await expect(page.locator("main")).toContainText(atLimit);
});

test("inspect the reverse and recover a failed replacement before repricing the cart", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.setContent(
    '<style>@page{size:148mm 210mm;margin:0} @page back{size:90mm 50mm;margin:0}section{page:back;break-before:page}body{margin:0;font:36px sans-serif}</style><div style="background:#ffcd38;height:190mm">Fictional front</div><section style="background:#00b6d6;height:45mm">Fictional back</section>',
  );
  const buffer = await page.pdf({
    preferCSSPageSize: true,
    printBackground: true,
  });
  await page.goto("/products/flyers");
  const price = page.locator(".price");
  await expect(price).toBeVisible();
  await page.route("**/api/v1/quote", (r) => r.abort(), { times: 1 });
  await page.locator(".product-detail select").nth(2).selectOption("2");
  await page.locator(".job-price button").click();
  await expect(price).toBeVisible();
  const picker = page.locator("main input[type=file]");
  await picker.setInputFiles({
    name: "original.pdf",
    mimeType: "application/pdf",
    buffer,
  });
  const dimensions = page.locator(".file-check bdi");
  await expect(dimensions).toHaveText(/14[89] × 21[01]/, { timeout: 30000 });
  const nav = page.locator(".page-controls button");
  await expect(nav.first()).toBeDisabled();
  await nav.last().focus();
  await page.keyboard.press("Enter");
  await expect(dimensions).toHaveText(/9[01] × 5[01]/);
  await expect(nav.last()).toBeDisabled();
  await expect(page.locator(".file-check .notice")).toHaveCount(1);
  await inspect(page, "reverse");
  await nav.first().click();
  await expect(dimensions).toHaveText(/14[89] × 21[01]/);
  await expect(page.locator(".file-check .notice")).toHaveCount(0);
  await page.route("**/api/v1/uploads", (r) => r.abort(), { times: 1 });
  await picker.setInputFiles({
    name: "revision.pdf",
    mimeType: "application/pdf",
    buffer,
  });
  const keep = page
    .locator(".notice button")
    .filter({ hasText: "original.pdf" });
  await expect(keep).toBeVisible();
  const add = page.locator(".product-detail .stack > button.button").last();
  await expect(add).toBeDisabled();
  await keep.click();
  await page.locator(".upload-box").evaluate((box) => {
    const transfer = new DataTransfer();
    for (const name of ["front.pdf", "back.pdf"])
      transfer.items.add(new File(["fake"], name));
    box.dispatchEvent(
      new DragEvent("drop", {
        dataTransfer: transfer,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect(add).toBeDisabled();
  await keep.click();
  await page.evaluate(()=>{
    const write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key==='mt_cart'){
        Storage.prototype.setItem=write;
        throw new DOMException('Fictional storage limit','QuotaExceededError');
      }
      write.call(this,key,value);
    };
  });
  await add.click();
  await expect(page.locator('main [role=alert]')).toContainText('حفظ السلة');
  await expect(add).toBeEnabled();
  await add.click();
  await page.locator('main a[href="/cart"]').click();
  await expect(page.locator(".cart-item")).toContainText("original.pdf");
  await page.fill("[name=name]", "Fictional customer");
  await page.fill("[name=phone]", "01000000000");
  await page.fill("[name=address]", "Fictional street 123");
  const submit = page.locator(".order-summary button[type=submit]");
  await submit.click();
  await expect(page.locator(".order-summary .total")).toBeVisible();
  const quantity = page.locator(".cart-quantity select");
  const cart = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("mt_cart")!)[0]);
  const original = await cart();
  await page.route("**/api/v1/quote", (r) => r.abort(), { times: 1 });
  await quantity.selectOption("250");
  await expect(page.locator(".cart-item [role=alert]")).toBeVisible();
  await expect(page.locator(".order-summary .total")).toHaveCount(0);
  expect(await cart()).toEqual(original);
  await quantity.selectOption("250");
  await expect(quantity).toHaveValue("250");
  await expect(page.locator(".order-summary .total")).toHaveCount(0);
  expect(await cart()).toMatchObject({
    quantity: 250,
    key: original.key,
    uploadId: original.uploadId,
  });
  await submit.click();
  await expect(page.locator(".order-summary .total")).toBeVisible();
  await inspect(page, "cart-review");
});

test('first file-free request survives a lost response without a second quotation',async({page,baseURL})=>{
  await page.goto('/quote');
  await page.fill('[name=quantity]','250');
  await page.fill('[name=notes]','Fictional brief without artwork');
  await page.fill('[name=name]','Fictional customer');
  await page.fill('[name=phone]','01000000000');
  const submit=page.locator('main button[type=submit]');
  await submit.click();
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
  await page.locator(".tracking-wrap details summary").click();
  const history = page.locator(".tracking-wrap details button");
  await history.first().click();
  const form = page.locator(".tracking-wrap > form");
  await form.locator("button").click();
  await expect(history.last()).toBeDisabled();
  await expect(form.locator("input").first()).toBeDisabled();
  await expect(form.locator("input").last()).toBeDisabled();
  release();
  await expect(history.first()).toContainText("تمت الموافقة");
  await page.evaluate(() =>
    localStorage.setItem(
      "mt_cart",
      JSON.stringify(
        Array.from({ length: 19 }, (_, i) => ({
          key: String(i),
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
