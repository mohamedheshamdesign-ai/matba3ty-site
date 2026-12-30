import { z } from "zod";
import { dayPassed, shopDay } from "./books";
import { normalizePhone } from "./client";
import { sourceIds, sourceOfOrder, troubleKinds, troubleReasons, type CustomerSource } from "./customer-source";
import { reviewOnly } from "./prelaunch";
import type { Order, State } from "./storage";

// How the work itself runs: how long each step takes, what went out whole and
// on its day, where orders come from, and who is worth a message now. All of
// it is read from what staff already do on an order; nobody fills a form.

const keysOf = <T extends object>(value: T) => Object.keys(value) as [keyof T & string, ...(keyof T & string)[]];
const HOUR = 3_600_000, DAY = 86_400_000;
type Shop = Pick<State, "orders"> & Partial<Pick<State, "whatsappLeads" | "noMessages">>;
const counts = (order: Order) => !reviewOnly(order) && order.status !== "cancelled";
const reached = (order: Order, status: Order["status"]) => order.history?.findLast((item) => item.status === status)?.date;
export const samePhone = (value: string | undefined) => normalizePhone(value ?? "").replace(/\D/g, "");

/* ---------- What staff write on an order ---------- */
export const orderNotes = {
  cameFrom: z.enum(sourceIds).optional(),
  trouble: z.union([z.literal("none"), z.strictObject({ kind: z.enum(keysOf(troubleKinds)), reason: z.enum(keysOf(troubleReasons)) })]).optional(),
  followed: z.enum(["first", "again"]).optional(),
};
export function setTrouble(order: Order, value: NonNullable<z.infer<typeof orderNotes.trouble>>) {
  if (value === "none") delete order.trouble;
  else order.trouble = { ...value, at: new Date().toISOString() };
}
export const setFollowed = (order: Order, kind: FollowKind) => { order.followed = { ...order.followed, [kind]: new Date().toISOString() }; };

/* ---------- Time per step ---------- */
export const runSteps = {
  design: "من الطلب لوصول التصميم",
  proof: "من التصميم للمعاينة",
  approved: "من المعاينة لموافقة العميل",
  production: "من الموافقة لبداية الطباعة",
  delivered: "من الطباعة للتسليم",
} as const;
export type RunStep = keyof typeof runSteps;
const stepIds = keysOf(runSteps);

function moments(item: Order): (string | undefined)[] {
  return [
    item.steps?.lead ?? item.createdAt,
    item.steps?.design,
    // An order from before the first proof was dated has only its last one.
    item.steps?.proof ?? item.proof?.sentAt,
    item.proof?.approvedAt ?? reached(item, "approved"),
    reached(item, "production"),
    reached(item, "delivered"),
  ];
}
/** The step that took longest on average among those finished lately. */
export function slowestStep(orders: Order[], now = new Date(), days = 7) {
  const spent = new Map<RunStep, number[]>();
  for (const item of orders) {
    if (!counts(item)) continue;
    const at = moments(item).map((date) => date ? Date.parse(date) : NaN);
    stepIds.forEach((step, index) => {
      const took = at[index + 1] - at[index];
      // A step with a missing side is left out, never guessed.
      if (!(took >= 0) || at[index + 1] > now.getTime() || now.getTime() - at[index + 1] > days * DAY) return;
      spent.set(step, [...(spent.get(step) ?? []), took]);
    });
  }
  const [slowest] = [...spent].map(([step, times]) => ({ step, orders: times.length, hours: Math.round(times.reduce((sum, time) => sum + time, 0) / times.length / HOUR) }))
    .sort((a, b) => b.hours - a.hours);
  return slowest?.hours ? slowest : null;
}

/* ---------- Whole and on time, and where orders come from ---------- */
const readyDay = (item: Order) => {
  const date = reached(item, "ready") ?? reached(item, "delivered");
  return date && shopDay(date);
};
export const isLate = (item: Pick<Order, "history" | "status" | "job">, today = shopDay()) => {
  const due = item.job?.due;
  if (!due || item.status === "cancelled") return false;
  const ready = readyDay(item as Order);
  return ready ? ready > due : dayPassed(due, today);
};
const wentWell = (item: Order) => !item.trouble && !isLate(item);

