import { randomUUID } from "node:crypto";
import { test, expect, type APIRequestContext } from "@playwright/test";

const origin = "http://127.0.0.1:3100";
const headers = { Origin: origin };
const line = {
  productId: "business-cards",
  sizeId: "card",
  paperId: "coated-350",
  quantity: 250,
  sides: 2,
  finishingIds: [],
};
async function login(request: APIRequestContext) {
  expect(
    (
      await request.post("/api/v1/auth", {
        headers,
        data: {
          email: "fake@example.invalid",
          password: "fake-testing-password",
        },
      })
    ).ok(),
  ).toBe(true);
}
test("guest orders, owner updates paper, historical price stays fixed", async ({
  page,
  request,
}, info) => {
  await page.goto("/products/business-cards");
  await expect(
    page.getByRole("heading", { name: "كروت شخصية", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "الكمية", exact: true })
    .selectOption("250");
  await page
    .locator('input[type="file"]')
    .setInputFiles({
      name: "fake-design.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(
        "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n",
      ),
    });
  await expect(page.getByRole("button", { name: "أضف للسلة" })).toBeEnabled();
  await page.getByRole("button", { name: "أضف للسلة" }).click();
  await page.getByRole("link", { name: "كمّل الطلب" }).click();
  await page.getByLabel("الاسم بالكامل").fill("عميل تجريبي");
  await page.getByLabel("رقم الموبايل").fill("01000000000");
  await page
    .getByLabel("العنوان بالتفصيل")
    .fill("عنوان وهمي للاختبار ١٢٣ القاهرة");
  await page.getByRole("button", { name: "راجع الإجمالي" }).click();
  await page.getByRole("button", { name: "تأكيد الطلب" }).click();
  await expect(
    page.getByRole("heading", { name: "طلبك وصلنا!" }),
  ).toBeVisible();
  const last = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("mt_last_order")!),
  );
  await page.goto("/track");
  await page.getByRole("button", { name: "تتبّع الطلب", exact: true }).click();
  await expect(page.getByText(last.number, { exact: true })).toBeVisible();
  await login(request);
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
  await page
    .getByLabel("البريد", { exact: true })
    .fill("owner@example.invalid");
  await page
    .getByLabel("كلمة المرور", { exact: true })
    .fill("fake-testing-password");
  await page.getByRole("button", { name: "دخول", exact: true }).click();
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
    path: `.data/screenshots/admin-${info.project.name}.png`,
    fullPage: true,
  });
  await page.goto("/");
  await page.screenshot({
    path: `.data/screenshots/store-${info.project.name}.png`,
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
  expect(
    (
      await request.patch("/api/v1/admin", {
        headers,
        data: {
          section: "papers",
          value: data.config.papers,
          version: after.version,
        },
      })
    ).ok(),
  ).toBe(true);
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
  const orderInput = { ...body, expectedTotal: preview.total };
  const first = await (
    await request.post("/api/v1/orders", { headers, data: orderInput })
  ).json();
  const second = await (
    await request.post("/api/v1/orders", { headers, data: orderInput })
  ).json();
  expect(second.id).toBe(first.id);
  expect(second.existing).toBe(true);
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

test("manual transfer requires a receipt and finance verification; Excel preview is safe", async ({
  request,
  playwright,
}) => {
  await login(request);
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
    const preview = await (
      await guest.post("/api/v1/orders/preview", { headers, data: withReceipt })
    ).json();
    const response = await guest.post("/api/v1/orders", {
      headers,
      data: { ...withReceipt, expectedTotal: preview.total },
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
    for (const status of ["design_review", "approved"])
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
    for (const status of ["production", "ready", "shipped", "delivered"])
      expect(
        (
          await request.patch("/api/v1/admin/orders", {
            headers,
            data: { id: order.id, status },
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
