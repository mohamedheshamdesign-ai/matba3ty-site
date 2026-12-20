import { expect, test } from "./staff-fixture";
import { checkBackup } from "../../src/lib/backup";

test("search, price modes, private quotation history and offline recovery", async ({
  page,
  context,
  employee,
  baseURL,
}, info) => {
  test.setTimeout(75000);
  const history = await page.request.post("/api/v1/history", {
    headers: { Origin: new URL(baseURL!).origin },
  });
  expect(history.status()).toBe(200);
  expect(await history.json()).toEqual({ orders: [], quotes: [] });
  await page.goto("/");
  await expect(page.locator('head link[rel="manifest"]')).toHaveCount(1);
  const manifest = await page.request.get("/manifest.webmanifest");
  expect(await manifest.json()).toMatchObject({
    display: "standalone",
    start_url: "/",
  });
  await page.locator(".purpose-guide summary").click();
  await page.locator(".purpose-guide button").nth(1).click();
  await expect(
    page.locator('.purpose-guide a[href="/products/flyers"]'),
  ).toBeVisible();
  await expect(
    page.locator('.purpose-guide a[href="/products/shop-printing-banners"]'),
  ).toBeVisible();
  await page.getByRole("combobox", { name: "طريقة عرض السعر" }).selectOption("instant");
  await expect(page.locator(".product-card")).toHaveCount(4);
  await page.getByRole("searchbox").fill("stickers");
  await page.getByRole("searchbox").press("Enter");
  await page
    .locator('.product-card[href="/products/shop-printing-stickers"]')
    .click();
  await expect(page.locator(".price")).toHaveCount(0);
  await page.locator('main a[href^="/quote?"]').click();
  await expect(page.locator('[name="product"]')).toHaveValue(
    "printing-stickers",
  );
  await page.locator('[name="quantity"]').fill("200");
  await page.locator("main details summary").click();
  await page.locator('[name="width"]').fill("80");
  await page.locator('[name="height"]').fill("50");
  const artwork = Buffer.from("%PDF-1.5 fake reference");
  await page.locator("main input[type=file]").setInputFiles({
    name: "example.pdf",
    mimeType: "application/pdf",
    buffer: artwork,
  });
  await expect(page.getByText("example.pdf", { exact: true })).toBeVisible();
  await page.locator("main fieldset > button").click();
  await page.locator('[name="quantity"]').last().fill("10");
  await page.locator('[name="notes"]').last().fill("Fake custom project");
  await page.locator('[name="name"]').fill("Fake Customer");
  await page.locator('[name="phone"]').fill("01000000000");
  await page.locator("main button[type=submit]").click();
  await expect(page.locator(".brief-line")).toHaveCount(2);
  await page.locator("main button[type=submit]").click();
  await expect(page.locator("main code")).toBeVisible();
  const reference = await page.locator("main strong[dir=ltr]").innerText();
  const plain = await page.request.post("/api/v1/quotations", {
    headers: { Origin: new URL(page.url()).origin },
    data: {
      key: crypto.randomUUID(),
      name: "Fictional buyer",
      phone: "01000000000",
      destination: "",
      items: [1, 2].map((quantity) => ({
        product: "flyers",
        quantity,
        notes: "",
        files: [],
      })),
    },
  });
  expect(plain.status()).toBe(201);
  const plainNumber = (await plain.json()).number;
  const staff = await employee.newPage();
  let preview = "";
  try {
    await staff.goto(new URL("/admin", page.url()).href);
    await staff.locator(".pending-quotes").click();
    await expect(staff.locator(".quote-queue select")).toHaveValue("pending");
    const record = staff
      .locator("article.brief")
      .filter({ hasText: reference });
    const link = record.locator('a[href^="/api/v1/admin/files/"]');
    await expect(link).toHaveCount(1);
    const href = await link.getAttribute("href");
    const download = await staff.request.get(new URL(href!, staff.url()).href);
    expect(download.ok()).toBe(true);
    expect((await download.body()).equals(artwork)).toBe(true);
    const exported = await staff.request.get(
      new URL("/api/v1/admin/backup", staff.url()).href,
    );
    expect(exported.ok()).toBe(true);
    const backup = await exported.json();
    expect(checkBackup(backup).checksum).toBe("matched");
    const file = backup.state.uploads.find(
      (item: { id: string }) => item.id === href!.split("/").at(-1),
    );
    expect(file.quotationId).toBe(reference);
    await record.locator("[name=total]").fill("345.50");
    await record.locator("[name=message]").fill("Fake terms with delivery");
    await record.locator("input[type=checkbox]").check();
    const amounts = record.locator("[name=amount]");
    await amounts.nth(0).fill("200.15");
    await amounts.nth(1).fill("100.10");
    await amounts.nth(2).fill("45.24");
    await expect(record.locator("form button")).toBeDisabled();
    await amounts.nth(2).fill("45.25");
    await expect(record.locator("form button")).toBeEnabled();
    await record.locator("[name=message]").fill("X".repeat(1000));
    await expect(record.locator("form button")).toBeDisabled();
    await record.locator("[name=message]").fill("Fake terms with delivery");
    const draft = record.locator(".offer-preview .whitespace");
    await expect(draft).toHaveCSS("white-space", "pre-wrap");
    preview = (await draft.textContent()) ?? "";
    expect(preview.split("\n")).toEqual([
      "Fake terms with delivery",
      "",
      expect.stringMatching(/^البند 1 \(الكمية 200\) — .+/),
      expect.stringMatching(/^البند 2 \(الكمية 10\) — .+/),
      expect.stringMatching(/^التسليم — .+/),
    ]);
    await record.locator("input[type=checkbox]").uncheck();
    await expect(record.locator(".offer-preview")).toHaveCount(0);
    await expect(record.locator("form button")).toBeEnabled();
    await record.locator("input[type=checkbox]").check();
    expect(await draft.textContent()).toBe(preview);
    await staff.setViewportSize(page.viewportSize()!);
    await record.screenshot({ path: info.outputPath("mixed-offer.png") });
    expect(
      await staff.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    let publishes = 0;
    staff.on("request", (request) => {
      if (request.url().endsWith("/api/v1/admin/quotations") && request.method() === "PATCH") publishes++;
    });
    await staff.route("**/api/v1/admin", (route) => route.abort(), { times: 1 });
    await record.locator("form button").click();
    await expect(record.locator("form")).toHaveCount(0);
    await expect(staff.locator(".refresh-warning")).toBeVisible();
    await expect(record.locator(".offer")).toContainText("Fake terms with delivery");
    await staff.locator(".refresh-warning button").click();
    await expect(staff.locator(".refresh-warning")).toHaveCount(0);
    expect(publishes).toBe(1);
    await expect(record.locator(".offer")).toContainText(
      "Fake terms with delivery",
    );
    expect(await record.locator(".offer .whitespace").textContent()).toBe(
      preview,
    );
    const other = staff
      .locator("article.brief")
      .filter({ hasText: plainNumber });
    await staff.locator('.quote-queue input[type="search"]').fill(plainNumber);
    await other.locator("[name=total]").fill("123.45");
    const longTerms = "Fictional terms ".repeat(63).slice(0, 999) + "X";
    await other.locator("[name=message]").fill(longTerms);
    await expect(other.locator("input[type=checkbox]")).not.toBeChecked();
    await other.locator("form button").click();
    await expect(other.locator(".offer .whitespace")).toHaveText(longTerms);
  } finally {
    await staff.close();
  }
  await page.locator('main a[href="/track#quotes"]').click();
  await page
    .locator("#quotes button.history-row")
    .filter({ hasText: reference })
    .click();
  await expect(page.getByText("Fake custom project")).toBeVisible();
  const published = page.locator("#quotes .offer .whitespace");
  await expect(published).toHaveCSS("white-space", "pre-wrap");
  expect(await published.textContent()).toBe(preview);
  await page.locator("#quotes article .button").first().click();
  await expect(page.locator("#quotes article .button")).toHaveCount(0);
  await expect(page.locator("#quotes article .offer")).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await context.setOffline(true);
  const offline = await page.goto("/cart");
  expect(offline?.fromServiceWorker()).toBe(true);
  await expect(page.locator('main a[href="/track"]')).toBeVisible();
  await context.setOffline(false);
  await page.waitForFunction(() => navigator.onLine);
  await page.locator('main a[href=""]').click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(page.locator(".catalog-search")).toBeVisible();
});

test("a real one-page PDF displays first-page measurements separately from staff approval", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.setContent("<p>Fake flyer</p>");
  const buffer = await page.pdf({ format: "A5" });
  await page.goto("/products/flyers");
  await expect(page.locator(".price")).toBeVisible();
  await page.locator("input[type=file]").setInputFiles({
    name: "fake-flyer.pdf",
    mimeType: "application/pdf",
    buffer,
  });
  await expect(page.locator(".file-check canvas")).toBeVisible({
    timeout: 30000,
  });
  await expect(page.locator(".file-check bdi")).toHaveText(/14[89] × 21[01]/);
  await page.getByRole("button", { name: "إزالة الملف", exact: true }).click();
  await expect(page.locator(".file-check")).toHaveCount(0);
});
