import "server-only";
import { z } from "zod";
import { shopDay } from "./books";
import { runNumbers } from "./order-run";
import { reviewOnly } from "./prelaunch";
import { isDemo, supabase, type State } from "./storage";

// Visits and opened products as daily totals, and nothing about who came:
// no address, device, cookie or page trail is kept. They live in a small
// table of their own, never in the shop document.

export type CountRow = { day: string; kind: "visit" | "product"; product: string; hits: number };
export const momentInput = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("visit") }),
  z.strictObject({ kind: z.literal("product"), product: z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/) }),
]);

const demoRows = Symbol.for("matba3ty.demo.counts");
const demo = () => {
  const host = globalThis as typeof globalThis & { [demoRows]?: CountRow[] };
  return host[demoRows] ??= [];
};
const missing = (code: string | undefined) => ["42P01", "42883", "PGRST202", "PGRST205"].includes(code ?? "");
/** Search engines, link previews and monitors are not visitors. */
export const isMachine = (agent: string | null) => !agent || /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|facebookexternalhit|whatsapp\/|curl|python|node/i.test(agent);

export async function countMoment(input: z.infer<typeof momentInput>) {
  const product = input.kind === "product" ? input.product : "";
  if (isDemo()) {
    const rows = demo(), day = shopDay();
    const row = rows.find((item) => item.day === day && item.kind === input.kind && item.product === product);
    if (row) row.hits++; else if (rows.length < 5000) rows.push({ day, kind: input.kind, product, hits: 1 });
    return;
  }
  const { error } = await supabase().rpc("count_shop_moment", { moment_kind: input.kind, moment_product: product });
  if (error && !missing(error.code)) console.error("[counts]", error.code ?? "failed");
}

/** The days' totals, or null while the table is not in the database yet. */
async function countsSince(day: string): Promise<CountRow[] | null> {
  if (isDemo()) return demo().filter((row) => row.day >= day);
  const rows: CountRow[] = [];
  for (let from = 0; from < 20_000; from += 1000) {
    const { data, error } = await supabase().from("shop_counts").select("day,kind,product,hits").gte("day", day)
      .order("day").order("kind").order("product").range(from, from + 999);
    if (error) { if (missing(error.code)) return null; throw new Error(`counts ${error.code ?? "failed"}`); }
    rows.push(...data as CountRow[]);
    if (data.length < 1000) break;
  }
  return rows;
}

/** A share of a handful of visits says nothing, so it waits for this many. */
export const ENOUGH_VISITS = 100;
const daysBack = (days: number, now: Date) => shopDay(new Date(now.getTime() - days * 86_400_000));

type Kept = Pick<State, "orders" | "config"> & Partial<Pick<State, "quotations" | "whatsappLeads">>;
export function overviewNumbers(state: Kept, counts: CountRow[] | null, days: number, now = new Date()) {
  const from = daysBack(days - 1, now);
  const inside = (moment: string, since = from) => shopDay(moment) >= since;
  const leads = state.whatsappLeads ?? [];
  const rows = counts?.filter((row) => row.day >= from);
  const sum = (kind: CountRow["kind"]) => rows ? rows.filter((row) => row.kind === kind).reduce((total, row) => total + row.hits, 0) : null;
  const visits = sum("visit");
  const start = rows?.length ? rows.reduce((first, row) => row.day < first ? row.day : first, rows[0].day) : undefined;
  // Counting may have begun inside the period: only requests since then are
  // held against its visits.
  const since = start ? leads.filter((lead) => inside(lead.createdAt, start)).length : 0;
  const bySlug = new Map(state.config.products.map((product) => [product.slug, product]));
  const views = new Map<string, number>();
  for (const row of rows ?? []) if (row.kind === "product" && bySlug.has(row.product)) views.set(row.product, (views.get(row.product) ?? 0) + row.hits);
  return {
    days, from, visits, views: sum("product"), countedFrom: start && start > from ? start : undefined,
    leads: leads.filter((lead) => inside(lead.createdAt)).length,
    quotes: (state.quotations ?? []).filter((quote) => inside(quote.createdAt)).length,
    orders: state.orders.filter((order) => !reviewOnly(order) && order.status !== "cancelled" && inside(order.createdAt)).length,
    /** Requests for every hundred visits. Null while visits are too few. */
    conversion: visits !== null && visits >= ENOUGH_VISITS ? Math.round(since / visits * 1000) / 10 : null,
    run: runNumbers(state, days, now),
    products: [...views].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([slug, hits]) => ({ id: bySlug.get(slug)!.id, name: bySlug.get(slug)!.name, hits })),
  };
}
export type OverviewNumbers = ReturnType<typeof overviewNumbers>;
export const readOverview = async (state: Kept, days: number) => overviewNumbers(state, await countsSince(daysBack(days - 1, new Date())), days);
