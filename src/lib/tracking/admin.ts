import "server-only";
import { createHash, randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import { z } from "zod";
import { feedReasons, productFeed } from "@/lib/product-feeds";
import { isShown } from "@/lib/product-visibility";
import type { Permission, Staff } from "@/lib/schema";
import { currentStaff, HttpError } from "@/lib/security";
import { audit, mutate, readState, type State } from "@/lib/storage";
import { reviewOnly } from "@/lib/prelaunch";
import { sourceOf } from "./campaigns";
import { buildRequest, reasonFor, sendOut, type Outgoing } from "./senders";
import { lock, secretsKey, unlock } from "./secrets";
import { cleanId, idPatterns, platformIds, readTracking, serverPlatforms, trackingSchema, type PlatformId, type ServerPlatform, type TrackingSettings } from "./settings";
import { TablesMissing, trackingStore, type EventRow, type SecretRow } from "./store";
import { saleReached, sendDue, tidy, visitorOf } from "./server";

const need: Permission = "marketing";
export const settingsVersion = (state: Pick<State, "tracking">) =>
  createHash("sha256").update(JSON.stringify(readTracking(state.tracking))).digest("hex");

export type TrackingLog = Omit<EventRow, "payload">;
export type PlatformState = { last?: string; problem?: string };

/** What the last events say about each platform. A visitor who blocks ads is
 * not a fault of the shop, so it never reads as one. */
export function platformStates(log: TrackingLog[]): Partial<Record<PlatformId, PlatformState>> {
  return Object.fromEntries(platformIds.flatMap((id) => {
    const rows = log.filter((row) => row.platform === id && row.status !== "skipped");
    if (!rows.length) return [];
    const server = rows.filter((row) => row.channel === "server" && row.status !== "sending");
    const newest = server[0];
    const last = rows.find((row) => row.status === "sent")?.created_at;
    return [[id, { last, problem: newest && newest.status !== "sent" && newest.reason ? newest.reason : undefined }]];
  }));
}

/** The quote form writes where the visitor came from under its first line. */
const quoteSource = (notes: string) => {
  const [source, medium, campaign] = /\nالمصدر: ([^\n]+)$/.exec(notes)?.[1].split("/") ?? [];
  return source ? { source: [`utm_source=${source}`, medium && `utm_medium=${medium}`, campaign && `utm_campaign=${campaign}`].filter(Boolean).join(" · ") } : {};
};
/** Where requests came from, and what became of them. */
export function campaignTable(state: Pick<State, "whatsappLeads" | "orders" | "quotations">, moment: TrackingSettings["saleMoment"]) {
  const table = new Map<string, { source: string; leads: number; orders: number; sales: Decimal }>();
  const kept = state.orders.filter((order) => !reviewOnly(order));
  const orders = new Map(kept.map((order) => [order.number, order]));
  const byQuote = new Map(kept.flatMap((order) => order.sourceQuote ? [[order.sourceQuote.number, order] as const] : []));
  const leads = state.whatsappLeads ?? [], asked = new Set(leads.map((lead) => lead.quoteNumber));
  // A request counted through its WhatsApp message is not counted again.
  const forms = (state.quotations ?? []).filter((quote) => !asked.has(quote.number))
    .map((quote) => ({ ...quoteSource(quote.items[0]?.notes ?? ""), orderNumber: undefined, quoteNumber: quote.number }));
  for (const lead of [...leads, ...forms]) {
    const source = sourceOf(lead), row = table.get(source) ?? { source, leads: 0, orders: 0, sales: new Decimal(0) };
    row.leads += 1;
    const order = lead.orderNumber ? orders.get(lead.orderNumber) : lead.quoteNumber ? byQuote.get(lead.quoteNumber) : undefined;
    if (order && order.status !== "cancelled") {
      row.orders += 1;
      if (saleReached(order, moment)) row.sales = row.sales.plus(order.total);
    }
    table.set(source, row);
  }
  return [...table.values()].map((row) => ({ ...row, sales: row.sales.toString() })).sort((a, b) => b.leads - a.leads).slice(0, 50);
}

export async function trackingAdmin(actor: Staff) {
  const state = await readState(), person = currentStaff(state.staff, actor, need, state.authChanges), store = trackingStore();
  const settings = readTracking(state.tracking);
  await tidy();
  let log: TrackingLog[] = [], secrets: SecretRow[] = [], tablesReady = true;
  try { [log, secrets] = await Promise.all([store.recent(200), store.secrets()]); }
  catch (error) { if (error instanceof TablesMissing) tablesReady = false; else throw error; }
  const { items, left } = productFeed(state.config);
  return {
    settings, version: settingsVersion(state), owner: person.role === "owner", keyReady: Boolean(secretsKey()), tablesReady, log,
    states: platformStates(log),
    // A token leaves this file only as «saved», its last letters and its day.
    secrets: secrets.map((row) => ({ platform: row.platform, account: row.account, last4: row.last4, updatedAt: row.updated_at,
      opens: unlock(row.cipher, `${row.platform}:${row.account}`) !== null })),
    feed: { included: items.length, left: left.map(({ id, name, reason }) => ({ id, name, reason: feedReasons[reason] })) },
    campaigns: campaignTable(state, settings.saleMoment),
    products: state.config.products.filter(isShown)
      .map(({ slug, name }) => ({ slug, name })),
  };
}
export type TrackingAdminData = Awaited<ReturnType<typeof trackingAdmin>>;

/** Which parts changed, in names only: the activity log holds no values. */
const changedParts = (before: TrackingSettings, after: TrackingSettings) => [
  ...platformIds.filter((id) => JSON.stringify(before.platforms[id]) !== JSON.stringify(after.platforms[id])),
  ...(Object.keys(after) as (keyof TrackingSettings)[]).filter((key) => key !== "platforms" && JSON.stringify(before[key]) !== JSON.stringify(after[key])),
];
export async function saveTracking(actor: Staff, raw: unknown) {
  const input = z.strictObject({ settings: z.unknown(), version: z.string().length(64) }).parse(raw);
  const sent = input.settings as { platforms?: Record<string, { ids?: unknown[] }> };
  for (const id of platformIds) {
    const entry = sent?.platforms?.[id];
    if (Array.isArray(entry?.ids)) entry.ids = entry.ids.map((value) => cleanId(id, String(value))).filter(Boolean);
  }
  const next = trackingSchema.parse(sent);
  return mutate((state) => {
    const person = currentStaff(state.staff, actor, need, state.authChanges);
    if (settingsVersion(state) !== input.version) throw new HttpError(409, "حد تاني غيّر الإعدادات دي قبلك. جبنا آخر نسخة، فراجعها وعدّل تاني.");
    const before = readTracking(state.tracking), changed = changedParts(before, next);
    // A container runs whatever code is written inside it, Clarity records
    // the visitor's screen, and the way of asking is a legal choice: all stay
    // with the owner.
    if (before.route !== next.route || before.consent.mode !== next.consent.mode || changed.includes("gtm") || changed.includes("clarity"))
      ownerOnly(person, "ده بيغيّره صاحب المطبعة بس: GTM وClarity، وطريقة الربط، وطريقة سؤال الزائر.");
    if (changed.length) {
      state.tracking = next;
      audit(state, person.name, "tracking.settings.updated", changed.join(", "));
    }
    return { settings: next, version: settingsVersion(state) };
  });
}

const target = { platform: z.enum(serverPlatforms), account: z.string().max(60) };
const known = <T extends { platform: ServerPlatform; account: string }>(input: T): T => {
  const account = cleanId(input.platform, input.account);
  if (!idPatterns[input.platform].test(account)) throw new HttpError(400, "احفظ رقم المنصة الأول، وبعده التوكن.");
  return { ...input, account };
};
function ownerOnly(person: Staff, reason = "التوكن بيغيّره صاحب المطبعة بس.") {
  if (person.role !== "owner") throw new HttpError(403, reason);
}
/** Asks who it is, changes the token, and only then writes it down: a line in
 * the activity log always means it happened. */
async function changeToken(actor: Staff, action: string, platform: ServerPlatform, work: () => Promise<void>) {
  const state = await readState();
  ownerOnly(currentStaff(state.staff, actor, need, state.authChanges));
  await work().catch(noTables);
  await mutate((now) => { audit(now, currentStaff(now.staff, actor, need, now.authChanges).name, action, platform); });
}
const noTables = (error: unknown): never => {
  if (error instanceof TablesMissing) throw new HttpError(503, "جداول التتبّع لسه مش متضافة في قاعدة البيانات.");
  throw error;
};
export async function saveSecret(actor: Staff, raw: unknown) {
  const { platform, account, token } = known(z.strictObject({ ...target, token: z.string().trim().regex(/^[\x21-\x7e]{8,1500}$/) }).parse(raw));
  if (!secretsKey()) throw new HttpError(503, "مفتاح قفل التوكنات لسه مش متضاف في إعدادات الاستضافة.");
  const row: SecretRow = { platform, account, cipher: lock(token, `${platform}:${account}`), last4: token.slice(-4), updated_at: new Date().toISOString() };
  await changeToken(actor, "tracking.token.saved", platform, () => trackingStore().saveSecret(row));
  return { set: true, last4: row.last4, updatedAt: row.updated_at };
}
export async function removeSecret(actor: Staff, raw: unknown) {
  const { platform, account } = known(z.strictObject(target).parse(raw));
  await changeToken(actor, "tracking.token.removed", platform, () => trackingStore().removeSecret(platform, account));
  return { set: false };
}

export async function retryEvent(actor: Staff, raw: unknown) {
  const { id } = z.strictObject({ id: z.number().int().positive() }).parse(raw), state = await readState();
  currentStaff(state.staff, actor, need, state.authChanges);
  const store = trackingStore();
  if (!(await store.requeue(id).catch(noTables))) throw new HttpError(409, "الحدث ده مش محتاج إعادة، أو بياناته اتمسحت.");
  await sendDue();
  const after = await store.one(id);
  return { status: after?.status, reason: after?.reason ?? "" };
}

/** Sends one harmless event to the platform's own test screen. Without a test
 * code nothing is sent to Meta or TikTok, because it would count as real.
 * Meta refuses an event that says nothing about its visitor, so it carries the
 * address and the Meta cookie of whoever pressed the button. */
export async function testPlatform(actor: Staff, raw: unknown, headers: Headers): Promise<{ ok: boolean; message: string }> {
  const { platform, account } = known(z.strictObject(target).parse(raw)), state = await readState();
  currentStaff(state.staff, actor, need, state.authChanges);
  const settings = readTracking(state.tracking);
  const row = (await trackingStore().secrets().catch(noTables)).find((item) => item.platform === platform && item.account === account);
  const token = row && unlock(row.cipher, `${platform}:${account}`);
  if (!token) return { ok: false, message: "حط التوكن الأول." };
  const testCode = platform === "meta" || platform === "tiktok" ? settings.testCodes[platform] : "";
  if ((platform === "meta" || platform === "tiktok") && !testCode)
    return { ok: false, message: "حط «كود الاختبار» الأول، عشان التجربة ما تتحسبش زيارة حقيقية." };
  const { agent, ip, fbp } = visitorOf(headers, {});
  const out: Outgoing = {
    event: { name: "add_to_cart", id: randomUUID(), data: { items: [{ id: "test", quantity: 1 }] } }, at: Math.floor(Date.now() / 1000), testCode, sendPreliminary: false,
    visitor: { agent, ip, fbp, page: "https://www.matba3ty.store/", ga: { client: "1.1" } },
  };
  const request = buildRequest(platform, account, token, out)!;
  if (platform === "snapchat") request.url = request.url.replace("/events?", "/events/validate?");
  if (platform === "ga4") {
    const reply = await fetch(request.url.replace("/mp/collect", "/debug/mp/collect"), { method: "POST", body: JSON.stringify(request.body), signal: AbortSignal.timeout(5_000) }).catch(() => null);
    const said = await reply?.json().catch(() => null) as { validationMessages?: unknown[] } | null;
    if (!reply?.ok || !said) return { ok: false, message: reasonFor(platform, reply?.status ?? 503, null, token).reason };
    return said.validationMessages?.length ? { ok: false, message: "جوجل لقت غلطة في شكل الحدث. راجع رقم القياس." }
      : { ok: true, message: "شكل الحدث سليم. جوجل مش بتأكد إن السر نفسه صح، فراجع «الوقت الفعلي» في Analytics بعد أول بيعة." };
  }
  const answer = await sendOut(platform, request, token);
  return answer.ok ? { ok: true, message: platform === "snapchat" ? "سناب شات قبل الحدث التجريبي." : "وصل. افتح شاشة «اختبار الأحداث» في المنصة وهتلاقيه." }
    : { ok: false, message: answer.reason };
}
