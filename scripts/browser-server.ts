/**
 * Browser-test server harness (Playwright `webServer`).
 *
 * Creates an ISOLATED temporary database + upload directory, seeds the base
 * catalog plus the same dedicated E2E fixtures the HTTP suite uses
 * (price table / rule / direct product), creates a real admin account with
 * a scrypt password hash for the login UI test, then starts the production
 * server on port 3212. Never touches the real database.
 *
 * Run via `npm run test:browser` (playwright starts this automatically).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

export const BROWSER_ADMIN_EMAIL = "browser-admin@example.com";
export const BROWSER_ADMIN_PASSWORD = "Browser-Test-Password-123";
export const BROWSER_STAFF_EMAIL = "browser-staff@example.com";
export const BROWSER_STAFF_PASSWORD = "Browser-Staff-Password-123";
export const BROWSER_BRUTE_EMAIL = "browser-brute@example.com";
export const BROWSER_BRUTE_PASSWORD = "Browser-Brute-Password-123";

const tempRoot = path.join(
  os.tmpdir(),
  `matba3ty-browser-${process.pid}-${Date.now()}`,
);
const dbPath = path.join(tempRoot, "browser.db");
const uploadDir = path.join(tempRoot, "uploads");
const sessionSecret = crypto.randomBytes(32).toString("hex");
const port = Number(process.env.BROWSER_E2E_PORT || 3212);
const base = `http://127.0.0.1:${port}`;

process.env.DATABASE_PATH = dbPath;
process.env.UPLOAD_DIR = uploadDir;
process.env.SESSION_SECRET = sessionSecret;
process.env.TRUStED_ORIGINS = base;

async function prepareDatabase(): Promise<void> {
  const db = await import("../lib/db");
  const seed = await import("../lib/seed");
  const auth = await import("../lib/auth");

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
     VALUES ('e2e-product', 'e2e-product', NULL, 'منتج E2E', 'قطعة', 'direct', 'e2e-rule', ?,
       1, 0, 0, ?, ?)`,
    // A direct product needs at least one configurator field to render the
    // price calculator UI (products/[slug] gates on options.fields.length).
    // NOTE: table-strategy entries match on variant === "", so a `variant`
    // select would never price — use a paperSheets number field instead.
    JSON.stringify({
      fields: [
        {
          key: "paperSheets",
          label: "عدد الأفرخ",
          type: "number",
          required: true,
          min: 1,
          max: 1000,
          step: 1,
        },
      ],
    }),
    now,
    now,
  );

  // Quote-only product: no pricing rule, direct purchase must never be offered.
  db.run(
    `INSERT INTO products
      (id, slug, category_id, name_ar, unit_label, pricing_mode, pricing_rule_id, options_json,
       active, featured, sort_order, created_at, updated_at)
     VALUES ('e2e-quote-product', 'e2e-quote-product', NULL, 'منتج يحتاج عرض سعر', 'قطعة', 'quote', NULL, ?,
       1, 0, 0, ?, ?)`,
    JSON.stringify({ fields: [] }),
    now,
    now,
  );

  await auth.createUser({
    email: BROWSER_ADMIN_EMAIL,
    name: "مدير المتصفح",
    password: BROWSER_ADMIN_PASSWORD,
    role: "admin",
  });

  await auth.createUser({
    email: BROWSER_STAFF_EMAIL,
    name: "موظف المتصفح",
    password: BROWSER_STAFF_PASSWORD,
    role: "staff",
  });

  // Dedicated account for brute-force tests so its rate-limit buckets never
  // affect the shared admin/staff accounts used by other tests.
  await auth.createUser({
    email: BROWSER_BRUTE_EMAIL,
    name: "حساب الاختبار",
    password: BROWSER_BRUTE_PASSWORD,
    role: "admin",
  });

  const settings: Record<string, string> = {
    shippingMode: "flat",
    shippingFlat: "25",
    freeShippingFrom: "",
    paymentInstructions: "تعليمات دفع اختبارية — لا تُستخدم في الإنتاج.",
    // Local Egyptian format on purpose: wa.me links must normalize 01… → 20….
    whatsapp: "01000000000",
  };
  for (const [key, value] of Object.entries(settings)) {
    db.run(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      key,
      value,
    );
  }

  db.closeDb();
}

let server: ReturnType<typeof spawn> | null = null;

function stopServer(): void {
  if (!server) return;
  const current = server;
  server = null;
  if (current.exitCode !== null) return;
  current.kill();
  if (process.platform === "win32" && current.pid) {
    spawnSync("taskkill", ["/pid", String(current.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  }
}

async function main(): Promise<void> {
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
    throw new Error("No production build. Run `npm run build` first.");
  }

  server = spawn(
    process.execPath,
    [nextBin, "start", "-H", "127.0.0.1", "-p", String(port)],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: "production",
        DATABASE_PATH: dbPath,
        UPLOAD_DIR: uploadDir,
        SESSION_SECRET: sessionSecret,
        TRUSTED_ORIGINS: base,
        E2E_TEST_HOOKS: "1",
      },
      stdio: "inherit",
    },
  );

  const cleanup = () => {
    stopServer();
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
    process.exit(0);
  };
  process.on("SIGTERM", cleanup);
  process.on("SIGINT", cleanup);
  server.on("exit", (code) => {
    console.error(`Browser test server exited with code ${code}`);
    cleanup();
  });
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
