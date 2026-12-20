import type { Page } from "@playwright/test";
import { expect, test } from "./staff-fixture";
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

test("English discovery reaches a priced flyer, then Arabic RTL quote review", async ({
  page,
}) => {
  await page.goto("/en");
  await expect(page.locator("article[lang=en]")).toHaveCSS("direction", "ltr");
  await page.getByRole("link", { name: "Find flyers" }).click();
  await page.locator('a[href="/products/flyers"]').click();
  await expect(page.locator("main")).toHaveCSS("direction", "rtl");
  await expect(page.locator(".price")).toBeVisible();
  await page.getByRole("radio", { name: /وش واحد/ }).check();
  await page.getByRole("radio", { name: "200", exact: true }).check();
  await page.getByRole("radio", { name: /سيلوفان مطفي/ }).check();
  await expect(page.locator(".price-row")).toContainText("200");
  await page.locator("main textarea").fill("Private fictional comment");
  const whatsapp = page.locator('main a[href^="https://wa.me/"]').last();
  await expect(whatsapp).toBeVisible();
  const whatsappHref = await whatsapp.getAttribute("href");
  const whatsappMessage = decodeURIComponent(whatsappHref ?? "");
  expect(whatsappMessage).toContain("200");
  expect(whatsappMessage).toContain("وش واحد");
  expect(whatsappMessage).not.toContain("Private");
  await page.goto("/quote");
  await expect(page.locator("main").first()).toHaveCSS("direction", "rtl");
  await page.locator("[name=product]").selectOption("flyers");
  await page.locator("[name=quantity]").fill("200");
  await page.locator("main details summary").click();
  await page.locator("[name=width]").fill("148");
  await page.locator("[name=height]").fill("210");
  await page.locator("[name=notes]").fill("Fictional quote details, no private customer data");
  await page.locator("[name=name]").fill("Fictional quote visitor");
  await page.locator("[name=phone]").fill("01000000000");
  await page.locator("[name=destination]").fill("Fictional Cairo street 123");
  await page.getByRole("button", { name: "راجع المواصفات" }).click();
  await expect(page.locator(".brief-line")).toContainText("فلايرات وبروشور");
  await expect(page.locator(".brief-line")).toContainText("200");
  await expect(page.locator(".brief-line")).toContainText("148 × 210");
  await expect(page.locator("main")).toContainText("Fictional quote details");
  expect(page.url()).not.toMatch(/uploadId|price|artworkNote/);
  await page.getByRole("button", { name: "تعديل المواصفات" }).click();
  const notes = page.locator("[name=notes]");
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
  employee,
}) => {
  test.setTimeout(90000);
  await page.setContent(
    '<style>@page{size:148mm 210mm;margin:0} @page back{size:90mm 50mm;margin:0}section{page:back;break-before:page}body{margin:0;font:36px sans-serif}</style><div style="background:#ffcd38;height:190mm">Fictional front</div><section style="background:#00b6d6;height:45mm">Fictional back</section>',
  );
  const buffer = await page.pdf({
    preferCSSPageSize: true,
    printBackground: true,
  });
  await page.setContent(
    '<style>@page{size:148mm 210mm;margin:0}body{margin:0;font:28px sans-serif}section{break-before:page}</style><div style="background:#ffcd38;height:190mm">Fictional front</div><section style="background:#00b6d6;height:190mm">Corrected back</section>',
  );
  const replacementBuffer = await page.pdf({
    preferCSSPageSize: true,
    printBackground: true,
  });
  await page.goto("/products/flyers");
  const price = page.locator(".price");
  await expect(price).toBeVisible();
  await page.route("**/api/v1/quote", (r) => r.abort(), { times: 1 });
  await page.getByRole("radio", { name: /وش واحد/ }).check();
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
  await expect(dimensions.first()).toHaveText(/9[01] × 5[01]/);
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
  const otherTab = await page.context().newPage();
  await otherTab.goto("/cart");
  let finishAcceptedUpload!: () => void;
  let uploadAccepted!: () => void;
  const acceptedUpload = new Promise<void>(resolve => { uploadAccepted = resolve; });
  const finishUpload = new Promise<void>(resolve => { finishAcceptedUpload = resolve; });
  let attempts = 0;
  page.on("request", request => {
    if (request.url().includes("/api/v1/orders")) attempts++;
  });
  await page.route("**/api/v1/uploads", async route => {
    const response = await route.fetch();
    if (response.status() === 201) {
      uploadAccepted();
      await finishUpload;
    }
    await route.fulfill({ response });
  }, { times: 2 });
  await page.locator('.cart-file-change input').setInputFiles({
    name: "racing-replacement.pdf", mimeType: "application/pdf", buffer: replacementBuffer,
  });
  const inFlight = page.locator(".cart-replace button.button").click();
  await acceptedUpload;
  await expect(submit).toBeDisabled();
  await page.locator('.checkout-grid').evaluate(form => (form as HTMLFormElement).requestSubmit());
  await otherTab.evaluate(({ current, key }) => {
    const extra = { ...current, key, name: "Fictional second tab line" };
    localStorage.setItem("mt_cart", JSON.stringify([current, extra]));
  }, { current: original, key: "fixture-concurrent-line" });
  await expect(page.locator('.cart-item')).toHaveCount(2);
  finishAcceptedUpload();
  await inFlight;
  await expect(submit).toBeEnabled();
  expect(attempts).toBe(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("mt_cart")!))).toEqual([
    original,
    { ...original, key: "fixture-concurrent-line", name: "Fictional second tab line" },
  ]);
  await otherTab.reload();
  await otherTab.locator(".cart-item").nth(1).locator('.icon-button').click();
  await expect(page.locator(".cart-item")).toHaveCount(1);
  await otherTab.close();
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
  const replace=page.locator('.cart-file-change input');
  const nextFile={name:'updated-two-sides.pdf',mimeType:'application/pdf',buffer:replacementBuffer};
  await replace.setInputFiles(nextFile);
  await expect(submit).toBeDisabled();
  await expect(page.locator('.order-summary .total')).toHaveCount(0);
  await expect(page.locator('.cart-replace canvas')).toBeVisible();
  await expect(page.locator('.cart-replace')).toBeFocused();
  await inspect(page,'cart-replace');
  await page.locator('.cart-replace .text-link').click();
  await expect(replace).toBeFocused();
  const before=await cart();
  expect(before.uploadId).toEqual(original.uploadId);
  await replace.setInputFiles(nextFile);
  await page.route('**/api/v1/uploads',route=>route.abort(),{times:1});
  await page.locator('.cart-replace button.button').click();
  await expect(page.locator('.cart-replace [role=alert]')).toContainText('إعادة محاولة الرفع');
  await expect(page.locator('.cart-replace canvas')).toBeVisible();
  await inspect(page,'cart-error');
  expect(await cart()).toEqual(before);
  await page.getByRole('button', { name: 'إعادة محاولة الرفع' }).click();
  await expect(page.locator('.cart-replace')).toHaveCount(0);
  const updated=await cart();
  expect(updated.uploadId).not.toEqual(original.uploadId);
  expect(updated).toEqual({...before,uploadId:updated.uploadId,fileName:nextFile.name});
  const path = `/api/v1/admin/files/${updated.uploadId}`;
  expect((await employee.request.get(path)).status()).toBe(404);
  await submit.click();
  await expect(page.locator('.review-spec')).toContainText(nextFile.name);
  await page.reload();
  await expect(page.locator('.cart-item')).toContainText(nextFile.name);
  await expect(quantity).toHaveValue('250');
  await page.fill('[name=name]', 'Fictional customer');
  await page.fill('[name=phone]', '01000000000');
  await page.fill('[name=address]', 'Fictional street 123');
  await submit.click();
  await expect(page.locator('.review-spec')).toContainText(nextFile.name);
  await submit.click();
  await expect(page.locator('.confirmation h1')).toBeFocused();
  const download = await employee.request.get(path);
  expect(download.ok()).toBe(true);
  expect((await download.body()).equals(replacementBuffer)).toBe(true);
  expect((await employee.request.get(`/api/v1/admin/files/${original.uploadId}`)).status()).toBe(404);
  expect(await page.evaluate(() => localStorage.getItem("mt_cart"))).toBe("[]");
});

