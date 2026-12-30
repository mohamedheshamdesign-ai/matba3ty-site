import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, expect, test, vi } from "vitest";
const db = vi.hoisted(() => ({ demo: false, code: "", rows: [] as object[], calls: [] as unknown[], jar: new Map<string, string>(), limited: 0 }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ has: (name: string) => db.jar.has(name) }), headers: async () => new Headers() }));
vi.mock("../src/lib/security", async (original) => ({ ...await original<object>(), guardOrigin: async () => undefined, rateLimit: async () => { db.limited++; } }));
vi.mock("../src/lib/storage", async (original) => ({ ...await original<object>(), isDemo: () => db.demo, readState: async () => ({ config: (await import("../src/lib/seed")).demoConfig }), supabase: () => {
  const page = { data: db.code ? null : db.rows, error: db.code ? { code: db.code } : null };
  const query = { select: () => query, gte: () => query, order: () => query, range: async () => page };
  return { rpc: async (...call: unknown[]) => { db.calls.push(call); return { error: db.code ? { code: db.code } : null }; }, from: () => query };
} }));
import { POST } from "../src/app/api/v1/count/route";
import { countMoment, isMachine, overviewNumbers, readOverview, type CountRow } from "../src/lib/shop-counts";
import { demoConfig } from "../src/lib/seed";

const now = new Date("2026-12-30T12:00:00Z");
const phone = "Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile";
const send = (body: unknown, agent = phone) => POST(new Request("http://x.test/api/v1/count", { method: "POST", headers: { "user-agent": agent }, body: JSON.stringify(body) }));
const slug = demoConfig.products[0].slug;
const state = (extra = {}) => ({ config: demoConfig, orders: [], quotations: [], whatsappLeads: [], ...extra }) as never;
const row = (day: string, hits: number, product = ""): CountRow => ({ day, kind: product ? "product" : "visit", product, hits });
beforeEach(() => { Object.assign(db, { demo: false, code: "", rows: [], calls: [], limited: 0 }); db.jar.clear(); });

test("a visit and a product page add one, with nothing about who came", async () => {
  expect((await send({ kind: "visit" })).status).toBe(204);
  expect((await send({ kind: "product", product: slug })).status).toBe(204);
  expect(db.calls).toEqual([["count_shop_moment", { moment_kind: "visit", moment_product: "" }], ["count_shop_moment", { moment_kind: "product", moment_product: slug }]]);
  expect((await send({ kind: "product", product: "../x" })).status).toBe(400);
  expect((await send({ kind: "visit", phone: "01000000000" })).status).toBe(400);
  expect(db.calls).toHaveLength(2);
});
test("a name that is not one of the shop's products writes nothing", async () => {
  expect((await send({ kind: "product", product: "made-up-name" })).status).toBe(204);
  expect(db.calls).toEqual([]);
});
test("the team and machines are not counted", async () => {
  for (const agent of ["Googlebot/2.1", "WhatsApp/2.23", "facebookexternalhit/1.1", "HeadlessChrome/140"]) await send({ kind: "visit" }, agent);
  expect(isMachine(null)).toBe(true);
  db.jar.set("mt_access", "x");
  expect((await send({ kind: "visit" })).status).toBe(204);
  expect(db.calls).toEqual([]);
});
test("without the table the shop goes on and the numbers say so", async () => {
  for (const code of ["PGRST202", "42P01"]) { db.code = code; await expect(countMoment({ kind: "visit" })).resolves.toBeUndefined(); }
  db.code = "PGRST205";
  expect(await readOverview(state(), 30)).toMatchObject({ visits: null, views: null, conversion: null, leads: 0 });
  db.code = "57014";
  await expect(readOverview(state(), 30)).rejects.toThrow("counts 57014");
});
test("a share is only given over enough visits, and only for the days that were counted", () => {
  const lead = (createdAt: string) => ({ createdAt });
  const leads = [lead("2026-12-29T10:00:00Z"), lead("2026-12-28T10:00:00Z"), lead("2026-12-10T10:00:00Z"), lead("2026-10-01T10:00:00Z")];
  const few = overviewNumbers(state({ whatsappLeads: leads }), [row("2026-12-28", 99)], 30, now);
  expect(few).toMatchObject({ visits: 99, conversion: null, leads: 3, countedFrom: "2026-12-28" });
  const enough = overviewNumbers(state({ whatsappLeads: leads }), [row("2026-12-28", 100), row("2026-12-29", 100), row("2026-10-01", 900), row("2026-12-29", 7, slug), row("2026-12-29", 50, "made-up")], 30, now);
  expect(enough).toMatchObject({ visits: 200, conversion: 1, views: 57 });
  expect(enough.products).toEqual([{ id: demoConfig.products[0].id, name: demoConfig.products[0].name, hits: 7 }]);
});
test("cancelled and review-only orders are not results", () => {
  const order = (extra: object) => ({ createdAt: "2026-12-29T10:00:00Z", status: "new", ...extra });
  expect(overviewNumbers(state({ orders: [order({}), order({ status: "cancelled" }), order({ prelaunch: true })] }), null, 7, now).orders).toBe(1);
});
test("the database file adds only its own table and keeps it closed to the public", () => {
  const sql = readFileSync("supabase/by-hand/202612300001_shop_counts.sql", "utf8");
  expect(sql).toMatch(/enable row level security/);
  expect(sql).toMatch(/revoke all on public\.shop_counts from public, anon, authenticated/);
  expect(sql).toMatch(/revoke all on function public\.count_shop_moment\(text, text\) from public, anon, authenticated/);
  expect(sql.replace(/^--.*$/gm, "")).not.toMatch(/\b(drop|truncate|delete from|alter table public\.(?!shop_counts))/i);
});
test("the database file runs twice, adds up, and keeps the public out", async () => {
  const sql = readFileSync("supabase/by-hand/202612300001_shop_counts.sql", "utf8"), base = new PGlite();
  try {
    await base.exec("create role anon; create role authenticated; create role service_role bypassrls;");
    await base.exec(sql); await base.exec(sql);
    await base.exec("set role service_role");
    for (const args of ["'visit'", "'visit', ''", "'product', 'cards'", "'other', 'x'"]) await base.exec(`select count_shop_moment(${args})`);
    expect((await base.query("select kind, product, hits from shop_counts order by kind")).rows).toEqual([{ kind: "product", product: "cards", hits: 1 }, { kind: "visit", product: "", hits: 2 }]);
    // A full day takes no new names, and visits still count.
    await base.exec("reset role; delete from shop_counts; insert into shop_counts select (now() at time zone 'Africa/Cairo')::date, 'product', 'p' || n, 1 from generate_series(1, 400) n; set role service_role");
    await base.exec("select count_shop_moment('product', 'one-more'); select count_shop_moment('visit')");
    expect((await base.query("select product, hits from shop_counts where product in ('one-more', '')")).rows).toEqual([{ product: "", hits: 1 }]);
    for (const role of ["anon", "authenticated"]) {
      await base.exec(`reset role; set role ${role}`);
      await expect(base.query("select * from shop_counts")).rejects.toThrow(/permission denied/);
      await expect(base.query("select count_shop_moment('visit')")).rejects.toThrow(/permission denied/);
    }
  } finally { await base.close(); }
}, 30_000);
