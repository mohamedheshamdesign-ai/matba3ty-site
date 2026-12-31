import "server-only";
import { createHash } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import { isPublicAnalyticsPathname } from "@/lib/attribution";
import { cartSummary } from "@/lib/cart-summary";
import { site } from "@/lib/discoverability";
import { linePricesInput, priceLines } from "@/lib/line-prices";
import { offerProducts } from "@/lib/offer-products";
import { readState, type Order, type State } from "@/lib/storage";
import type { LineInput, ShopConfig } from "@/lib/schema";
import { isStaging } from "@/lib/staging";
import { clicksSchema } from "./clicks";
import { agreedKinds, answerFrom, cookieValue } from "./consent";
import type { SentEvent, TrackData } from "./events";
import { KEPT_EVENTS } from "./memory";
import { platforms } from "./platforms";
import { buildRequest, hashedPhone, maxAgeHours, sendOut, type Outgoing, type Visitor } from "./senders";
import { unlock } from "./secrets";
import { hasServer, kinds, publicTracking, readTracking, settingsFor, type PlatformId, type SaleMoment, type TrackEvent, type TrackingSettings } from "./settings";
import { TablesMissing, trackingStore, type EventRow, type NewEvent } from "./store";

/** What a browser adds to a request so the server can make its own copy. */
export const hintSchema = z.object({
  eventId: z.uuid(),
  clicks: clicksSchema.optional(),
  page: z.url().max(300).optional(),
  /** Which platforms' scripts really opened in this browser. */
  seen: z.record(z.string().max(20), z.enum(["ready", "blocked", "loading"])).optional(),
});
export type Hint = z.infer<typeof hintSchema>;
export const eventInput = hintSchema.extend({
  name: z.enum(["add_to_cart", "begin_checkout"]),
  productId: z.string().max(70).optional(),
  lines: linePricesInput.shape.lines.optional(),
  coupon: z.string().trim().max(30).optional(),
});

/** The visitor took the yes back. The numbers are random and known only to
 * their own browser. */
export const forgetInput = z.strictObject({ eventIds: z.array(z.uuid()).min(1).max(KEPT_EVENTS) });

const text = (value: string | null | undefined, shape: RegExp) => value && shape.test(value) ? value : undefined;
/** Reads the visitor from the request itself. Nothing here is asked for, and
 * nothing is read unless the visitor agreed. */
export function visitorOf(headers: Headers, hint: Pick<Hint, "clicks" | "page">, ga4Id?: string): Visitor {
  const cookies = headers.get("cookie");
  const session = ga4Id && /^GS\d\.\d\.(?:s)?(\d+)/.exec(cookieValue(cookies, `_ga_${ga4Id.slice(2)}`) ?? "")?.[1];
  const address = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  let page: string | undefined;
  // Only the path is taken from the browser, and only a public page's.
  try { const { pathname } = new URL(hint.page ?? ""); if (isPublicAnalyticsPathname(pathname)) page = site.origin + pathname; } catch { /* left out */ }
  const answer = answerFrom(cookies), only = kinds.find((kind) => kind === answer);
  const ads = only !== "visits";
  return JSON.parse(JSON.stringify({
    only, ip: text(address, /^[0-9a-f.:]{3,45}$/i), agent: headers.get("user-agent")?.slice(0, 500), page,
    ...(ads && {
      clicks: hint.clicks,
      fbp: text(cookieValue(cookies, "_fbp"), /^fb\.\d\.\d{10,16}\.\d{1,20}$/),
      fbc: text(cookieValue(cookies, "_fbc"), /^fb\.\d\.\d{10,16}\.[A-Za-z0-9_\-.]{8,500}$/),
      ttp: text(cookieValue(cookies, "_ttp"), /^[A-Za-z0-9_\-.]{8,100}$/),
      scid: text(cookieValue(cookies, "_scid"), /^[A-Za-z0-9_-]{8,100}$/),
    }),
    ga: only === "ads" ? undefined : { client: /^GA\d\.\d\.(\d+\.\d+)$/.exec(cookieValue(cookies, "_ga") ?? "")?.[1], session },
  })) as Visitor;
}

/** Meta and Snapchat hash the number without the plus, TikTok with it. */
const phoneHashes = (phone: string | undefined) => {
  const plain = hashedPhone(phone);
  return plain ? `${plain} ${hashedPhone(phone, true)}` : undefined;
};

/** The rows one event becomes: what each open browser says it did, and what
 * the server still has to send. */
