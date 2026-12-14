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
  const marker = `mt_resume_design_${createHash("sha256").update(artwork).digest("hex")}`;
  await page.goto("/products/business-cards");
  await expect(page.locator(".price")).toBeVisible();
  await page.evaluate((key) => localStorage.setItem(key, "1"), marker);
  const statuses: number[] = [];
  page.on("response", (response) => {
    if (response.url().endsWith("/api/v1/uploads"))
      statuses.push(response.status());
  });
  const finished = page.waitForResponse(
    (r) => r.url().endsWith("/api/v1/uploads") && r.status() === 201,
  );
  await page
    .locator('.upload-box input[type="file"]')
    .setInputFiles({
      name: "test.psd",
      mimeType: "image/vnd.adobe.photoshop",
      buffer: artwork,
    });
  await expect(
    page.locator(".upload-box").getByText("test.psd", { exact: true }),
  ).toBeVisible({ timeout: 20000 });
  const upload = await (await finished).json();
  expect(statuses).toEqual([200, 409, 200, 200, 201]);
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
    const cache = await caches.open("matba3ty-static-2");
    return {
      names,
      paths: (await cache.keys()).map((r) => new URL(r.url).pathname).sort(),
      other: await (await caches.match("/sample"))?.text(),
    };
  });
  expect(inventory.names).not.toContain("matba3ty-static-1");
  expect(inventory.other).toBe("Independent");
  expect(inventory.paths).toEqual([
    "/fonts/arabic-bold.woff2",
    "/fonts/arabic-regular.woff2",
    "/offline.html",
    "/shop/icon-192.png",
    "/shop/icon-512.png",
  ]);
  await context.setOffline(true);
  await page.goto("/track");
  await expect(page.locator('main a[href="/track"]')).toBeVisible();
  expect(
    await page.evaluate(() =>
      fetch("/api/v1/history", { method: "POST" }).then(
        () => "response",
        () => "offline",
      ),
    ),
  ).toBe("offline");
});