test('a failed artwork retry survives changes to another line only', async ({ page }) => {
  await page.goto('/cart');
  const catalog = await (await page.request.get('/api/v1/catalog')).json();
  const flyer = catalog.products.find((product: { id: string }) => product.id === "flyers");
  expect(flyer).toBeTruthy();
  const originalQuantity = flyer.quantities[0];
  const otherQuantity = flyer.quantities.find((quantity: number) => quantity !== originalQuantity);
  expect(otherQuantity).toBeTruthy();
  await page.evaluate(({ flyer, originalQuantity }) => {
    const line = {
      name: 'Fictional flyer', options: 'A5', price: '10', productId: flyer.id,
      sizeId: flyer.sizeIds[0], paperId: flyer.paperIds[0], quantity: originalQuantity,
      sides: flyer.sides[0], finishingIds: flyer.finishingIds.slice(0, 1),
    };
    localStorage.setItem('mt_cart', JSON.stringify(['first.png', 'second.png'].map(fileName => ({
      ...line, fileName, key: crypto.randomUUID(), uploadId: crypto.randomUUID(),
    }))));
  }, { flyer, originalQuantity });
  await page.reload();
  const other = await page.context().newPage();
  await other.goto('/cart');
  const quantities = other.locator('.cart-quantity select');
  const panel = page.locator('.cart-replace');
  const submit = page.locator('.order-summary button[type=submit]');
  await page.route('**/api/v1/uploads', route => route.abort());
  await page.locator('.cart-file-change input').first().setInputFiles({
    name: 'corrected.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=', 'base64'),
  });
  await panel.locator('button.button').click();
  await expect(panel.getByRole('alert')).toBeVisible();
  await other.route("**/api/v1/quote", (route) =>
    route.fulfill({ status: 200, json: { price: "12.50", options: "Fictional repriced line", priceState: "confirmed" } }),
  );
  await quantities.nth(1).selectOption(String(otherQuantity));
  await expect(quantities.nth(1)).toHaveValue(String(otherQuantity));
  await expect(page.locator('.cart-quantity select').nth(1)).toHaveValue(String(otherQuantity));
  await expect(panel).toContainText('corrected.png');
  await expect(panel.getByRole('alert')).toBeVisible();
  await expect(panel.locator('button')).toHaveCount(2);
  await expect(submit).toBeDisabled();
  await inspect(page, 'cart-retry-other-line');
  await quantities.first().selectOption(String(otherQuantity));
  await expect(page.locator('.cart-quantity select').first()).toHaveValue(String(otherQuantity));
  await expect(panel).toHaveCount(0);
  await expect(page.locator('.cart-item').first()).toContainText('first.png');
  await expect(submit).toBeEnabled();
  await other.close();
});

