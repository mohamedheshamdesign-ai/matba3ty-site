import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { test, expect } from "./staff-fixture";

async function openSection(page:Page,name:string){
  const menu=page.locator(".admin-menu-button");
  await expect(page.locator(".admin-main")).toBeVisible();
  if(await menu.isVisible() && await menu.getAttribute("aria-expanded")==="false")await menu.click();
  const button=page.getByRole("button",{name,exact:true});
  if(name==="الورق" && !(await button.isVisible())) await page.locator("#admin-navigation details").first().locator("summary").click();
  await button.click();
}

const origin = "http://127.0.0.1:3100";
test("sales desk signs in from localhost, resumes a file and prints only its selected document", async ({
  page,
}, info) => {
  await page.goto("http://localhost:3100/admin");
  await expect(page).toHaveURL(`${origin}/admin`);
  const form = page.locator("main.login form");
  await form.locator('input[name="email"]').fill("demo@example.com");
  await form.locator('input[name="password"]').fill("demo-only-123");
  await form.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.locator("main.admin-main h1")).toBeVisible();
  await page.reload();
  await expect(page.locator("main.admin-main h1")).toBeVisible();
  await openSection(page,"طلب سريع");
  const input = page.locator('input[name="design"]');
  await input.setInputFiles({
    name: "fake-pos.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.concat([
      Buffer.from("%PDF-1.4"),
      Buffer.alloc(1024 * 1024, 65),
    ]),
  });
  let parts = 0;
  await page.route("**/api/v1/uploads", async (route) => {
    if (++parts === 2) return route.abort();
    await route.continue();
  });
  const add = page.getByRole("button", { name: "أضف للطلب" });
  await add.click();
  await expect(page.getByRole("alert")).toBeVisible();
  await add.click();
  await expect(page.getByText("إزالة", { exact: true })).toBeVisible();
  expect(parts).toBe(4);
  await page.locator('[name="name"]').fill("Fake Sales Buyer");
  await page.locator('[name="phone"]').fill("01000000000");
  await page.locator('[name="address"]').fill("Fake Sales Street 123");
  await page.screenshot({
    path: info.outputPath(`pos-${info.project.name}.png`),
    fullPage: true,
  });
  await page.getByRole("button", { name: "راجع الإجمالي" }).click();
  await page.getByRole("button", { name: /تأكيد الطلب/ }).click();
  const ticket = page.locator("h2").filter({ hasText: /MT-/ });
  await expect(ticket).toBeVisible();
  const number = (await ticket.innerText()).match(/MT-[A-F0-9]+/)![0];
  await openSection(page,"الطلبات");
  await page.getByRole("button", { name: number }).click();
  for (const kind of ["job", "invoice", "quote"]) {
    await page.locator('.invoice select[aria-label]').selectOption(kind);
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".print-sheet")).toBeVisible();
    await expect(page.locator(".admin-sidebar")).toBeHidden();
    expect(
      (await page.locator("body").innerText()).includes("Fake Sales Buyer"),
    ).toBe(kind !== "job");
    await page.emulateMedia({ media: "screen" });
  }
});
const headers = { Origin: origin };
const line = {
  productId: "business-cards",
  sizeId: "card",
  paperId: "coated-350",
  quantity: 500,
  sides: 2,
  finishingIds: [],
};
test("guest orders, owner updates paper, historical price stays fixed", async ({
  page: buyer, employee,
}, info) => {
  test.setTimeout(180_000);
  let page=buyer;
  await page.goto("/products/business-cards");
  await expect(
    page.getByRole("heading", { name: "كروت شخصية", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "اختيار كمية 500", exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "fake-design.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(
      "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n",
    ),
  });
  await expect(page.getByRole("button", { name: "أضف إلى السلة" }).last()).toBeEnabled();
  await page.getByRole("button", { name: "أضف إلى السلة" }).last().click();
  await page.getByRole("link", { name: "كمّل الطلب" }).click();
  await page.getByLabel("الاسم بالكامل").fill("عميل تجريبي");
  await page.getByLabel("رقم الموبايل").fill("01000000000");
  await page
    .getByLabel("العنوان بالتفصيل")
    .fill("عنوان وهمي للاختبار ١٢٣ القاهرة");
  await page.getByRole("button", { name: "راجع الإجمالي" }).click();
  await expect(page.getByRole("button", { name: "تأكيد الطلب" })).toBeVisible();
  const secondTab = await page.context().newPage();
  await secondTab.goto("/cart");
  await expect(secondTab.locator(".cart-item")).toHaveCount(1);
  await expect(secondTab.locator('.cart-quantity select')).toHaveValue('500');
  await expect(page.getByRole("button", { name: "تأكيد الطلب" })).toBeVisible();
  await page.route("**/api/v1/orders", async route => {
    await secondTab.locator('.cart-quantity select').selectOption('1000');
    await expect(secondTab.locator('.cart-quantity select')).toHaveValue('1000');
    await secondTab.evaluate(() => {
      const cart = JSON.parse(localStorage.getItem("mt_cart")!);
      const extra = {...cart[0], key:crypto.randomUUID(), name:"Fake second job"};
      localStorage.setItem("mt_cart",JSON.stringify([...cart, extra]));
    });
    await route.continue();
  },{times:1});
  const confirmed = page.waitForResponse(r=>r.url().endsWith("/api/v1/orders") && r.request().method()==="POST");
  await page.getByRole("button", { name: "تأكيد الطلب" }).click();
  await expect(
    page.getByRole("heading", { name: "طلبك وصلنا!" }),
  ).toBeVisible();
  const last = await (await confirmed).json();
  await expect(page.locator('.confirmation [role=alert]')).toContainText('التعديل مش ضمن الطلب المؤكد');
  await expect(secondTab.locator(".cart-item")).toHaveCount(2);
  await expect(secondTab.locator('.cart-item [role=alert]')).toContainText(last.number);
  await expect(secondTab.locator('.order-summary button[type=submit]')).toBeDisabled();
  await expect(secondTab.locator('.cart-item').first()).toContainText('1000');
  await secondTab.locator('.cart-item button').first().click();
  await expect(secondTab.locator(".cart-item")).toContainText("Fake second job");
  await secondTab.locator(".cart-item button").click();
  await expect(secondTab.locator('.cart-item')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('mt_cart'))).toBe('[]');
  await secondTab.close();
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem("mt_last_order")!))).toEqual({number:last.number});
  await page.goto("/track");
  await expect(page.locator('.tracking-wrap > form input').first()).toHaveValue(last.number);
  await page.getByRole("button", { name: "تتبّع الطلب", exact: true }).click();
  await expect(page.locator('.tracking-wrap section[aria-live] strong[dir=ltr]')).toHaveText(last.number);
  const seller=await employee.newPage();
  page=seller;
  const request = employee.request;
  await page.goto("/admin");
  await expect(page.locator('main.admin-main h1')).toBeVisible();
  const data = await (await request.get("/api/v1/admin")).json();
  const originalPaper = data.config.papers[0].pricePerUnit;
  const oldQuote = await (
    await request.post("/api/v1/quote", { headers, data: line })
  ).json();
  const papers = data.config.papers.map(
    (paper: { pricePerUnit: string }, index: number) =>
      index
        ? paper
        : { ...paper, pricePerUnit: String(Number(originalPaper) + 10) },
  );
  expect(
    (
      await request.patch("/api/v1/admin", {
        headers,
        data: { section: "papers", value: papers, version: data.version },
      })
    ).ok(),
  ).toBe(true);
  const changed = await (
    await request.post("/api/v1/quote", { headers, data: line })
  ).json();
  expect(Number(changed.price)).toBeGreaterThan(Number(oldQuote.price));
  const after = await (await request.get("/api/v1/admin")).json();
  expect(
    after.orders.find((order: { id: string }) => order.id === last.id).total,
  ).toBe(last.total);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: /نظرة/ })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  if (info.project.name === "mobile")
    expect(
      await page
        .locator(".admin-sidebar")
        .evaluate((element) => element.getBoundingClientRect().height),
    ).toBeLessThan(400);
  await page.screenshot({
    path: info.outputPath(`admin-${info.project.name}.png`),
    fullPage: true,
  });
  await openSection(page,"الورق");
  await page.locator("#resource-pricePerUnit").fill(originalPaper);
  await page.getByRole("button",{name:"حفظ الورق",exact:true}).click();
  await expect(page.getByText("اتحفظت التغييرات.")).toBeVisible();
  await page.goto("/products/business-cards");
  await page.getByRole("button",{name:"اختيار كمية 500",exact:true}).click();
  await page.getByRole("radio",{name:/وش وضهر/}).check();
  const display=new Intl.NumberFormat("ar-EG",{style:"currency",currency:"EGP",maximumFractionDigits:2});
  await expect(page.locator(".price")).toHaveText(display.format(Number(oldQuote.price)));
  await page.goto("/admin");
  await openSection(page,"الطلبات");
  await page.getByRole("button",{name:last.number,exact:true}).click();
  await page.getByRole("button",{name:"مراجعة التصميم",exact:true}).click();
  await page.locator(".invoice input[type=file]").setInputFiles({name:"fake-proof.pdf",mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.7 simulated proof")});
  await page.getByRole("button",{name:"نشر المعاينة للعميل"}).click();
  await expect(page.getByText("تحميل آخر نسخة للمراجعة")).toBeVisible();
  page=buyer;
  await page.goto("/track");
  await page.getByRole("button",{name:"تتبّع الطلب",exact:true}).click();
  const download=page.waitForEvent("download");
  await page.getByRole("button",{name:"تحميل نسخة المراجعة"}).click();
  expect((await download).suggestedFilename()).toBe(`${last.number}.pdf`);
  await page.getByRole("button",{name:"راجعت النسخة وأوافق على طباعتها"}).click();
  await expect(page.locator(".badge")).toHaveText("تمت الموافقة");
  await expect(page.locator(".history-row").filter({hasText:last.number})).toContainText("تمت الموافقة");
  await page.getByRole("button",{name:/أعد الطلب/}).click();
  await expect(page.locator(".cart-item")).toHaveCount(1);
  await page.goto("/");
  await page.locator('#products').waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({
    path: info.outputPath(`store-${info.project.name}.png`),
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(
    await page
      .locator("#products")
      .evaluate((element) =>
        Number.parseFloat(getComputedStyle(element).paddingInlineStart),
      ),
  ).toBeGreaterThanOrEqual(18);
  const restored=await (await request.get("/api/v1/admin")).json();
  expect(restored.config.papers).toEqual(data.config.papers);
  page=seller;
  await page.goto('/admin');
  await openSection(page,"الطلبات");
  await page.getByRole('button',{name:last.number,exact:true}).click();
  const filters=page.locator('.admin-main .panel.row').first();
  await filters.locator('input').fill('fictional unmatched');
  await expect(page.locator('.invoice')).toHaveCount(0);
  await filters.locator('input').fill(last.number);
  await expect(page.locator('.invoice')).toHaveCount(0);
  await page.getByRole('button',{name:last.number,exact:true}).click();
  await expect(page.locator('.invoice')).toBeVisible();
  await filters.locator('select').first().selectOption('new');
  await expect(page.locator('.invoice')).toHaveCount(0);
  await openSection(page,"الورق");
  const upload=page.locator('input[accept=".xlsx"]');
  const workbook=await request.get('/api/v1/admin/excel');
  const fixture={name:'first.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:await workbook.body()};
  await upload.setInputFiles(fixture);
  let release!:()=>void;
  const pending=new Promise<void>(resolve=>{release=resolve});
  await page.route('**/api/v1/admin/excel',async route=>{await pending;await route.continue()});
  await page.getByRole('button',{name:'مراجعة الاستيراد'}).click();
  await expect(upload).toBeDisabled();release();
  await expect(page.locator('.json-preview')).toBeVisible();
  await upload.setInputFiles({...fixture,name:'second.xlsx'});
  await expect(page.locator('.json-preview')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'اعتماد بيانات الاستيراد'})).toHaveCount(0);
  await seller.close();
});

test("API protects cost, private files, origin, stale quotes and duplicate orders", async ({
  request,
  playwright,
}) => {
  const catalog = await (await request.get("/api/v1/catalog")).json();
  expect(JSON.stringify(catalog)).not.toMatch(
    /pricePerUnit|markupPct|marginPct|clickCost|snapshot/,
  );
  expect((await request.get("/api/v1/admin")).status()).toBe(401);
  expect((await request.post("/api/v1/quote", { data: line })).status()).toBe(
    403,
  );
  const quote = await request.post("/api/v1/quote", { headers, data: line });
  expect(quote.ok()).toBe(true);
  expect(JSON.stringify(await quote.json())).not.toMatch(
    /cost|profit|margin|snapshot/,
  );
  const file = await request.post("/api/v1/uploads", {
    headers,
    multipart: {
      purpose: "design",
      file: {
        name: "fake.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.7 fake test design content"),
      },
    },
  });
  expect(file.status()).toBe(201);
  const upload = await file.json();
  const body = {
    lines: [{ ...line, uploadId: upload.id }],
    customer: {
      name: "Fake Buyer",
      phone: "01000000000",
      email: "",
      address: "Fake test street number 123",
    },
    payment: "cod",
    shippingId: "cairo",
    idempotencyKey: randomUUID(),
  };
  const other = await playwright.request.newContext({ baseURL: origin });
  await other.post("/api/v1/quote", { headers, data: line });
  expect(
    (
      await other.post("/api/v1/orders/preview", { headers, data: body })
    ).status(),
  ).toBe(400);
  await other.dispose();
  expect((await request.get(`/api/v1/admin/files/${upload.id}`)).status()).toBe(
    401,
  );
  expect(
    (
      await request.post("/api/v1/orders", {
        headers,
        data: { ...body, expectedTotal: "1" },
      })
    ).status(),
  ).toBe(409);
  const preview = await (
    await request.post("/api/v1/orders/preview", { headers, data: body })
  ).json();
  expect(preview.reviewId).toMatch(/^[0-9a-f]{64}$/);
  const orderInput = { ...body, expectedTotal: preview.total, reviewId: preview.reviewId };
  expect((await request.post('/api/v1/orders',{headers,data:{...orderInput,reviewId:'f'.repeat(64)}})).status()).toBe(409);
  const first = await (
    await request.post("/api/v1/orders", { headers, data: orderInput })
  ).json();
  const second = await (
    await request.post("/api/v1/orders", { headers, data: orderInput })
  ).json();
  expect(second.id).toBe(first.id);
  expect(second.existing).toBe(true);
  expect(second).not.toHaveProperty("token");
  const edited = {
    ...orderInput,
    customer: { ...body.customer, address: "Another fake address 456" },
  };
  for (const path of ["orders", "orders/recover"]) {
    const conflict = await request.post(`/api/v1/${path}`, {
      headers,
      data: edited,
    });
    expect(conflict.status()).toBe(409);
  }
  expect(
    (
      await request.post("/api/v1/uploads", {
        headers,
        multipart: {
          purpose: "design",
          file: {
            name: "fake.pdf",
            mimeType: "application/pdf",
            buffer: Buffer.from("executable pretending to be PDF"),
          },
        },
      })
    ).status(),
  ).toBe(400);
});

