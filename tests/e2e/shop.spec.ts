import { randomUUID } from "node:crypto";
import { test, expect } from "./staff-fixture";
import { openOrder, openSection, picks } from "./helpers";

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
  await openSection(page,"pos");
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
  await openSection(page,"orders");
  await openOrder(page, number);
  await page.locator(".production-details > summary").click();
  for (const kind of ["job", "invoice", "quote"]) {
    await page.locator('.invoice').getByLabel("المستند", { exact: true }).selectOption(kind);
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
const technical = {
  productId: "business-cards",
  sizeId: "card",
  paperId: "coated-350",
  quantity: 500,
  sides: 2,
  finishingIds: [],
};
test("API protects cost, private files, origin, stale quotes and duplicate orders", async ({
  request,
  playwright,
}) => {
  const catalog = await (await request.get("/api/v1/catalog")).json();
  const line = { ...technical, selectedChoices: await picks(request, "business-cards", { quantity: "qty-500" }) };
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

test("manual transfer requires a receipt and finance verification; Excel preview is safe", async ({
  employee,
  playwright,
}) => {
  const request = employee.request;
  const line = { ...technical, selectedChoices: await picks(request, "business-cards", { quantity: "qty-500" }) };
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

test("a number typed before the tracking page is ready is kept", async ({ page }) => {
  // Hold the scripts back, as a slow phone does.
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/_next\/.*\.js/, async (route) => { await held; await route.continue(); });
  await page.goto("/track", { waitUntil: "commit" });
  const number = page.getByLabel("رقم الطلب", { exact: true });
  await number.fill("mt-aaaa000011");
  release();
  await expect(number).toHaveValue("MT-AAAA000011");
  await page.waitForLoadState("networkidle");
  await expect(number).toHaveValue("MT-AAAA000011");
});
