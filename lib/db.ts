import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

export type Param = string | number | bigint | null | Uint8Array;

type GlobalDb = {
  __matba3tyDb?: DatabaseSync;
};

const globalDb = globalThis as unknown as GlobalDb;

export function getDatabasePath(): string {
  const configured = process.env.DATABASE_PATH?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(/* turbopackIgnore: true */ process.cwd(), configured);
  }
  return path.join(process.cwd(), "var", "matba3ty.db");
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT,
  description TEXT,
  icon TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pricing_rules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  strategy TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  version INTEGER NOT NULL DEFAULT 1,
  config_json TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  name_ar TEXT NOT NULL,
  name_en TEXT,
  short_description TEXT,
  description TEXT,
  image_url TEXT,
  unit_label TEXT NOT NULL DEFAULT 'قطعة',
  pricing_mode TEXT NOT NULL DEFAULT 'quote' CHECK (pricing_mode IN ('direct','quote')),
  pricing_rule_id TEXT REFERENCES pricing_rules(id) ON DELETE SET NULL,
  options_json TEXT NOT NULL DEFAULT '{}',
  active INTEGER NOT NULL DEFAULT 1,
  featured INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_active ON products(active, sort_order);

CREATE TABLE IF NOT EXISTS papers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT,
  gsm TEXT,
  width_cm TEXT,
  height_cm TEXT,
  unit TEXT CHECK (unit IN ('sheet','ream','kg')),
  sheets_per_unit TEXT,
  supplier TEXT,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS paper_prices (
  id TEXT PRIMARY KEY,
  paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
  price TEXT NOT NULL,
  effective_from TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_paper_prices_paper ON paper_prices(paper_id, effective_from);

CREATE TABLE IF NOT EXISTS machines (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  method TEXT,
  plate_rule_json TEXT NOT NULL DEFAULT '{}',
  print_rule_json TEXT NOT NULL DEFAULT '{}',
  active INTEGER NOT NULL DEFAULT 1,
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS finishing_ops (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  method TEXT,
  fixed TEXT,
  per_sheet TEXT,
  per_unit TEXT,
  per_operation TEXT,
  min_charge TEXT,
  repeat_mode TEXT NOT NULL DEFAULT 'variable'
    CHECK (repeat_mode IN ('variable','all','none')),
  tier_basis TEXT CHECK (tier_basis IN ('sheets','units')),
  tier_price_type TEXT CHECK (tier_price_type IN ('flat','rate')),
  tiers_json TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS price_tables (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price_type TEXT NOT NULL CHECK (price_type IN ('total','per_unit')),
  value_type TEXT NOT NULL CHECK (value_type IN ('selling','cost')),
  entries_json TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rounding_policies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  mode TEXT NOT NULL,
  increment TEXT,
  bands_json TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new','confirmed','in_production','ready','completed','cancelled')),
  payment_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending','deposit_paid','paid','refunded')),
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  city TEXT,
  address TEXT,
  notes TEXT,
  payment_method TEXT,
  shipping_mode TEXT NOT NULL DEFAULT 'quote',
  shipping_cents INTEGER NOT NULL DEFAULT 0,
  subtotal_cents INTEGER NOT NULL,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL,
  currency TEXT NOT NULL,
  idempotency_key TEXT UNIQUE,
  access_token_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT,
  product_slug TEXT,
  product_name TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  options_json TEXT NOT NULL,
  config_snapshot_json TEXT NOT NULL,
  public_pricing_json TEXT NOT NULL,
  internal_pricing_json TEXT NOT NULL,
  pricing_rule_id TEXT,
  pricing_rule_version INTEGER,
  unit_price_cents INTEGER NOT NULL,
  total_cents INTEGER NOT NULL,
  design_file_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS order_status_history (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT,
  actor_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_order_history_order ON order_status_history(order_id, created_at);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  amount_cents INTEGER NOT NULL,
  method TEXT,
  reference TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending','confirmed','rejected')),
  confirmed_by TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  order_id TEXT REFERENCES orders(id) ON DELETE CASCADE,
  quote_id TEXT REFERENCES quote_requests(id) ON DELETE CASCADE,
  original_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  mime TEXT,
  size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_attachments_order ON attachments(order_id);

CREATE TABLE IF NOT EXISTS quote_requests (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  product_id TEXT,
  product_name TEXT NOT NULL,
  config_json TEXT NOT NULL DEFAULT '{}',
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new','reviewing','quoted','accepted','rejected','converted')),
  quoted_amount_cents INTEGER,
  admin_response TEXT,
  converted_order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  access_token_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_quotes_status ON quote_requests(status, created_at DESC);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin','staff')),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  actor_email TEXT,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  details_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at DESC);
`;

const DEFAULT_SETTINGS: Record<string, string> = {
  siteName: "مطبعتي",
  tagline: "جودة · سرعة · ثقة",
  siteDescription:
    "مطبعتي — منصة طباعة عربية للمنتجات المطبوعة والتصميم، بعناية في التفاصيل.",
  currency: "EGP",
  whatsapp: "",
  phone: "",
  email: "",
  address: "",
  facebook: "https://www.facebook.com/profile.php?id=61585776346870",
  instagram: "https://www.instagram.com/matba3ty.store/",
  shippingMode: "quote",
  shippingFlat: "0",
  freeShippingFrom: "",
  paymentInstructions: "",
  depositEnabled: "false",
  depositPercent: "0",
  homepageHeroTitle: "مطبوعات تُقال بعناية",
  homepageHeroText:
    "بطاقات عمل، فلايرات، تغليف، بانرات وهدايا دعائية — صمّمها معنا واطبعها بجودة تليق بعلامتك.",
  announcement: "جودة · سرعة · ثقة",
  lowMarginPct: "10",
  orderPrefix: "MTB",
};

export function getDb(): DatabaseSync {
  if (globalDb.__matba3tyDb) return globalDb.__matba3tyDb;

  const databasePath = getDatabasePath();
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });

  const db = new DatabaseSync(databasePath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA);

  const versionRow = db.prepare("PRAGMA user_version").get() as
    | { user_version: number }
    | undefined;
  if (!versionRow || Number(versionRow.user_version) < 1) {
    db.exec("PRAGMA user_version = 1;");
  }

  const insertSetting = db.prepare(
    "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
  );
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run(key, value);
  }

  globalDb.__matba3tyDb = db;
  return db;
}

export function all<T>(sql: string, ...params: Param[]): T[] {
  return getDb()
    .prepare(sql)
    .all(...params) as T[];
}

export function get<T>(sql: string, ...params: Param[]): T | undefined {
  return getDb()
    .prepare(sql)
    .get(...params) as T | undefined;
}

export function run(
  sql: string,
  ...params: Param[]
): { changes: number; lastInsertRowid: number | bigint } {
  const result = getDb()
    .prepare(sql)
    .run(...params);
  return {
    changes: Number(result.changes),
    lastInsertRowid: result.lastInsertRowid,
  };
}

export function transaction<T>(fn: () => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const value = fn();
    db.exec("COMMIT");
    return value;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export const NOW_SQL = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";

export function nowIso(): string {
  return new Date().toISOString();
}