test("lost confirmation survives a second tab editing the cart and a failed lookup", async ({
  page,
}, info) => {
  const jobs = [];
  for (const name of ["Original", "Unchanged", "Extra"]) {
    const response = await page.request.post("/api/v1/uploads", {
      headers,
      multipart: {
        purpose: "design",
        file: { name: `${name}.pdf`, mimeType: "application/pdf", buffer: Buffer.from(`%PDF-1.7 fictional ${name}`) },
      },
    });
    expect(response.status()).toBe(201);
    jobs.push({ ...line, key: randomUUID(), uploadId: (await response.json()).id,
      name, fileName: `${name}.pdf`, options: "Test", price: "0" });
  }
  const [original, unchanged, extra] = jobs;
  await page.goto("/");
  await page.evaluate((cart) => {
    localStorage.setItem("mt_cart", JSON.stringify(cart));
  }, [original, unchanged]);
  await page.goto("/cart");
  await page.evaluate(() => {
    localStorage.setItem("mt_last_order", JSON.stringify({ number: "MT-0000000000" }));
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "mt_last_order") throw new DOMException("Unavailable");
      write.call(this, key, value);
    };
  });
  await page.locator('[name="name"]').fill("Sample Buyer");
  await page.locator('[name="phone"]').fill("01000000000");
  await page.locator('[name="address"]').fill("Sample street 100");
  const submit = page.locator('.order-summary button[type="submit"]');
  await submit.click();
  await expect(page.locator(".order-summary .total")).toBeVisible();
  const second = await page.context().newPage();
  await second.goto("/cart");
  const edited = second.locator(".cart-quantity select").first();
  await expect(edited).toHaveValue("250");
  let originalBody = "";
  let number = "";
  let total = "";
  let creates = 0;
  let payments = 0;
  let checks = 0;
  await page.route("**/api/v1/paymob", (route) => { payments++; return route.abort(); });
  await page.route("**/api/v1/orders", async (route) => {
    creates++;
    originalBody = route.request().postData()!;
    const saved = await route.fetch();
    expect(saved.status()).toBe(201);
    ({ number, total } = await saved.json());
    await edited.selectOption("500");
    await expect(edited).toHaveValue("500");
    await second.evaluate((job) => {
      const cart = JSON.parse(localStorage.getItem("mt_cart")!);
      localStorage.setItem("mt_cart", JSON.stringify([...cart, job]));
    }, extra);
    await route.abort("connectionreset");
  });
  await page.route("**/api/v1/orders/recover", (route) => {
    expect(route.request().postData() === originalBody).toBe(true);
    if (++checks === 1) return route.abort();
    return route.continue();
  });
  await submit.click();
  await expect(page.locator('.order-summary [role="alert"]')).toBeVisible();
  await page.screenshot({ path: info.outputPath("interruption.png"), fullPage: true });
  await expect(submit).toHaveText("تحقّق من استلام الطلب");
  await submit.click();
  await expect(submit).toBeEnabled();
  await expect(submit).toHaveText("تحقّق من استلام الطلب");
  const guidance = page.locator('.recovery [role="alert"]');
  const originalMessage = await guidance.innerText();
  await second.evaluate(() => {
    const cart = JSON.parse(localStorage.getItem("mt_cart")!);
    localStorage.setItem("mt_cart", JSON.stringify([cart[2], cart[0], cart[1]]));
  });
  await expect(guidance).toHaveText(originalMessage);
  await submit.click();
  await expect(page.locator(".confirmation strong")).toHaveText(number);
  await expect(page.locator(".confirmation [role=alert]").first()).toBeVisible();
  await page.screenshot({ path: info.outputPath("recovered.png"), fullPage: true });
  await expect(second.locator(".cart-item")).toHaveCount(2);
  await expect(second.locator(".cart-item [role=alert]")).toContainText(number);
  await expect(second.locator('.order-summary button[type="submit"]')).toBeDisabled();
  const cart = await second.evaluate(() => JSON.parse(localStorage.getItem("mt_cart")!));
  expect(cart[1]).toMatchObject({ key: original.key, quantity: 500, confirmedIn: number });
  expect(cart[0]).toEqual(extra);
  const history = await page.request.post("/api/v1/history", { headers });
  expect((await history.json()).orders).toMatchObject([{ number }]);
  const tracked = await page.request.post("/api/v1/tracking", { headers, data: { number, token: "" } });
  expect(await tracked.json()).toMatchObject({ number, total, lines: [{ quantity: 250 }, { quantity: 250 }] });
  await expect(page.locator(".confirmation [role=status]")).toBeVisible();
  await page.locator('.confirmation a[href="/track"]').click();
  await page.getByRole("button", { name: "تتبّع الطلب", exact: true }).click();
  await expect(page.locator('.tracking-wrap section[aria-live] strong[dir=ltr]')).toHaveText(number);
  expect({ creates, checks, payments }).toEqual({ creates: 1, checks: 2, payments: 0 });
});

