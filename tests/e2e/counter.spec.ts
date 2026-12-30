import { expect, test } from "./staff-fixture";
import { awake, openQuote, picks } from "./helpers";
import { checkBackup } from "../../src/lib/backup";

test("a quote request with a file reaches the team, gets an itemised offer and is accepted", async ({
  page, employee, baseURL,
}, info) => {
  test.setTimeout(75_000);
  const headers = { Origin: new URL(baseURL!).origin };
  const artwork = Buffer.from("%PDF-1.5 fake reference");
  await page.goto("/quote?product=flyers");
  await awake(page.locator("[name=quantity]"));
  await page.locator("[name=quantity]").fill("200");
  await page.locator("main input[type=file]").setInputFiles({ name: "example.pdf", mimeType: "application/pdf", buffer: artwork });
  await expect(page.getByText("example.pdf", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "أضف مطبوع تاني" }).click();
  await page.locator("[name=quantity]").last().fill("10");
  await page.locator("[name=notes]").last().fill("Fake custom project");
  await page.locator("[name=name]").fill("Fake Customer");
  await page.locator("[name=phone]").fill("01000000000");
  await page.locator("[name=destination]").selectOption("القاهرة");
  await page.locator("main button[type=submit]").click();
  await expect(page.locator(".brief-line")).toHaveCount(2);
  await page.locator("main button[type=submit]").click();
  await expect(page.getByRole("button", { name: "نسخ رابط العرض" })).toBeVisible();
  const { quotes } = await (await page.request.post("/api/v1/history", { headers })).json();
  expect(quotes).toHaveLength(1);
  const reference: string = quotes[0].number;

  const staff = await employee.newPage();
  let preview = "";
  try {
    await staff.goto("/admin");
    const record = await openQuote(staff, reference);
    const link = record.locator('a[href^="/api/v1/admin/files/"]');
    await expect(link).toHaveCount(1);
    const href = (await link.getAttribute("href"))!;
    expect((await (await staff.request.get(href)).body()).equals(artwork)).toBe(true);
    expect((await page.request.get(href)).status()).toBe(401);
    const backup = await (await staff.request.get("/api/v1/admin/backup")).json();
    expect(checkBackup(backup).checksum).toBe("matched");
    expect(backup.state.uploads.find((item: { id: string }) => item.id === href.split("/").at(-1)).quotationId).toBe(reference);

    await record.locator("[name=total]").fill("345.50");
    await record.locator("[name=message]").fill("Fake terms with delivery");
    await record.locator("input[type=checkbox]").check();
    const amounts = record.locator("[name=amount]");
    await amounts.nth(0).fill("200.15");
    await amounts.nth(1).fill("100.10");
    await amounts.nth(2).fill("45.24");
    // The items must add up to the total before the offer can go out.
    await expect(record.locator("form button").last()).toBeDisabled();
    await amounts.nth(2).fill("45.25");
    await expect(record.locator("form button").last()).toBeEnabled();
    preview = (await record.locator(".offer-preview .whitespace").textContent()) ?? "";
    expect(preview.split("\n")[0]).toBe("Fake terms with delivery");
    await record.screenshot({ path: info.outputPath("offer.png") });
    await record.locator("form button").last().click();
    await expect(record.locator(".offer")).toContainText("Fake terms with delivery");
    expect(await record.locator(".offer .whitespace").textContent()).toBe(preview);
  } finally {
    await staff.close();
  }

  await page.goto("/track#quotes");
  await page.locator("#quotes button.history-row").filter({ hasText: reference }).click();
  await expect(page.getByText("Fake custom project")).toBeVisible();
  expect(await page.locator("#quotes .offer .whitespace").textContent()).toBe(preview);
  await page.locator("#quotes article .button").first().click();
  await expect(page.locator("#quotes article .button")).toHaveCount(0);
  await expect(page.locator("#quotes article .offer")).toBeVisible();
});

test("a quote needs every choice of a product, and a stranger cannot read it", async ({ page, playwright, baseURL }) => {
  const headers = { Origin: new URL(baseURL!).origin };
  const request = (selectedChoices?: object[]) => page.request.post("/api/v1/quotations", { headers, data: {
    key: crypto.randomUUID(), name: "Fictional buyer", phone: "01000000000", destination: "القاهرة",
    items: [{ product: "flyers", quantity: 200, notes: "", files: [], selectedChoices }],
  } });
  expect((await request()).status()).toBe(400);
  const sent = await request(await picks(page.request, "flyers"));
  expect(sent.status()).toBe(201);
  const { number } = await sent.json();
  const stranger = await playwright.request.newContext({ baseURL });
  expect((await stranger.post("/api/v1/quotations", { headers, data: { action: "lookup", number } })).ok()).toBe(false);
  await stranger.dispose();
});

test("the saved offline page opens without a connection and returns to the shop", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.locator('head link[rel="manifest"]')).toHaveCount(1);
  expect(await (await page.request.get("/manifest.webmanifest")).json()).toMatchObject({ display: "standalone", start_url: "/" });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await context.setOffline(true);
  const offline = await page.goto("/cart");
  expect(offline?.fromServiceWorker()).toBe(true);
  await expect(page.locator('main a[href="/track"]')).toBeVisible();
  await context.setOffline(false);
  await page.waitForFunction(() => navigator.onLine);
  await page.locator('main a[href=""]').click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(page.getByRole("heading", { name: "سلة الطلب" })).toBeVisible();
});