test('artwork notes stay fixed while a cart save waits for its lock', async ({ page }) => {
  await page.route('**/api/v1/uploads', route => route.fulfill({
    status: 201, json: { id: crypto.randomUUID(), name: 'fictional.png' },
  }));
  await page.goto('/products/flyers');
  await expect(page.locator('.price')).toBeVisible();
  await page.locator('main input[type=file]').setInputFiles({
    name: 'fictional.png', mimeType: 'image/png', buffer: Buffer.from('fictional image fixture'),
  });
  const add = page.locator('.product-detail .stack > button.button').last();
  await expect(add).toBeEnabled();
  const note = page.locator('.config-fields textarea');
  await note.fill('Fictional print instruction');
  await page.evaluate(() => {
    Object.defineProperty(navigator.locks, 'request', { value: async (_name: string, commit: () => unknown) => {
      await new Promise(resolve => document.addEventListener('fictional-lock-release', resolve, { once: true }));
      return commit();
    } });
  });
  await add.click();
  await expect(note).toBeDisabled();
  await page.locator('body').dispatchEvent('fictional-lock-release');
  await expect(page.locator('main a[href="/cart"]')).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('mt_cart')!)[0].artworkNote))
    .toBe('Fictional print instruction');
});

test('editing delivery retains an uploaded receipt and the transfer warning', async ({ page, employee, baseURL }) => {
  const receiptId = crypto.randomUUID();
  const original = await (await employee.request.get('/api/v1/admin')).json();
  const headers = { Origin: new URL(baseURL!).origin };
  expect((await employee.request.patch('/api/v1/admin', { headers, data: {
    section: 'settings', version: original.version, value: {
      ...original.config.settings, transferEnabled: true, transferInstructions: 'Fictional instructions',
    },
  } })).ok()).toBe(true);
  try {
  await page.route('**/api/v1/orders/preview', route => route.fulfill({ json: {
    reviewId: 'a'.repeat(64), lines: [{ price: '100', productName: 'Fictional flyer', options: 'A5' }],
    subtotal: '100', shipping: '10', shippingId: 'cairo', shippingName: 'Fictional Cairo',
    discount: '0', total: '110', transferInstructions: 'Fictional instructions',
  } }));
  await page.route('**/api/v1/uploads', route => route.fulfill({
    status: 201, json: { id: receiptId, name: 'fictional-receipt.pdf' },
  }));
  await page.goto('/cart');
  await page.evaluate(() => localStorage.setItem('mt_cart', JSON.stringify([{
    key: crypto.randomUUID(), name: 'Fictional flyer', options: 'A5', price: '100', fileName: 'first.pdf',
    productId: 'flyers', sizeId: 'a5', paperId: 'coated-170', quantity: 100, sides: 1, finishingIds: [],
    uploadId: crypto.randomUUID(),
  }])));
  await page.reload();
  await page.fill('[name=name]', 'Fictional buyer');
  await page.fill('[name=phone]', '01000000000');
  await page.fill('[name=address]', 'Fictional street 123');
  await page.locator('input[name=payment]').last().check();
  const submit = page.locator('.order-summary button[type=submit]');
  await submit.click();
  await page.locator('main input[type=file]').last().setInputFiles({
    name: 'fictional-receipt.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 fictional receipt'),
  });
  await expect(page.getByText('تم رفع الإيصال', { exact: true })).toBeVisible();
  await page.fill('[name=address]', 'Fictional corrected street 456');
  await expect(page.locator('.order-summary .total')).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'احتفظنا بإيصال التحويل' })).toBeVisible();
  const review = page.waitForRequest('**/api/v1/orders/preview');
  await submit.click();
  expect((await review).postDataJSON().receiptId).toBe(receiptId);
  await expect(page.getByText('تم رفع الإيصال', { exact: true })).toBeVisible();
  await inspect(page, 'cart-receipt-retained');
  } finally {
    const current = await (await employee.request.get('/api/v1/admin')).json();
    expect((await employee.request.patch('/api/v1/admin', { headers, data: {
      section: 'settings', version: current.version, value: original.config.settings,
    } })).ok()).toBe(true);
  }
});