test("removing the first line cannot bypass an uncertain checkout in another tab", async ({ page }) => {
  const items = [];
  for (const name of ['first', 'second']) {
    const response = await page.request.post('/api/v1/uploads', {
      headers, multipart: { purpose: 'design', file: {
        name: `${name}.pdf`, mimeType: 'application/pdf',
        buffer: Buffer.from(`%PDF-1.7 fictional ${name} checkout protection`),
      } },
    });
    expect(response.status()).toBe(201);
    items.push({ ...line, key: randomUUID(), uploadId: (await response.json()).id,
      name, fileName: `${name}.pdf`, options: 'Test', price: '0' });
  }
  await page.goto('/cart');
  await page.evaluate(cart => localStorage.setItem('mt_cart', JSON.stringify(cart)), items);
  await page.reload();
  const fill = async (tab: Page) => {
    await tab.locator('[name=name]').fill('Fictional uncertain checkout');
    await tab.locator('[name=phone]').fill('01000000000');
    await tab.locator('[name=address]').fill('Fictional delivery street 123');
  };
  await fill(page);
  const submit = page.locator('.order-summary button[type=submit]');
  await submit.click();
  const other = await page.context().newPage();
  await other.goto('/cart');
  let originalBody: Record<string, unknown> = {};
  let number = '';
  await page.route('**/api/v1/orders', async route => {
    originalBody = route.request().postDataJSON();
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    number = (await response.json()).number;
    await route.abort('connectionreset');
  });
  await submit.click();
  await expect(page.locator('.recovery')).toBeVisible();
  await other.locator('.cart-item .icon-button').first().click();
  await expect(other.locator('.cart-item')).toHaveCount(1);
  await other.locator('.cart-file-change input').setInputFiles({
    name: 'new-second.pdf', mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.7 fictional replacement for second line'),
  });
  await other.locator('.cart-replace button.button').click();
  await expect(other.locator('.cart-replace')).toHaveCount(0);
  await other.reload();
  await fill(other);
  const otherSubmit = other.locator('.order-summary button[type=submit]');
  await otherSubmit.click();
  await expect(other.locator('.order-summary .total')).toBeVisible();
  const response = other.waitForResponse(r => r.url().endsWith('/api/v1/orders'));
  await otherSubmit.click();
  const rejected = await response;
  expect(rejected.status()).toBe(409);
  expect(rejected.request().postDataJSON().idempotencyKey).toBe(originalBody.idempotencyKey);
  await expect(other.locator('.order-summary [role=alert]')).toBeVisible();
  await expect(other.locator('.confirmation')).toHaveCount(0);
  await submit.click();
  await expect(page.locator('.confirmation strong')).toHaveText(number);
  await expect(other.locator('.cart-item [role=alert]')).toContainText(number);
  await page.close();
  const replay = await other.request.post('/api/v1/orders', { headers, data: originalBody });
  expect(await replay.json()).toMatchObject({ number, existing: true });
  const history = await other.request.post('/api/v1/history', { headers });
  expect((await history.json()).orders).toMatchObject([{ number }]);
  await other.close();
});

