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
export interface AttributionRow { code: string; details: unknown; created_at: string; expires_at: string }

export interface TrackingStore {
  secrets(): Promise<SecretRow[]>;
  saveSecret(row: SecretRow): Promise<void>;
  removeSecret(platform: ServerPlatform, account: string): Promise<void>;
  /** Writes the new ones and returns only those: one moment is never twice. */
  add(rows: NewEvent[]): Promise<EventRow[]>;
  /** Takes a waiting event for sending. False when somebody else has it. */
  claim(row: EventRow, until: string): Promise<boolean>;
  finish(id: number, change: Partial<Pick<EventRow, "status" | "reason" | "payload" | "next_at" | "attempts">>): Promise<void>;
  due(now: string): Promise<EventRow[]>;
  recent(limit: number): Promise<Omit<EventRow, "payload">[]>;
  one(id: number): Promise<EventRow | null>;
  attribution(code: string): Promise<AttributionRow | null>;
  saveAttribution(row: AttributionRow): Promise<void>;
  /** Drops what is past its days. */
  clean(now: Date): Promise<void>;
}

/** The three tables are not in this database yet. */
export class TablesMissing extends Error {}
const EVENT_DAYS = 30;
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
    finish: async (id, change) => void take(await events().update(change).eq("id", id)),
    due: async (now) => take(await events().select("*").in("status", ["queued", "sending"]).lte("next_at", now).order("id").limit(20)) as EventRow[],
    recent: async (limit) => take(await events().select(columns).order("id", { ascending: false }).limit(limit)) as EventRow[],
    one: async (id) => take(await events().select("*").eq("id", id).maybeSingle()) as EventRow | null,
    attribution: async (code) => take(await db.from("lead_attribution").select("*").eq("code", code).gt("expires_at", new Date().toISOString()).maybeSingle()) as AttributionRow | null,
    saveAttribution: async (row) => void take(await db.from("lead_attribution").upsert(row)),
    clean: async (now) => {
      take(await db.from("lead_attribution").delete().lte("expires_at", now.toISOString()));
      take(await events().delete().lte("created_at", new Date(now.getTime() - EVENT_DAYS * 86_400_000).toISOString()));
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
  finish: (id, change) => withFile((file) => { Object.assign(file.events.find((item) => item.id === id) ?? {}, change); }),
  due: (now) => withFile((file) => file.events.filter((item) => (item.status === "queued" || item.status === "sending") && item.next_at <= now).slice(0, 20)),
  recent: (limit) => withFile((file) => file.events.slice(-limit).reverse().map((item) => ({ ...item, payload: undefined }))),
  one: (id) => withFile((file) => file.events.find((item) => item.id === id) ?? null),
  attribution: (code) => withFile((file) => file.attribution.find((item) => item.code === code && item.expires_at > new Date().toISOString()) ?? null),
  saveAttribution: (row) => withFile((file) => { file.attribution = [...file.attribution.filter((item) => item.code !== row.code), row]; }),
  clean: (now) => withFile((file) => {
    file.attribution = file.attribution.filter((item) => item.expires_at > now.toISOString());
    const oldest = new Date(now.getTime() - EVENT_DAYS * 86_400_000).toISOString();
    file.events = file.events.filter((item) => item.created_at > oldest);
  }),
};
export const trackingStore = (): TrackingStore => isDemo() ? demo : hosted();
