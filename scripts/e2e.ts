/**
 * HTTP-level end-to-end smoke test.
 *
 * It creates an isolated temporary database and upload directory, builds a
 * dedicated product/table/rule, starts the production server on a dedicated
 * port (3211 by default), and exercises the customer, quote, order, and admin
 * boundaries over HTTP.
 *
 * Run with: npm run test:e2e
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CUSTOMER_PHONE = "01000000000";
const ADMIN_EMAIL = "e2e-admin@example.com";

const tempRoot = path.join(
  os.tmpdir(),
  `matba3ty-e2e-${process.pid}-${Date.now()}`,
);
const dbPath = path.join(tempRoot, "e2e.db");
const uploadDir = path.join(tempRoot, "uploads");
const sessionSecret = crypto.randomBytes(32).toString("hex");
const port = Number(process.env.E2E_PORT || 3211);
const base = `http://127.0.0.1:${port}`;
const adminToken = crypto.randomBytes(32).toString("base64url");
const staffToken = crypto.randomBytes(32).toString("base64url");

class CookieJar {
  private values = new Map<string, string>();

  set(name: string, value: string): void {
    this.values.set(name, value);
  }

  store(response: Response): void {
    const cookies =
      typeof response.headers.getSetCookie === "function"
        ? response.headers.getSetCookie()
        : [];
    for (const raw of cookies) {
      const [pair] = raw.split(";");
      const index = pair.indexOf("=");
      if (index <= 0) continue;
      this.values.set(pair.slice(0, index), pair.slice(index + 1));
    }
  }

  header(): string {
    return [...this.values.entries()]
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }
}

const jar = new CookieJar();
let server: ReturnType<typeof spawn> | null = null;
let serverOutput = "";
let passed = 0;
let failed = 0;

async function request(
  pathname: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  const cookie = jar.header();
  if (cookie) headers.set("cookie", cookie);
  // Browsers send Origin on same-origin state-changing requests. Mirror that
  // so the suite exercises the real origin policy instead of bypassing it.
  const method = (init.method || "GET").toUpperCase();
  if (!headers.has("origin") && method !== "GET" && method !== "HEAD") {
    headers.set("origin", base);
  }
  const response = await fetch(`${base}${pathname}`, {
    ...init,
    headers,
    redirect: init.redirect ?? "manual",
  });
  jar.store(response);
  return response;
}

async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

async function step(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    passed += 1;
    console.log(`✔ ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`✖ ${name}`);
    console.error(error);
  }
}

async function waitForServer(): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (server && server.exitCode !== null) {
      throw new Error(`server exited early with code ${server.exitCode}\n${serverOutput}`);
    }
    try {
      const response = await fetch(`${base}/`, {
        redirect: "manual",
        signal: AbortSignal.timeout(3000),
      });
      if (response.status < 500) return;
    } catch {
      // not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`server did not start in time\n${serverOutput}`);
}

async function stopServer(): Promise<void> {
  if (!server) return;
  const current = server;
  server = null;
  if (current.exitCode !== null) return;
  current.kill();
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => resolve(), 2500);
    current.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
  if (current.exitCode === null && process.platform === "win32" && current.pid) {
    spawnSync("taskkill", ["/pid", String(current.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  }
}

async function prepareDatabase(): Promise<void> {
  process.env.DATABASE_PATH = dbPath;
  process.env.UPLOAD_DIR = uploadDir;
  process.env.SESSION_SECRET = sessionSecret;

  const db = await import("../lib/db");
  const seed = await import("../lib/seed");
  const secrets = await import("../lib/secrets");

  db.getDb();
  seed.seedBaseData();
  const now = db.nowIso();

  db.run(
    `INSERT INTO price_tables
      (id, name, price_type, value_type, entries_json, active, is_sample, created_at, updated_at)
     VALUES ('e2e-table', 'جدول E2E', 'total', 'selling', ?, 1, 0, ?, ?)`,
    JSON.stringify([
      { qty: "100", price: "500" },
      { qty: "500", price: "2000" },
      { qty: "1000", price: "3500" },
    ]),
    now,
    now,
  );

  db.run(
    `INSERT INTO pricing_rules
      (id, name, strategy, status, version, config_json, notes, created_at, updated_at, published_at)
     VALUES ('e2e-rule', 'قاعدة E2E', 'table', 'published', 1, ?, NULL, ?, ?, ?)`,
    JSON.stringify({ tableId: "e2e-table" }),
    now,
    now,
    now,
  );

  db.run(
    `INSERT INTO products
      (id, slug, category_id, name_ar, unit_label, pricing_mode, pricing_rule_id, options_json,
       active, featured, sort_order, created_at, updated_at)
     VALUES ('e2e-product', 'e2e-product', NULL, 'منتج E2E', 'قطعة', 'direct', 'e2e-rule', '{}',
       1, 0, 0, ?, ?)`,
    now,
    now,
  );

  db.run(
    `INSERT INTO users (id, email, name, password_hash, role, active, created_at)
     VALUES ('e2e-admin', ?, 'مدير E2E', 'test-only-not-a-real-hash', 'admin', 1, ?)`,
    ADMIN_EMAIL,
    now,
  );

  db.run(
    `INSERT INTO users (id, email, name, password_hash, role, active, created_at)
     VALUES ('e2e-staff', 'e2e-staff@example.com', 'موظف E2E', 'test-only-not-a-real-hash', 'staff', 1, ?)`,
    now,
  );

  const settings: Record<string, string> = {
    shippingMode: "flat",
    shippingFlat: "25",
    freeShippingFrom: "",
    paymentInstructions: "تعليمات دفع اختبارية — لا تُستخدم في الإنتاج.",
  };
  for (const [key, value] of Object.entries(settings)) {
    db.run(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      key,
      value,
    );
  }

  db.run(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
     VALUES ('e2e-session', 'e2e-admin', ?, ?, ?)`,
    secrets.sha256(adminToken),
    new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    now,
  );

  db.run(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
     VALUES ('e2e-staff-session', 'e2e-staff', ?, ?, ?)`,
    secrets.sha256(staffToken),
    new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    now,
  );

  db.closeDb();
}

async function run(): Promise<void> {
  fs.mkdirSync(tempRoot, { recursive: true });
  await prepareDatabase();

  const nextBin = path.join(
    process.cwd(),
    "node_modules",
    "next",
    "dist",
    "bin",
    "next",
  );
  if (!fs.existsSync(path.join(process.cwd(), ".next", "BUILD_ID"))) {
    throw new Error("لا يوجد build إنتاجي. شغّل npm run build أولًا.");
  }
  if (!fs.existsSync(nextBin)) {
    throw new Error("لم يتم العثور على Next.js CLI داخل node_modules.");
  }

  server = spawn(process.execPath, [nextBin, "start", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: "production",
      DATABASE_PATH: dbPath,
      UPLOAD_DIR: uploadDir,
      SESSION_SECRET: sessionSecret,
      TRUSTED_ORIGINS: base,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const capture = (chunk: Buffer) => {
    serverOutput = `${serverOutput}${chunk.toString()}`.slice(-8000);
  };
  server.stdout?.on("data", capture);
  server.stderr?.on("data", capture);

  await waitForServer();

  await step("الصفحة الرئيسية تعمل", async () => {
    const response = await request("/");
    assert.equal(response.status, 200);
    assert.match(await response.text(), /مطبعتي/);
    const csp = response.headers.get("content-security-policy") || "";
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.match(csp, /object-src 'none'/);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  });

  await step("صفحات العميل الحساسة لا تُخزَّن مؤقتاً", async () => {
    for (const path of ["/cart", "/checkout", "/order/lookup"]) {
      const response = await request(path);
      assert.equal(response.status, 200, `${path} should load`);
      assert.match(
        response.headers.get("cache-control") || "",
        /no-store/,
        `${path} must not be cached`,
      );
    }
  });

  await step("صفحة المنتجات وصفحة المنتج المباشر تعملان", async () => {
    const list = await request("/products");
    assert.equal(list.status, 200);
    const product = await request("/products/e2e-product");
    assert.equal(product.status, 200);
    assert.match(await product.text(), /منتج E2E/);
  });

  await step("حساب السعر يتم على الخادم من الجدول المنشور", async () => {
    const response = await request("/api/price", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        productId: "e2e-product",
        quantity: 500,
        options: {},
      }),
    });
    assert.equal(response.status, 200);
    const data = await json<{ ok: boolean; price?: string }>(response);
    assert.equal(data.ok, true);
    assert.equal(data.price, "2000");
  });

  await step("خيار غير مصرح به يُرفض من الخادم", async () => {
    const response = await request("/api/price", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        productId: "e2e-product",
        quantity: 500,
        options: { variant: "hidden" },
      }),
    });
    const data = await json<{ ok: boolean; errors: { code: string }[] }>(response);
    assert.equal(data.ok, false);
    assert.equal(data.errors[0]?.code, "INVALID_INPUT");
  });

  await step("طلب غير صالح يُرفض بأمان", async () => {
    const response = await request("/api/price", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not-json",
    });
    assert.equal(response.status, 400);
  });

  let orderNumber = "";
  await step("إضافة المنتج للسلة تعمل", async () => {
    const response = await request("/api/cart", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        productId: "e2e-product",
        quantity: 500,
        options: {},
      }),
    });
    assert.equal(response.status, 200);
    const data = await json<{ ok: boolean; itemCount: number }>(response);
    assert.equal(data.ok, true);
    assert.equal(data.itemCount, 500);
    assert.ok(jar.header().includes("mtb_cart="));
  });

  await step("صفحة السلة تعرض السعر المحسوب على الخادم", async () => {
    const response = await request("/cart");
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /2,000/);
    assert.match(html, /2,025/);
  });

  await step("إتمام الطلب يعرض الشحن الثابت وتعليمات الدفع", async () => {
    const response = await request("/checkout");
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /2,025/);
    assert.match(html, /تعليمات الدفع/);
    assert.match(html, /تعليمات دفع اختبارية/);
  });

  await step("إنشاء الطلب وإعادة المحاولة بنفس المفتاح لا تكرر الطلب", async () => {
    const body = JSON.stringify({
      name: "عميل E2E",
      phone: CUSTOMER_PHONE,
      city: "القاهرة",
      notes: "طلب اختبار",
      idempotencyKey: "e2e-idempotency-key",
    });
    const first = await request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
    assert.equal(first.status, 201);
    const firstData = await json<{ ok: boolean; number: string }>(first);
    assert.equal(firstData.ok, true);
    orderNumber = firstData.number;
    assert.match(orderNumber, /^MTB-\d{8}-[A-Z0-9]{5}$/);

    const second = await request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
    assert.equal(second.status, 201);
    const secondData = await json<{ ok: boolean; number: string }>(second);
    assert.equal(secondData.number, orderNumber);
  });

  await step("صاحب الطلب يرى تفاصيله عبر الكوكي المخصص", async () => {
    const response = await request(`/order/${orderNumber}`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, new RegExp(orderNumber));
    assert.match(html, /عميل E2E/);
    assert.match(html, /2,025/);
    assert.match(html, /تعليمات دفع اختبارية/);
  });

  await step("زائر بلا صلاحية لا يرى تفاصيل الطلب", async () => {
    const response = await fetch(`${base}/order/${orderNumber}`, {
      redirect: "manual",
    });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /الطلب غير متاح/);
  });

  await step("رفع التصميم يتطلب صلاحية الطلب", async () => {
    const unauthenticated = await fetch(
      `${base}/api/orders/${orderNumber}/design`,
      {
        method: "POST",
        body: new FormData(),
        redirect: "manual",
        headers: { origin: base },
      },
    );
    assert.equal(unauthenticated.status, 403);

    const form = new FormData();
    form.append(
      "files",
      new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], "e2e.pdf", {
        type: "application/pdf",
      }),
    );
    const authenticated = await request(`/api/orders/${orderNumber}/design`, {
      method: "POST",
      body: form,
    });
    assert.equal(authenticated.status, 200);
    const data = await json<{ ok: boolean; count: number }>(authenticated);
    assert.equal(data.ok, true);
    assert.equal(data.count, 1);
  });

  let quoteNumber = "";
  await step("طلب عرض السعر يعمل ويمكن متابعته", async () => {
    const form = new FormData();
    form.append("name", "عميل عرض E2E");
    form.append("phone", "01100000000");
    form.append("email", "quote-e2e@example.com");
    form.append("notes", "تفاصيل العرض");
    form.append("productName", "طلب مخصص");
    const response = await request("/api/quotes", {
      method: "POST",
      body: form,
    });
    assert.equal(response.status, 201);
    const data = await json<{ ok: boolean; number: string }>(response);
    assert.equal(data.ok, true);
    quoteNumber = data.number;
    assert.match(quoteNumber, /^Q-\d{8}-[A-Z0-9]{5}$/);

    const page = await request(`/quote/${quoteNumber}`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), new RegExp(quoteNumber));
  });

  await step("Referer fallback يعمل عند غياب Origin", async () => {
    const form = new FormData();
    form.append("name", "عميل Referer E2E");
    form.append("phone", "01200000000");
    form.append("notes", "طلب بدون Origin");
    form.append("productName", "طلب مخصص");
    const response = await fetch(`${base}/api/quotes`, {
      method: "POST",
      body: form,
      redirect: "manual",
      headers: { referer: `${base}/quote` },
    });
    assert.equal(response.status, 201);
    const data = await json<{ ok: boolean; number: string }>(response);
    assert.equal(data.ok, true);
    assert.match(data.number, /^Q-\d{8}-[A-Z0-9]{5}$/);
  });

  await step("لوحة الإدارة تمنع الزائر غير المسجل", async () => {
    const clean = await fetch(`${base}/admin`, { redirect: "manual" });
    assert.ok(clean.status >= 300 && clean.status < 400);
    assert.match(clean.headers.get("location") || "", /\/admin\/login/);
  });

  await step("لوحة الإدارة وبيانات التسعير تعمل بجلسة مدير", async () => {
    jar.set("mtb_session", adminToken);
    const dashboard = await request("/admin");
    assert.equal(dashboard.status, 200);
    assert.match(
      dashboard.headers.get("cache-control") || "",
      /no-store/,
      "admin pages must not be cached",
    );
    const dataPage = await request("/admin/pricing/data");
    assert.equal(dataPage.status, 200);
    assert.match(await dataPage.text(), /بيانات التسعير/);
    const papers = await request("/admin/pricing/data/papers");
    assert.equal(papers.status, 200);
    const rules = await request("/admin/pricing");
    assert.equal(rules.status, 200);
  });

  await step("طلبات التغيير من أصل غير موثوق تُرفض", async () => {
    const expectBlocked = async (
      pathname: string,
      init: RequestInit,
      label: string,
    ) => {
      const response = await fetch(`${base}${pathname}`, {
        ...init,
        redirect: "manual",
      });
      assert.equal(response.status, 403, `${label}: expected 403`);
      const data = await json<{ ok: boolean; code?: string }>(response);
      assert.equal(data.ok, false, `${label}: expected ok=false`);
      assert.equal(data.code, "UNTRUSTED_ORIGIN", `${label}: wrong code`);
    };

    const quoteForm = new FormData();
    quoteForm.append("name", "هجوم");
    quoteForm.append("phone", "01000000000");
    quoteForm.append("notes", "cross-origin");

    await expectBlocked(
      "/api/quotes",
      { method: "POST", body: quoteForm, headers: { origin: "https://evil.example" } },
      "quote cross-origin",
    );
    await expectBlocked(
      "/api/quotes",
      { method: "POST", body: quoteForm, headers: { origin: "null" } },
      "quote null origin",
    );
    await expectBlocked(
      "/api/quotes",
      { method: "POST", body: quoteForm },
      "quote missing origin and referer",
    );
    await expectBlocked(
      "/api/orders",
      {
        method: "POST",
        headers: { origin: "https://evil.example", "content-type": "application/json" },
        body: JSON.stringify({ name: "هجوم", phone: CUSTOMER_PHONE }),
      },
      "order cross-origin",
    );
    await expectBlocked(
      "/api/cart",
      {
        method: "POST",
        headers: { origin: "https://evil.example", "content-type": "application/json" },
        body: JSON.stringify({ productId: "e2e-product", quantity: 100 }),
      },
      "cart cross-origin",
    );
    // Even an authenticated admin cookie must not make a cross-origin upload
    // acceptable: the origin guard runs before authorization.
    await expectBlocked(
      `/api/orders/${orderNumber}/design`,
      {
        method: "POST",
        body: new FormData(),
        headers: { origin: "https://evil.example", cookie: jar.header() },
      },
      "authenticated upload cross-origin",
    );
  });

  await step("صفحة التصنيفات تُحمّل بجلسة مدير", async () => {
    const list = await request("/admin/categories");
    assert.equal(list.status, 200);
    assert.match(await list.text(), /التصنيفات/);

    const edit = await request("/admin/categories");
    assert.equal(edit.status, 200);
  });

  await step("الموظف لا يستطيع تغيير تسعير المنتج", async () => {
    jar.set("mtb_session", staffToken);
    const page = await request("/admin/products/e2e-product");
    assert.equal(page.status, 200);
    const html = await page.text();
    // Staff sees the pricing as read-only and gets an explanation.
    assert.match(html, /متاح لحساب مدير فقط/);
    assert.ok(
      !/<select[^>]*name="pricing_mode"/.test(html),
      "staff must not receive a pricing_mode select",
    );
    assert.ok(
      !/<select[^>]*name="pricing_rule_id"/.test(html),
      "staff must not receive a pricing_rule_id select",
    );
    // The product name is still editable by staff.
    assert.match(html, /name="name_ar"/);
  });

  await step("تحميل مرفق إداري غير مصرح به يُرفض", async () => {
    const clean = await fetch(`${base}/api/admin/attachments/unknown`, {
      redirect: "manual",
    });
    assert.equal(clean.status, 403);
  });

  await step("robots و sitemap يعملان", async () => {
    const robots = await request("/robots.txt");
    assert.equal(robots.status, 200);
    assert.match(await robots.text(), /sitemap/i);
    const sitemap = await request("/sitemap.xml");
    assert.equal(sitemap.status, 200);
    assert.match(await sitemap.text(), /e2e-product/);
  });

  await step("نقطة الصحة /api/health ترد بحالة سليمة", async () => {
    const response = await fetch(`${base}/api/health`, { redirect: "manual" });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control") || "", /no-store/);
    const data = await json<{
      status: string;
      version: string;
      checks: { database: string };
    }>(response);
    assert.equal(data.status, "ok");
    assert.equal(data.checks.database, "ok");
    assert.ok(data.version.length > 0);
    const raw = JSON.stringify(data);
    assert.ok(!raw.includes(tempRoot), "health must not leak filesystem paths");
    assert.ok(!raw.includes("SESSION_SECRET"), "health must not leak secrets");
  });
}

async function main(): Promise<void> {
  try {
    await run();
  } catch (error) {
    failed += 1;
    console.error("✖ تعذر تشغيل اختبار E2E");
    console.error(error);
  } finally {
    await stopServer();
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  }

  console.log(`\nالنتيجة: ${passed} ناجح، ${failed} فاشل`);
  if (failed > 0) process.exitCode = 1;
}

void main();