test("checking a lost confirmation keeps an unsent cart and finds a saved order once", async ({
  page,
}) => {
  const upload = await page.request.post("/api/v1/uploads", {
    headers,
    multipart: {
      purpose: "design",
      file: {
        name: "example.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.7 fake design for recovery"),
      },
    },
  });
  expect(upload.status()).toBe(201);
  const item = {
    ...line,
    key: randomUUID(),
    uploadId: (await upload.json()).id,
    name: "Fake business cards",
    fileName: "example.pdf",
    options: "Test",
    price: "0",
  };
  await page.goto("/");
  await page.evaluate(
    (job) => localStorage.setItem("mt_cart", JSON.stringify([job])),
    item,
  );
  await page.goto("/cart");
  await page.locator('input[name="name"]').fill("Fake Buyer");
  await page.locator('input[name="phone"]').fill("01000000000");
  await page.locator('[name="address"]').fill("Fake address for recovery");
  const submit = page.locator('.order-summary button[type="submit"]');
  const review = async () => {
    const preview = page.waitForResponse("**/api/v1/orders/preview");
    await submit.click();
    expect((await preview).ok()).toBe(true);
    await expect(page.locator(".order-summary .total")).toBeVisible();
  };
  let submissions = 0;
  let reference = "";
  await page.route("**/api/v1/orders", async (route) => {
    submissions++;
    if (submissions === 2) {
      const saved = await route.fetch();
      expect(saved.status()).toBe(201);
      reference = (await saved.json()).number;
    }
    await route.abort("connectionreset");
  });
  const check = async () => {
    await submit.click();
    await expect(page.locator('.order-summary [role="alert"]')).toBeVisible();
    const lookup = page.waitForResponse("**/api/v1/orders/recover");
    await submit.click();
    const response = await lookup;
    expect(response.status()).toBe(200);
    return (await response.json()).confirmation;
  };
  await review();
  expect(await check()).toBeNull();
  await expect(page.locator(".confirmation")).toHaveCount(0);
  await page.getByRole("button", { name: "ارجع لمراجعة السلة" }).click();
  await expect(page.locator(".cart-item")).toHaveCount(1);
  await expect(page.locator(".order-summary .total")).toHaveCount(0);
  await review();
  await page.getByRole('button',{name:'راجع تأكيد الطلب الأصلي'}).click();
  await expect(page.getByRole('button',{name:'ارجع لمراجعة السلة'})).toHaveCount(0);
  await page.getByRole('button',{name:'تحقّق من استلام الطلب'}).click();
  await page.getByRole('button',{name:'ارجع لمراجعة السلة'}).click();
  await expect(page.locator('.order-summary .total')).toHaveCount(0);
  await review();
  const confirmation = await check();
  expect(reference).toMatch(/^MT-/);
  expect(confirmation.number).toBe(reference);
  expect(confirmation).not.toHaveProperty("token");
  await expect(page.locator(".confirmation strong")).toHaveText(reference);
  expect(submissions).toBe(2);
  expect(await page.evaluate(() => localStorage.getItem("mt_cart"))).toBe("[]");
  const history = await page.request.post("/api/v1/history", { headers });
  expect((await history.json()).orders).toMatchObject([{ number: reference }]);
});