export function rowsFor(settings: TrackingSettings, tokens: ReadonlySet<string>, out: Outgoing, options: { seen?: Hint["seen"]; serverOnly?: boolean } = {}): NewEvent[] {
  if (!settings.events[out.event.name]) return [];
  const open = publicTracking(settings), map = { sendPreliminary: out.sendPreliminary, labels: open.labels };
  return (Object.entries(open.platforms) as [PlatformId, string[]][]).flatMap(([id, ids]) => {
    if (!platforms[id].mapEvent(out.event, map)) return [];
    const base = { event_id: out.event.id, event: out.event.name, platform: id };
    const seen = options.seen?.[id];
    const browser: NewEvent[] = options.serverOnly || !seen || seen === "loading" ? [] : [{ ...base, account: "", channel: "browser",
      status: seen === "ready" ? "sent" : "failed", reason: seen === "ready" ? "" : "متصفح العميل منع أداة القياس." }];
    // Google Analytics joins no two copies, so the server sends it only what
    // no browser sends: the sale and its cancellation.
    const server: NewEvent[] = !hasServer(id) || (id === "ga4" && !options.serverOnly) ? [] : ids.filter((account) => tokens.has(`${id}:${account}`)).map((account) => {
      const possible = buildRequest(id, account, "x", out);
      return { ...base, account, channel: "server" as const, status: possible ? "queued" as const : "skipped" as const,
        payload: possible ? out : null, reason: possible ? "" : "مفيش زيارة مقاسة لجوجل مربوطة بالطلب." };
    });
    return [...browser, ...server];
  });
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const MAX_TRIES = 5;
/** Minutes until the next try, growing each time. */
const pause = (tries: number) => [0, 0, 1, 10, 60][tries] ?? 60;

async function sendRow(row: EventRow, tokens: Map<string, string>, settings: TrackingSettings): Promise<boolean> {
  const store = trackingStore();
  // Held for two minutes: if this server stops half way, another picks it up.
  if (!(await store.claim(row, new Date(Date.now() + 120_000).toISOString()))) return true;
  const platform = row.platform, tries = row.attempts + 1;
  const give = async (status: "failed" | "skipped", reason: string) => { await store.finish(row.id, { status, reason: reason.slice(0, 300), payload: null }); return true; };
  if (!hasServer(platform as PlatformId)) return give("failed", "منصة مش معروفة.");
  // What waited may no longer be wanted: the owner may have closed it since.
  if (!publicTracking(settings).platforms[platform as PlatformId]?.includes(row.account)) return give("skipped", "المنصة اتقفلت قبل ما الحدث يتبعت.");
  if (!row.payload) return give("failed", "بيانات الحدث اتمسحت بعد 7 أيام.");
  const id = platform as keyof typeof maxAgeHours, token = tokens.get(`${id}:${row.account}`);
  if (!token) return give("failed", "التوكن مش موجود أو مش بيفتح. حطه تاني.");
  const out = row.payload as Outgoing;
  if (Date.now() / 1000 - out.at > maxAgeHours[id] * 3600) return give("failed", "الحدث قديم والمنصة مش بتقبله.");
  const request = buildRequest(id, row.account, token, out);
  if (!request) return give("skipped", "المنصة ملهاش الحدث ده.");
  const answer = await sendOut(id, request, token);
  if (answer.ok) { await store.finish(row.id, { status: "sent", reason: answer.note ?? "", payload: null }); return true; }
  if (!answer.retry) {
    // Kept, so «جرّب تاني» works once the owner fixed what was wrong.
    await store.finish(row.id, { status: "failed", reason: answer.reason });
    return true;
  }
  const last = tries >= MAX_TRIES;
  await store.finish(row.id, { status: last ? "failed" : "queued", reason: answer.reason, next_at: new Date(Date.now() + pause(tries) * 60_000).toISOString() });
  return last;
}

let tidied = 0;
/** Old rows go once an hour at most, from any of the ways in. */
export const tidy = (now = Date.now()) => quietly(async () => {
  if (now - tidied < 3_600_000) return;
  tidied = now;
  await trackingStore().clean(new Date(now));
});

async function openTokens() {
  const rows = await trackingStore().secrets(), tokens = new Map<string, string>();
  for (const row of rows) {
    const token = unlock(row.cipher, `${row.platform}:${row.account}`);
    if (token) tokens.set(`${row.platform}:${row.account}`, token);
  }
  return tokens;
}

/** Tracking may never disturb the shop: whatever goes wrong stops here. Only
 * the kind of problem is written to the server's log. */
async function quietly(work: () => Promise<unknown>) {
  try { await work(); } catch (error) {
    if (!(error instanceof TablesMissing)) console.error(`[tracking] ${error instanceof Error ? error.name : "failed"}`);
  }
}

/** Runs once the answer is on its way, so nobody waits for a platform. If
 * that is not possible, the shop's own work still goes through. */
export function afterReply(work: () => Promise<unknown>) {
  try { after(work); } catch { void quietly(work); }
}

/** Sends what is waiting, whoever left it. */
export async function sendDue() {
  const settings = readTracking((await readState()).tracking), store = trackingStore();
  const rows = await store.due(new Date().toISOString());
  if (!rows.length) return;
  const tokens = await openTokens();
  await Promise.all(rows.map((row) => sendRow(row, tokens, settings)));
}
/** The same, from a visit: a sale on a quiet day does not wait for the next. */
export const sendWaiting = (settings: TrackingSettings) => quietly(async () => {
  if (Object.keys(publicTracking(settings).platforms).some((id) => hasServer(id as PlatformId))) await sendDue();
});
export const forgetVisitor = (eventIds: string[]) => quietly(() => trackingStore().forget(eventIds));
async function deliver(settings: TrackingSettings, out: Outgoing, options: Parameters<typeof rowsFor>[3]) {
  const tokens = await openTokens();
  const added = await trackingStore().add(rowsFor(settings, new Set(tokens.keys()), out, options));
  const queued = added.filter((row) => row.status === "queued");
  const settled = await Promise.all(queued.map((row) => sendRow(row, tokens, settings)));
  // One quick second try for a passing hiccup; the rest wait their turn.
  if (settled.includes(false)) await wait(1_500);
  await sendDue();
}

/** The figures an event carries, worked out by the shop and not the browser. */
export function dataFor(config: ShopConfig, input: { productId?: string; lines?: z.infer<typeof linePricesInput>["lines"]; coupon?: string }): TrackData {
  if (input.lines?.length) {
    const lines = priceLines(config, input.lines).filter((line) => line.status === "priced");
    const summary = cartSummary(config, lines.map((line) => line.price), { coupon: input.coupon });
    const products = new Map(input.lines.map((line) => [line.key, (line.line as Partial<LineInput> | null)?.productId]));
    return {
      items: lines.map((line) => ({ id: products.get(line.key) ?? "", name: line.name ?? undefined, quantity: 1 })).filter((item) => item.id),
      value: Number(summary.total) || undefined, preliminary: lines.some((line) => line.preliminary) || undefined,
    };
  }
  const product = [...offerProducts(config), ...config.products].find((item) => item.id === input.productId && (item.active || item.inquiries));
  return product ? { items: [{ id: product.id, name: product.name, quantity: 1 }] } : {};
}

/** Only the public shop measures, only visitors who agreed, and only for what
 * they agreed to. */
export function measured(state: Pick<State, "tracking">, headers: Headers): TrackingSettings | null {
  const saved = readTracking(state.tracking), settings = settingsFor(saved, agreedKinds(saved.consent.mode, headers.get("cookie")));
  return !isStaging() && Object.keys(publicTracking(settings).platforms).length ? settings : null;
}

export async function reportEvent(headers: Headers, raw: z.infer<typeof eventInput>) {
  await quietly(async () => {
    const state = await readState(), settings = measured(state, headers);
    const data = settings && dataFor(state.config, raw);
    // Nothing the shop sells is in it, so nobody pressed a button of ours.
    if (!settings || !data?.items?.length) return;
    const event: SentEvent = { name: raw.name, id: raw.eventId, data };
    await deliver(settings, { event, at: Math.floor(Date.now() / 1000), sendPreliminary: settings.sendPreliminaryValue,
      visitor: visitorOf(headers, raw, settings.platforms.ga4.ids[0]) }, { seen: raw.seen });
  });
}

type Attribution = { visitor: Visitor };
type Pressed = { id: string; origin: string; shownPrice?: string; preliminaryPrice?: boolean; customerPhone?: string };
const keepVisitor = (settings: TrackingSettings, code: string, eventId: string, visitor: Visitor) => quietly(async () => {
  const now = Date.now();
  await trackingStore().saveAttribution({ code, event_id: eventId, details: { visitor } satisfies Attribution, created_at: new Date(now).toISOString(),
    expires_at: new Date(now + settings.consent.keepDays * 86_400_000).toISOString() });
  await tidy();
});
/** One WhatsApp press: the ad numbers are kept beside its code, because a
 * question often becomes an order the team writes down. An order (never a
 * question) is reported as a lead, and only it carries the phone. */
export async function reportLead(headers: Headers, hint: Hint, lead: Pressed, order: { lines?: z.infer<typeof linePricesInput>["lines"]; productId?: string } | null) {
  await quietly(async () => {
    const state = await readState(), settings = measured(state, headers);
    if (!settings) return;
    const visitor = visitorOf(headers, hint, settings.platforms.ga4.ids[0]);
    await keepVisitor(settings, lead.id, hint.eventId, visitor);
    const data: TrackData = order ? {
      items: dataFor(state.config, order).items, value: Number(lead.shownPrice) || undefined, preliminary: Boolean(lead.preliminaryPrice) || undefined, source: lead.origin,
    } : { source: lead.origin };
    await deliver(settings, { event: { name: order ? "lead" : "contact", id: hint.eventId, data }, at: Math.floor(Date.now() / 1000),
      visitor, phone: order ? phoneHashes(lead.customerPhone) : undefined, sendPreliminary: settings.sendPreliminaryValue }, { seen: hint.seen });
  });
}

/** A quote request that was saved. The visitor is kept beside it, so an order
 * made from it can still be matched to its ad. */
export async function reportQuote(headers: Headers, hint: Hint, quote: { number: string; phone: string; items: { product: string }[] }) {
  await quietly(async () => {
    const state = await readState(), settings = measured(state, headers);
    if (!settings) return;
    const visitor = visitorOf(headers, hint, settings.platforms.ga4.ids[0]);
    await keepVisitor(settings, quote.number, hint.eventId, visitor);
    const known = new Set(state.config.products.map((product) => product.id));
    await deliver(settings, { event: { name: "quote_request", id: hint.eventId, data: { items: quote.items.filter((item) => known.has(item.product)).map((item) => ({ id: item.product, quantity: 1 })) } },
      at: Math.floor(Date.now() / 1000), visitor, phone: phoneHashes(quote.phone), sendPreliminary: settings.sendPreliminaryValue }, { seen: hint.seen });
  });
}

/** Whether this order has reached the moment the owner calls a sale (D5). */
export function saleReached(order: Pick<Order, "status" | "history" | "salesAgent">, moment: SaleMoment): boolean {
  const been = new Set([order.status, ...order.history.map((step) => step.status)]);
  if (moment === "delivered") return been.has("delivered");
  if (moment === "production") return ["production", "ready", "shipped", "delivered"].some((step) => been.has(step as Order["status"]));
  // Written down by the team, or a customer's own request the team moved on.
  return Boolean(order.salesAgent) || [...been].some((step) => step !== "new" && step !== "cancelled");
}
/** One number per order, so a refresh, a bounce or a retry is the same event. */
export const saleId = (number: string, kind: "purchase" | "refund") =>
  `${kind}-${createHash("sha256").update(number).digest("hex").slice(0, 32)}`;

export async function reportSale(find: { id?: string; number?: string }) {
  await tidy();
  await quietly(async () => {
    const state = await readState(), settings = readTracking(state.tracking);
    const order = state.orders.find((item) => find.id ? item.id === find.id : item.number === find.number);
    if (!order || isStaging() || !Object.keys(publicTracking(settings).platforms).length) return;
    const store = trackingStore(), quote = order.sourceQuote?.number;
    const lead = state.whatsappLeads?.find((item) => item.orderNumber === order.number || (order.leadId && item.id === order.leadId) || (quote && item.quoteNumber === quote));
    const kept = (lead && await store.attribution(lead.id)) || (quote && await store.attribution(quote)) || null;
    const cancelled = order.status === "cancelled";
    // A sale cancelled before it was one is neither a sale nor a refund.
    if (cancelled ? !(await store.known(saleId(order.number, "purchase"))) : !saleReached(order, settings.saleMoment)) return;
    const name: TrackEvent = cancelled ? "refund" : "purchase", id = saleId(order.number, name);
    const data: TrackData = {
      items: order.lines.flatMap((line) => line.input.productId ? [{ id: line.input.productId, name: line.productName, quantity: 1 }] : []),
      value: Number(order.total), shipping: Number(order.shipping) || undefined, orderNumber: id.slice(-16),
    };
    if (!kept) {
      const open = Object.keys(publicTracking(settings).platforms).filter((platform) => hasServer(platform as PlatformId));
      await store.add(open.map((platform) => ({ event_id: id, event: name, platform, account: "", channel: "server", status: "skipped",
        reason: lead || quote ? "العميل ما وافقش على القياس، أو مدة الحفظ خلصت." : "الطلب مش جاي من زيارة للموقع." })));
      return;
    }
    const { visitor } = kept.details as Attribution;
    await deliver(settingsFor(settings, visitor.only ? [visitor.only] : kinds), { event: { name, id, data }, at: Math.floor(Date.now() / 1000), visitor, phone: phoneHashes(order.customer.phone), sendPreliminary: true }, { serverOnly: true });
  });
}
