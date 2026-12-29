import "server-only";
import { createHash, randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import { z } from "zod";
import { feedReasons, productFeed } from "@/lib/product-feeds";
import type { Permission, Staff } from "@/lib/schema";
import { currentStaff, HttpError } from "@/lib/security";
import { audit, mutate, readState, type State } from "@/lib/storage";
import { reviewOnly } from "@/lib/prelaunch";
import { sourceOf } from "./campaigns";
import { buildRequest, reasonFor, sendOut, type Outgoing } from "./senders";
import { lock, secretsKey, unlock } from "./secrets";
import { cleanId, idPatterns, platformIds, readTracking, serverPlatforms, trackingSchema, type PlatformId, type ServerPlatform, type TrackingSettings } from "./settings";
import { TablesMissing, trackingStore, type EventRow, type SecretRow } from "./store";
import { saleReached, sendDue } from "./server";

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

/** Where requests came from, and what became of them. */
export function campaignTable(state: Pick<State, "whatsappLeads" | "orders">, moment: TrackingSettings["saleMoment"]) {
  const table = new Map<string, { source: string; leads: number; orders: number; sales: Decimal }>();
  const orders = new Map(state.orders.filter((order) => !reviewOnly(order)).map((order) => [order.number, order]));
  for (const lead of state.whatsappLeads ?? []) {
    const source = sourceOf(lead), row = table.get(source) ?? { source, leads: 0, orders: 0, sales: new Decimal(0) };
    row.leads += 1;
    const order = lead.orderNumber ? orders.get(lead.orderNumber) : lead.quoteNumber
      ? [...orders.values()].find((item) => item.sourceQuote?.number === lead.quoteNumber) : undefined;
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
    products: state.config.products.filter((product) => items.some((item) => item.id === product.id) || left.some((item) => item.id === product.id))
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
    if (settingsVersion(state) !== input.version) throw new HttpError(409, "حد تاني غيّر الإعدادات دي. حدّث الصفحة وراجعها.");
    const changed = changedParts(readTracking(state.tracking), next);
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
const ownerOnly = (person: Staff) => {
  if (person.role !== "owner") throw new HttpError(403, "التوكن بيغيّره صاحب المطبعة بس.");
};
const noTables = (error: unknown): never => {
  if (error instanceof TablesMissing) throw new HttpError(503, "جداول التتبّع لسه مش متضافة في قاعدة البيانات.");
  throw error;
};
export async function saveSecret(actor: Staff, raw: unknown) {
  const { platform, account, token } = known(z.strictObject({ ...target, token: z.string().trim().regex(/^[\x21-\x7e]{8,1500}$/) }).parse(raw));
  if (!secretsKey()) throw new HttpError(503, "مفتاح قفل التوكنات لسه مش متضاف في إعدادات الاستضافة.");
  await mutate((state) => {
    const person = currentStaff(state.staff, actor, need, state.authChanges);
    ownerOnly(person);
    audit(state, person.name, "tracking.token.saved", platform);
  });
  const row: SecretRow = { platform, account, cipher: lock(token, `${platform}:${account}`), last4: token.slice(-4), updated_at: new Date().toISOString() };
  await trackingStore().saveSecret(row).catch(noTables);
  return { set: true, last4: row.last4, updatedAt: row.updated_at };
}
export async function removeSecret(actor: Staff, raw: unknown) {
  const { platform, account } = known(z.strictObject(target).parse(raw));
  await mutate((state) => {
    const person = currentStaff(state.staff, actor, need, state.authChanges);
    ownerOnly(person);
    audit(state, person.name, "tracking.token.removed", platform);
  });
  await trackingStore().removeSecret(platform, account).catch(noTables);
  return { set: false };
}

export async function retryEvent(actor: Staff, raw: unknown) {
  const { id } = z.strictObject({ id: z.number().int().positive() }).parse(raw), state = await readState();
  currentStaff(state.staff, actor, need, state.authChanges);
  const store = trackingStore(), row = await store.one(id).catch(noTables);
  if (!row || row.status !== "failed" || !row.payload) throw new HttpError(409, "الحدث ده مش محتاج إعادة، أو بياناته اتمسحت.");
  await store.finish(id, { status: "queued", attempts: 0, next_at: new Date(0).toISOString() });
  await sendDue();
  const after = await store.one(id);
  return { status: after?.status, reason: after?.reason ?? "" };
}

/** Sends one harmless event to the platform's own test screen. Without a test
 * code nothing is sent to Meta or TikTok, because it would count as real. */
export async function testPlatform(actor: Staff, raw: unknown, agent: string): Promise<{ ok: boolean; message: string }> {
  const { platform, account } = known(z.strictObject(target).parse(raw)), state = await readState();
  currentStaff(state.staff, actor, need, state.authChanges);
  const settings = readTracking(state.tracking);
  const row = (await trackingStore().secrets().catch(noTables)).find((item) => item.platform === platform && item.account === account);
  const token = row && unlock(row.cipher, `${platform}:${account}`);
  if (!token) return { ok: false, message: "حط التوكن الأول." };
  const testCode = platform === "meta" || platform === "tiktok" ? settings.testCodes[platform] : "";
  if ((platform === "meta" || platform === "tiktok") && !testCode)
    return { ok: false, message: "حط «كود الاختبار» الأول، عشان التجربة ما تتحسبش زيارة حقيقية." };
  const out: Outgoing = {
    event: { name: "add_to_cart", id: randomUUID(), data: { items: [{ id: "test", quantity: 1 }] } }, at: Math.floor(Date.now() / 1000), testCode, sendPreliminary: false,
    visitor: { agent: agent.slice(0, 500), page: "https://www.matba3ty.store/", ga: { client: "1.1" } },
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