test("manual transfer requires a receipt and finance verification; Excel preview is safe", async ({
  employee,
  playwright,
}) => {
  const request = employee.request;
  const original = await (await request.get("/api/v1/admin")).json();
  const settings = {
    ...original.config.settings,
    transferEnabled: true,
    transferInstructions: "Fake transfer instructions for automated tests only",
  };
  expect(
    (
      await request.patch("/api/v1/admin", {
        headers,
        data: {
          section: "settings",
          value: settings,
          version: original.version,
        },
      })
    ).ok(),
  ).toBe(true);
  try {
    const guest = await playwright.request.newContext({ baseURL: origin });
    await guest.post("/api/v1/quote", { headers, data: line });
    const upload = async (purpose: string) => {
      const response = await guest.post("/api/v1/uploads", {
        headers,
        multipart: {
          purpose,
          file: {
            name: "fake.pdf",
            mimeType: "application/pdf",
            buffer: Buffer.from("%PDF-1.7 fake test document only"),
          },
        },
      });
      expect(response.status()).toBe(201);
      return (await response.json()).id as string;
    };
    const designId = await upload("design");
    const body = {
      lines: [{ ...line, uploadId: designId }],
      customer: {
        name: "Fake Transfer Buyer",
        phone: "01000000000",
        email: "",
        address: "Fake transfer test address 123",
      },
      payment: "transfer",
      shippingId: "cairo",
      idempotencyKey: randomUUID(),
    };
    expect(
      (
        await guest.post("/api/v1/orders/preview", { headers, data: body })
      ).status(),
    ).toBe(400);
    const withReceipt = { ...body, receiptId: await upload("receipt") };
    const beforeTransfer = await guest.post("/api/v1/orders/preview", {
      headers,
      data: { ...body, reviewBeforeTransfer: true },
    });
    expect(beforeTransfer.ok()).toBe(true);
    expect(
      (
        await guest.post("/api/v1/orders", {
          headers,
          data: {
            ...body,
            reviewBeforeTransfer: true,
            expectedTotal: (await beforeTransfer.json()).total,
          },
        })
      ).status(),
    ).toBe(400);
    const preview = await (
      await guest.post("/api/v1/orders/preview", { headers, data: withReceipt })
    ).json();
    const response = await guest.post("/api/v1/orders", {
      headers,
      data: { ...withReceipt, expectedTotal: preview.total, reviewId: preview.reviewId },
    });
    expect(response.status()).toBe(201);
    const order = await response.json();
    const visitor = await playwright.request.newContext({ baseURL: origin });
    expect(
      (
        await visitor.post("/api/v1/tracking", {
          headers,
          data: { number: order.number },
        })
      ).status(),
    ).toBe(404);
    const tracked = await visitor.post("/api/v1/tracking", {
      headers,
      data: { number: order.number, token: order.token },
    });
    expect(tracked.ok()).toBe(true);
    expect(JSON.stringify(await tracked.json())).not.toMatch(
      /customer|cost|snapshot|receiptId/,
    );
    await visitor.dispose();
    for (const status of ["design_review"])
      expect(
        (
          await request.patch("/api/v1/admin/orders", {
            headers,
            data: { id: order.id, status },
          })
        ).ok(),
      ).toBe(true);
    expect(
      (
        await request.patch("/api/v1/admin/orders", {
          headers,
          data: { id: order.id, status: "approved" },
        })
      ).status(),
    ).toBe(400);
    const sendProof = async (previousProofId?:string) => {
      const file = await request.post("/api/v1/uploads", {
        headers,
        multipart: {
          purpose: "proof",
          file: {
            name: "proof.pdf",
            mimeType: "application/pdf",
            buffer: Buffer.from("%PDF-1.7 fake proof"),
          },
        },
      });
      const { id } = await file.json();
      expect(id).toBeTruthy();
      if(previousProofId){
        for (const stale of [{previousProofId,reviewedFeedback:false},{previousProofId:randomUUID(),reviewedFeedback:true}])
          expect((await request.patch('/api/v1/admin/orders',{headers,data:{id:order.id,proofId:id,...stale}})).status()).toBe(409);
      }
      expect(
        (
          await request.patch("/api/v1/admin/orders", {
            headers,
            data: { id: order.id, proofId: id, previousProofId, reviewedFeedback:!!previousProofId },
          })
        ).ok(),
      ).toBe(true);
      return id;
    };
    const act = (action: string, proofId: string) =>
      guest.patch("/api/v1/tracking", {
        headers,
        data: {
          number: order.number,
          action,
          proofId,
          feedback: "Fake test revision",
          ...(action === "reorder" && { reorderKey: randomUUID() }),
        },
      });
    const firstProof = await sendProof();
    expect((await act("revise", firstProof)).ok()).toBe(true);
    const finalProof = await sendProof(firstProof);
    expect((await request.patch('/api/v1/admin/orders',{headers,data:{id:order.id,proofId:firstProof,previousProofId:firstProof}})).status()).toBe(409);
    expect((await act("approve", firstProof)).status()).toBe(409);
    expect(
      (await (await act("download", finalProof)).body()).toString(),
    ).toContain("fake proof");
    expect((await act("approve", finalProof)).ok()).toBe(true);
    expect(
      (
        await request.patch("/api/v1/admin/orders", {
          headers,
          data: { id: order.id, status: "production" },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await request.patch("/api/v1/admin/orders", {
          headers,
          data: { id: order.id, verifyPayment: true },
        })
      ).ok(),
    ).toBe(true);
    for (const status of ["production", "ready", "shipped", "delivered"]) {
      if (status==='ready') {
        expect((await request.patch('/api/v1/admin/orders',{headers,data:{id:order.id,status}})).status()).toBe(409);
        const quality={kind:'job',number:order.number,value:{version:0,priority:'normal',assignee:'Fictional QC',notes:'Demo quantity checked',checked:true}};
        expect((await request.patch('/api/v1/admin/jobs',{headers,data:quality})).status()).toBe(409);
        quality.value.version=1;
        expect((await request.patch('/api/v1/admin/jobs',{headers,data:quality})).ok()).toBe(true);
      }
      expect(
        (
          await request.patch("/api/v1/admin/orders", {
            headers,
            data: { id: order.id, status },
          })
        ).ok(),
      ).toBe(true);
    }
    const repeat = await (await act("reorder", finalProof)).json();
    expect(repeat.items[0].uploadId).not.toBe(designId);
    expect(
      (
        await guest.post("/api/v1/orders/preview", {
          headers,
          data: { ...body, payment: "cod", lines: repeat.items },
        })
      ).ok(),
    ).toBe(true);
    const workbook = await request.get("/api/v1/admin/excel");
    expect(workbook.ok()).toBe(true);
    const current = await (await request.get("/api/v1/admin")).json();
    const multipart = {
      file: {
        name: "fake-catalog.xlsx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        buffer: await workbook.body(),
      },
      section: "papers",
      version: current.version,
    };
    const imported = await request.post("/api/v1/admin/excel", {
      headers,
      multipart,
    });
    expect(imported.ok()).toBe(true);
    expect((await imported.json()).rows).toBe(current.config.papers.length);
    const after = await (await request.get("/api/v1/admin")).json();
    expect(after.version).toBe(current.version);
    expect(
      (
        await request.patch("/api/v1/admin", {
          headers,
          data: {
            section: "papers",
            value: current.config.papers,
            version: original.version,
          },
        })
      ).status(),
    ).toBe(409);
    expect(
      (await request.get(`/api/v1/admin/files/${withReceipt.receiptId}`)).ok(),
    ).toBe(true);
    await guest.dispose();
  } finally {
    const current = await (await request.get("/api/v1/admin")).json();
    expect(
      (
        await request.patch("/api/v1/admin", {
          headers,
          data: {
            section: "settings",
            value: original.config.settings,
            version: current.version,
          },
        })
      ).ok(),
    ).toBe(true);
  }
});
