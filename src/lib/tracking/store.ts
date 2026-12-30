import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { isDemo, supabase } from "@/lib/storage";
import type { ServerPlatform } from "./settings";

// Where the private half of tracking lives. On the hosted shop it is three
// tables of their own, never the shop document: events are many, and tokens
// must stay out of every backup. The local demo keeps one small file.

export interface SecretRow { platform: ServerPlatform; account: string; cipher: string; last4: string; updated_at: string }
export type EventStatus = "queued" | "sending" | "sent" | "failed" | "skipped";
export interface EventRow {
  id: number; event_id: string; event: string; platform: string; account: string;
  channel: "browser" | "server"; status: EventStatus; attempts: number; reason: string;
  payload: unknown; created_at: string; next_at: string;
}
export type NewEvent = Pick<EventRow, "event_id" | "event" | "platform" | "account" | "channel" | "status"> & Partial<Pick<EventRow, "reason" | "payload">>;
export interface AttributionRow {
  code: string;
  /** The browser's number for the moment, so a visitor can take it back. */
  event_id: string;
  details: unknown; created_at: string; expires_at: string;
}

export interface TrackingStore {
  secrets(): Promise<SecretRow[]>;
  saveSecret(row: SecretRow): Promise<void>;
  removeSecret(platform: ServerPlatform, account: string): Promise<void>;
  /** Writes the new ones and returns only those: one moment is never twice. */
  add(rows: NewEvent[]): Promise<EventRow[]>;
  /** Takes a waiting event for sending. False when somebody else has it. */
  claim(row: EventRow, until: string): Promise<boolean>;
  /** Notes how it went. An event the visitor took back meanwhile stays taken
   * back, unless it had already left. */
  finish(id: number, change: Partial<Pick<EventRow, "status" | "reason" | "payload" | "next_at" | "attempts">>): Promise<void>;
  due(now: string): Promise<EventRow[]>;
  recent(limit: number): Promise<Omit<EventRow, "payload">[]>;
  one(id: number): Promise<EventRow | null>;
  /** Puts a failed event back in line. False when it is not one, or empty. */
  requeue(id: number): Promise<boolean>;
  /** Whether this moment was already told to a platform, or is on its way. */
  known(eventId: string): Promise<boolean>;
  attribution(code: string): Promise<AttributionRow | null>;
  saveAttribution(row: AttributionRow): Promise<void>;
  /** The visitor took the yes back: what was kept for them goes. */
  forget(eventIds: string[]): Promise<void>;
  /** Drops what is past its days. */
  clean(now: Date): Promise<void>;
}

/** The three tables are not in this database yet. */
export class TablesMissing extends Error {}
const EVENT_DAYS = 30;
/** What an event would send holds an address and a phone's number in code. */
const PAYLOAD_DAYS = 7;
/** A sale is remembered longer than any ad number can be kept (a year), so an
 * order that moves again months later is never counted twice. */
