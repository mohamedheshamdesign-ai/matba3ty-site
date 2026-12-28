import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("a missing saved part restarts once and the recovered upload can be attached", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(60000);
  const headers = { Origin: new URL(baseURL!).origin };
  const artwork = Buffer.concat([
    Buffer.from("8BPS"),
    Buffer.alloc(1024 * 1024, 17),
  ]);
  const sha = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
  const marker = `mt_resume_design_${sha(artwork)}_${artwork.length}_${sha("test.psd")}`;
  await page.goto("/quote");
  await expect(page.locator("[name=quantity]")).toBeVisible();
  // This browser remembers one sent part, but the server no longer has it.
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ id: crypto.randomUUID(), next: 1 })), marker);
  const statuses: number[] = [];
  page.on("response", (response) => {
    if (response.url().endsWith("/api/v1/uploads"))
      statuses.push(response.status());
  });
  const finished = page.waitForResponse(
    (r) => r.url().endsWith("/api/v1/uploads") && r.status() === 201,
  );
  await page
    .locator('main input[type="file"]')
    .setInputFiles({
      name: "test.psd",
      mimeType: "image/vnd.adobe.photoshop",
      buffer: artwork,
    });
  await expect(
    page.getByText("test.psd", { exact: true }),
  ).toBeVisible({ timeout: 20000 });
  const upload = await (await finished).json();
  expect(statuses).toContain(409);
  expect(statuses.slice(-2)).toEqual([200, 201]);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), marker),
  ).toBeNull();
  const quote = await page.request.post("/api/v1/quotations", {
    headers,
    data: {
      key: randomUUID(),
      name: "Test customer",
      phone: "01000000000",
      destination: "Fictional town",
      items: [
        {
          product: "",
          quantity: 20,
          notes: "Fictional artwork",
          files: [upload.id],
        },
      ],
    },
  });
  expect(quote.status()).toBe(201);
  expect((await quote.json()).items[0].fileCount).toBe(1);
});

test("worker activation retires the previous public cache and leaves unrelated data intact", async ({
  page,
  context,
}) => {
  await page.goto("/offline.html");
  await page.evaluate(async () => {
    const old = await caches.open("matba3ty-static-1");
    await caches.open("matba3ty-static-2");
    await old.put("/offline.html", new Response("Previous offline page"));
    const other = await caches.open("another-app");
    await other.put("/sample", new Response("Independent"));
  });
  await page.goto("/install");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  const inventory = await page.evaluate(async () => {
    const names = await caches.keys();
    const cache = await caches.open("matba3ty-static-3");
    return {
      names,
      paths: (await cache.keys()).map((r) => new URL(r.url).pathname).sort(),
      other: await (await caches.match("/sample"))?.text(),
    };
  });
  expect(inventory.names).not.toContain("matba3ty-static-1");
  expect(inventory.names).not.toContain("matba3ty-static-2");
  expect(inventory.other).toBe("Independent");
  expect(inventory.paths).toEqual([
    "/fonts/arabic-bold.woff2",
    "/fonts/arabic-regular.woff2",
    "/offline.html",
    "/shop/icon-192.png",
    "/shop/icon-512.png",
  ]);
  await context.setOffline(true);
  const fallback = await page.goto("/track?view=cached#quotes");
  expect(fallback?.status()).toBe(503);
  expect(fallback?.headers()['cache-control']).toContain('no-store');
  await expect(page.locator('main img[src="/shop/icon-192.png"]')).toBeVisible();
  await expect(page.locator('main a[href="/track"]')).toBeVisible();
  expect(
    await page.evaluate(() =>
      fetch("/api/v1/history", { method: "POST" }).then(
        () => "response",
        () => "offline",
      ),
    ),
  ).toBe("offline");
  const reconnect=async(view:string)=>{
    await context.setOffline(false);
    await page.waitForFunction(()=>navigator.onLine);
    await page.locator('main a[href=""]').click();
    await expect(page.locator('.tracking-wrap')).toBeVisible();
    expect(page.url()).toContain(`/track?view=${view}#quotes`);
  };
  await reconnect('cached');
  await page.evaluate(async()=>{await (await caches.open("matba3ty-static-3")).delete("/offline.html");});
  await context.setOffline(true);
  expect((await page.goto("/track?view=offline#quotes"))?.status()).toBe(503);
  await expect(page.locator('main img')).toHaveCount(0);
  await expect(page.locator('main a[href="/track"]')).toBeVisible();
  await reconnect('offline');
});

test('a waiting worker leaves the open cart intact until the last client closes',async({page,context})=>{
  await page.goto('/offline.html');
  // Use a distinct script URL for the predecessor, within this fresh browser only.
  await page.evaluate(async()=>{
    await navigator.serviceWorker.register('/sw.js?preceding');
    await navigator.serviceWorker.ready;
    localStorage.setItem('mt_cart',JSON.stringify([{key:crypto.randomUUID(),productId:'business-cards',sizeId:'card',paperId:'coated-350',quantity:250,sides:2,finishingIds:[],name:'Fictional update',fileName:'sample.pdf',options:'Test cards',price:'100'}]));
  });
  await page.goto('/cart');
  await expect(page.locator('.cart-line')).toContainText('Fictional update');
  await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.waiting);
  expect(await page.evaluate(()=>navigator.serviceWorker.controller?.scriptURL)).toContain('?preceding');
  const other=await context.newPage();
  await other.goto('/cart');
  await expect(other.locator('.cart-line')).toContainText('Fictional update');
  const lines=await page.evaluate(()=>localStorage.getItem('mt_cart'));
  await page.close();
  expect(await other.evaluate(()=>navigator.serviceWorker.controller?.scriptURL)).toContain('?preceding');
  expect(await other.evaluate(async()=>!!(await navigator.serviceWorker.getRegistration())?.waiting)).toBe(true);
  await other.close();
  const reopened=await context.newPage();
  await reopened.goto('/cart');
  await reopened.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith('/sw.js'));
  await expect(reopened.locator('.cart-line')).toContainText('Fictional update');
  expect(await reopened.evaluate(()=>localStorage.getItem('mt_cart'))).toBe(lines);
});