test('malformed and duplicate cart items are preserved for recovery', async ({ page }) => {
  await page.goto('/cart');
  const item = {
    key: crypto.randomUUID(), name: 'Fictional', options: 'A5', price: '10', fileName: 'sample.pdf',
    productId: 'flyers', sizeId: 'a5', paperId: 'coated-170', quantity: 250, sides: 1, finishingIds: [],
  };
  for (const raw of ['[', JSON.stringify([item, item]), JSON.stringify([{key: item.key, productId: 'flyers', finishingIds: []}])]) {
    await page.evaluate(value => localStorage.setItem('mt_cart', value), raw);
    await page.reload();
    await expect(page.locator('main [role=alert]')).toContainText('السلة المحفوظة');
    await expect(page.locator('main a[href="/track"]')).toBeVisible();
    await expect(page.locator('.checkout-grid')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('mt_cart'))).toBe(raw);
  }
});

test('a browser without tab locks retains single-tab cart editing', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined });
  });
  await page.goto('/products/flyers');
  await expect(page.locator('.price')).toBeVisible();
  await page.locator('main input[type=file]').setInputFiles({
    name: 'fixture.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=', 'base64'),
  });
  await page.locator('.product-detail .stack > button.button').last().click();
  await page.locator('main a[href="/cart"]').click();
  await expect(page.locator('.checkout-grid [role=status]').first()).toContainText('صفحة واحدة');
  const quantity = page.locator('.cart-quantity select');
  await quantity.selectOption('250');
  await expect(quantity).toHaveValue('250');
  await page.reload();
  await expect(quantity).toHaveValue('250');
  await page.locator('.cart-item .icon-button').click();
  await expect(page.locator('.cart-item')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('mt_cart'))).toBe('[]');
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
  const history = page.locator('.tracking-wrap section[aria-label="آخر طلباتك"] button');
  await history.first().click();
  const form = page.locator(".tracking-wrap > form");
  await form.getByRole("button", { name: /تتبّع الطلب|جاري البحث/ }).click();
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