const SALE_DAYS = 400;
const sales = ["purchase", "refund"];
const TAKEN_BACK = "العميل سحب موافقته.";
const unsent: EventStatus[] = ["queued", "sending", "failed"];
const daysBefore = (now: Date, days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
const columns = "id,event_id,event,platform,account,channel,status,attempts,reason,created_at,next_at";
type Reply<T> = { data: T; error: { code?: string; message?: string } | null };
function take<T>({ data, error }: Reply<T>): T {
  if (!error) return data;
  if (["42P01", "PGRST205", "PGRST204"].includes(error.code ?? "")) throw new TablesMissing();
  // The database's words can quote a value, so only its code is kept.
  throw new Error(`tracking store ${error.code ?? "failed"}`);
}

const hosted = (): TrackingStore => {
  const db = supabase();
  const events = () => db.from("tracking_events");
  return {
    secrets: async () => take(await db.from("tracking_secrets").select("*")) as SecretRow[],
    saveSecret: async (row) => void take(await db.from("tracking_secrets").upsert(row)),
    removeSecret: async (platform, account) => void take(await db.from("tracking_secrets").delete().eq("platform", platform).eq("account", account)),
    add: async (rows) => rows.length ? take(await events().upsert(rows, { onConflict: "event_id,event,platform,account,channel", ignoreDuplicates: true }).select("*")) as EventRow[] : [],
    claim: async (row, until) => ((take(await events().update({ status: "sending", attempts: row.attempts + 1, next_at: until })
      .eq("id", row.id).eq("status", row.status).eq("attempts", row.attempts).select("id")) as unknown[]) ?? []).length === 1,
    finish: async (id, change) => {
      const row = events().update(change).eq("id", id);
      take(await (change.status === "sent" ? row : row.neq("reason", TAKEN_BACK)));
    },
    due: async (now) => take(await events().select("*").in("status", ["queued", "sending"]).lte("next_at", now).order("id").limit(20)) as EventRow[],
    recent: async (limit) => take(await events().select(columns).order("id", { ascending: false }).limit(limit)) as EventRow[],
    one: async (id) => take(await events().select("*").eq("id", id).maybeSingle()) as EventRow | null,
    requeue: async (id) => ((take(await events().update({ status: "queued", attempts: 0, next_at: new Date(0).toISOString() })
      .eq("id", id).eq("status", "failed").not("payload", "is", null).select("id")) as unknown[]) ?? []).length === 1,
    known: async (eventId) => (take(await events().select("id").eq("event_id", eventId).neq("status", "skipped").limit(1)) as unknown[]).length > 0,
    attribution: async (code) => take(await db.from("lead_attribution").select("*").eq("code", code).gt("expires_at", new Date().toISOString()).maybeSingle()) as AttributionRow | null,
    saveAttribution: async (row) => void take(await db.from("lead_attribution").upsert(row)),
    forget: async (ids) => {
      take(await db.from("lead_attribution").delete().in("event_id", ids));
      take(await events().update({ payload: null, status: "skipped", reason: TAKEN_BACK }).in("event_id", ids).in("status", unsent).not("payload", "is", null));
    },
    clean: async (now) => {
      take(await db.from("lead_attribution").delete().lte("expires_at", now.toISOString()));
      take(await events().delete().lte("created_at", daysBefore(now, EVENT_DAYS)).not("event", "in", `(${sales.join(",")})`));
      take(await events().delete().lte("created_at", daysBefore(now, SALE_DAYS)));
      take(await events().update({ payload: null }).lte("created_at", daysBefore(now, PAYLOAD_DAYS)).not("payload", "is", null));
    },
  };
};

type File = { secrets: SecretRow[]; events: EventRow[]; attribution: AttributionRow[]; next: number };
const run = process.env.MATBA3TY_TEST_RUN;
const filePath = process.env.VERCEL ? path.join("/tmp", "matba3ty-tracking.json")
  : path.join(process.cwd(), ".data", run && /^\d+$/.test(run) ? `tracking-${run}.json` : "tracking.json");
const queueKey = Symbol.for(`matba3ty.demo.tracking:${filePath}`);
function withFile<T>(work: (file: File) => T): Promise<T> {
  const host = globalThis as typeof globalThis & { [queueKey]?: Promise<unknown> };
  const next = (host[queueKey] ?? Promise.resolve()).then(async () => {
    const file: File = await readFile(filePath, "utf8").then(JSON.parse, () => ({ secrets: [], events: [], attribution: [], next: 1 }));
    const before = JSON.stringify(file), result = work(file), after = JSON.stringify(file);
    if (after !== before) {
      await mkdir(path.dirname(filePath), { recursive: true });
      await writeFile(filePath, after, { mode: 0o600 });
    }
    return structuredClone(result);
  });
  host[queueKey] = next.catch(() => undefined);
  return next;
}
const sameEvent = (a: NewEvent, b: NewEvent) => a.event_id === b.event_id && a.event === b.event && a.platform === b.platform && a.account === b.account && a.channel === b.channel;
const demo: TrackingStore = {
  secrets: () => withFile((file) => file.secrets),
  saveSecret: (row) => withFile((file) => { file.secrets = [...file.secrets.filter((item) => item.platform !== row.platform || item.account !== row.account), row]; }),
  removeSecret: (platform, account) => withFile((file) => { file.secrets = file.secrets.filter((item) => item.platform !== platform || item.account !== account); }),
  add: (rows) => withFile((file) => rows.flatMap((row) => {
    if (file.events.some((item) => sameEvent(item, row))) return [];
    const now = new Date().toISOString();
    const saved: EventRow = { reason: "", payload: null, attempts: 0, created_at: now, next_at: now, ...row, id: file.next++ };
    file.events.push(saved);
    return [saved];
  })),
  claim: (row, until) => withFile((file) => {
    const item = file.events.find((entry) => entry.id === row.id && entry.status === row.status && entry.attempts === row.attempts);
    if (item) Object.assign(item, { status: "sending", attempts: row.attempts + 1, next_at: until });
    return Boolean(item);
  }),
  finish: (id, change) => withFile((file) => {
    const item = file.events.find((entry) => entry.id === id);
    if (item && (change.status === "sent" || item.reason !== TAKEN_BACK)) Object.assign(item, change);
  }),
  due: (now) => withFile((file) => file.events.filter((item) => (item.status === "queued" || item.status === "sending") && item.next_at <= now).slice(0, 20)),
  recent: (limit) => withFile((file) => file.events.slice(-limit).reverse().map((item) => ({ ...item, payload: undefined }))),
  one: (id) => withFile((file) => file.events.find((item) => item.id === id) ?? null),
  requeue: (id) => withFile((file) => {
    const item = file.events.find((entry) => entry.id === id && entry.status === "failed" && entry.payload);
    if (item) Object.assign(item, { status: "queued", attempts: 0, next_at: new Date(0).toISOString() });
    return Boolean(item);
  }),
  known: (eventId) => withFile((file) => file.events.some((item) => item.event_id === eventId && item.status !== "skipped")),
  forget: (ids) => withFile((file) => {
    file.attribution = file.attribution.filter((item) => !ids.includes(item.event_id));
    for (const item of file.events) if (ids.includes(item.event_id) && unsent.includes(item.status) && item.payload)
      Object.assign(item, { payload: null, status: "skipped", reason: TAKEN_BACK });
  }),
  attribution: (code) => withFile((file) => file.attribution.find((item) => item.code === code && item.expires_at > new Date().toISOString()) ?? null),
  saveAttribution: (row) => withFile((file) => { file.attribution = [...file.attribution.filter((item) => item.code !== row.code), row]; }),
  clean: (now) => withFile((file) => {
    file.attribution = file.attribution.filter((item) => item.expires_at > now.toISOString());
    file.events = file.events.filter((item) => item.created_at > daysBefore(now, sales.includes(item.event) ? SALE_DAYS : EVENT_DAYS));
    for (const item of file.events) if (item.created_at <= daysBefore(now, PAYLOAD_DAYS)) item.payload = null;
  }),
};
export const trackingStore = (): TrackingStore => isDemo() ? demo : hosted();