function period(state: Shop, from: string, to: string) {
  const inside = (date: string | undefined) => !!date && shopDay(date) >= from && shopDay(date) <= to;
  const real = state.orders.filter(counts);
  const made = real.filter((item) => inside(item.createdAt));
  const handed = real.filter((item) => inside(reached(item, "delivered")));
  // Without a promised day nobody can say it was on time.
  const judged = handed.filter((item) => item.job?.due || item.trouble);
  const leads = new Map((state.whatsappLeads ?? []).map((lead) => [lead.id, lead]));
  const firstDay = new Map<string, string>();
  for (const item of real) {
    const phone = samePhone(item.customer?.phone), known = firstDay.get(phone);
    if (phone && (!known || item.createdAt < known)) firstDay.set(phone, item.createdAt);
  }
  const sources = new Map<CustomerSource | "", number>();
  let known = 0;
  for (const item of made) {
    const source = sourceOfOrder(item, item.leadId ? leads.get(item.leadId) : undefined);
    sources.set(source ?? "", (sources.get(source ?? "") ?? 0) + 1);
    const phone = samePhone(item.customer?.phone);
    if (source === "returning" || source === "referral" || (phone && firstDay.get(phone)! < item.createdAt)) known++;
  }
  return { orders: made.length, good: judged.filter(wentWell).length, judged: judged.length, noDay: handed.length - judged.length, known, sources };
}
const back = (days: number, now: Date) => shopDay(new Date(now.getTime() - days * DAY));

export function runNumbers(state: Shop, days: number, now = new Date()) {
  const current = period(state, back(days - 1, now), shopDay(now)), before = period(state, back(days * 2 - 1, now), back(days, now));
  const { sources: list, ...rest } = current, { sources: old, ...earlier } = before;
  return {
    ...rest, before: earlier, slowest: slowestStep(state.orders, now),
    sources: [...sourceIds, "" as const].flatMap((id) => {
      const orders = list.get(id) ?? 0, was = old.get(id) ?? 0;
      return orders || was ? [{ id, orders, before: was }] : [];
    }).sort((a, b) => Number(!a.id) - Number(!b.id) || b.orders - a.orders),
  };
}
export type RunNumbers = ReturnType<typeof runNumbers>;
/** A share of a few orders misleads, so fewer than this show as counts. */
export const ENOUGH_ORDERS = 10;

/* ---------- Who is worth a message now ---------- */
export type FollowKind = "first" | "again";
/** A customer nobody got to in this many days is let go quietly. */
const PATIENCE: Record<FollowKind, number> = { first: 7, again: 14 };

export function followUps(state: Shop, wait: { followAfterDays: number; followAgainDays: number }, now = new Date()) {
  const quiet = new Set((state.noMessages ?? []).map(samePhone));
  // One row for a customer, from the last order they received. Somebody who
  // has ordered since is still asked how it arrived, never to order again.
  const latest = new Map<string, Order>(), newest = new Map<string, string>();
  for (const item of state.orders) {
    const phone = samePhone(item.customer?.phone);
    if (!counts(item) || !phone || quiet.has(phone)) continue;
    if (item.createdAt > (newest.get(phone) ?? "")) newest.set(phone, item.createdAt);
    const got = item.status === "delivered" ? reached(item, "delivered") : undefined, known = latest.get(phone);
    if (got && (!known || got > reached(known, "delivered")!)) latest.set(phone, item);
  }
  const today = Date.parse(shopDay(now));
  return [...latest].flatMap(([phone, item]) => {
    const delivered = reached(item, "delivered")!;
    const passed = Math.round((today - Date.parse(shopDay(delivered))) / DAY);
    const due = (kind: FollowKind, after: number) => passed >= after && passed <= after + PATIENCE[kind] && !item.followed?.[kind];
    const kind = newest.get(phone) === item.createdAt && due("again", wait.followAgainDays) ? "again" : due("first", wait.followAfterDays) ? "first" : undefined;
    if (!kind) return [];
    return [{
      id: item.id, number: item.number, name: item.customer.name, phone: item.customer.phone, kind: kind as FollowKind, delivered,
      product: item.lines[0]?.productName ?? "", more: Math.max(0, item.lines.length - 1),
    }];
  }).sort((a, b) => a.kind.localeCompare(b.kind) * -1 || a.delivered.localeCompare(b.delivered)).slice(0, 50);
}
export type FollowUp = ReturnType<typeof followUps>[number];

/** The message staff send themselves. It promises nothing and quotes nothing. */
export const followMessage = ({ name, product, more, kind }: Pick<FollowUp, "name" | "product" | "more" | "kind">) => {
  const what = more ? "طلبك" : product ? `طلبك (${product})` : "طلبك";
  return kind === "first"
    ? `أهلًا ${name}، معاك مطبعتي. ${what} وصلك وكله تمام؟ لو فيه أي ملاحظة قولّنا.`
    : `أهلًا ${name}، معاك مطبعتي. عدّى فترة على ${what}. لو محتاج تطبع تاني أو عايز تغيّر حاجة، ابعتلنا هنا.`;
};
