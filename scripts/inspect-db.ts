/**
 * Read-only database inspection. Opens the database with `readOnly` so it can
 * never mutate data, then prints row counts and key settings.
 *
 * Usage: npm.cmd run db:inspect
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

function resolveDatabasePath(): string {
  const configured = process.env.DATABASE_PATH?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), "var", "matba3ty.db");
}

const TABLES = [
  "settings",
  "categories",
  "products",
  "pricing_rules",
  "papers",
  "paper_prices",
  "machines",
  "finishing_ops",
  "price_tables",
  "rounding_policies",
  "orders",
  "order_items",
  "order_status_history",
  "payments",
  "quote_requests",
  "attachments",
  "users",
  "sessions",
  "audit_log",
] as const;

function main(): void {
  const databasePath = resolveDatabasePath();
  if (!fs.existsSync(databasePath)) {
    console.log(`Database file not found: ${databasePath}`);
    process.exitCode = 1;
    return;
  }

  const db = new DatabaseSync(databasePath, { readOnly: true });
  try {
    const version = db.prepare("PRAGMA user_version").get() as
      | { user_version: number }
      | undefined;
    console.log(`Database: ${databasePath}`);
    console.log(`Schema version: ${version?.user_version ?? 0}`);
    console.log("");

    const existing = new Set(
      (
        db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all() as { name: string }[]
      ).map((row) => row.name),
    );

    console.log("Table".padEnd(22) + "Rows");
    console.log("-".repeat(30));
    for (const table of TABLES) {
      if (!existing.has(table)) {
        console.log(`${table.padEnd(22)}(missing)`);
        continue;
      }
      const row = db
        .prepare(`SELECT COUNT(*) AS c FROM "${table}"`)
        .get() as { c: number };
      console.log(`${table.padEnd(22)}${row.c}`);
    }

    if (existing.has("products")) {
      console.log("");
      console.log("Products (slug | pricing_mode | active | rule):");
      const rows = db
        .prepare(
          `SELECT slug, pricing_mode, active, pricing_rule_id
           FROM products ORDER BY sort_order, slug`,
        )
        .all() as {
        slug: string;
        pricing_mode: string;
        active: number;
        pricing_rule_id: string | null;
      }[];
      for (const row of rows) {
        console.log(
          `  ${row.slug} | ${row.pricing_mode} | active=${row.active} | rule=${row.pricing_rule_id ?? "-"}`,
        );
      }
    }

    if (existing.has("settings")) {
      console.log("");
      console.log("Business-critical settings:");
      const keys = [
        "phone",
        "whatsapp",
        "email",
        "address",
        "shippingMode",
        "shippingFlat",
        "freeShippingFrom",
        "paymentInstructions",
        "depositEnabled",
        "depositPercent",
      ];
      for (const key of keys) {
        const row = db
          .prepare("SELECT value FROM settings WHERE key = ?")
          .get(key) as { value: string } | undefined;
        const value = row?.value ?? "";
        console.log(`  ${key} = ${value === "" ? "(empty)" : JSON.stringify(value)}`);
      }
    }

    if (existing.has("users")) {
      console.log("");
      const users = db
        .prepare("SELECT COUNT(*) AS c FROM users WHERE active = 1")
        .get() as { c: number };
      console.log(`Active admin/staff accounts: ${users.c}`);
    }
  } finally {
    db.close();
  }
}

main();
