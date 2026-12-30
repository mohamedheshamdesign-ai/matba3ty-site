import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { mediaHash, type MediaRecord, type MediaScope } from "./media-id";
import { HttpError } from "./security";
import { isDemo, supabase } from "./storage";

/** The private bucket for pictures and videos uploaded in the dashboard. The
 * owner creates it once: supabase/by-hand/202612300002_store_media.sql. */
export const mediaBucket = "store-media";

const later = () => new HttpError(503, "مخزن الصور مش بيرد دلوقتي. جرّب تاني بعد شوية.");
/** A file is named after its own content, so one address never holds two
 * different files and writing it again changes nothing. */
const fileOf = (scope: MediaScope, hash: string) => `${scope}/${hash}`;
const demoFile = (file: string) => process.env.VERCEL
  ? path.join("/tmp", "matba3ty-store-media", file)
  : path.join(process.cwd(), ".data", "store-media", file);

const wait = 10_000;
async function inTime<T>(work: PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, refuse) => { timer = setTimeout(() => refuse(later()), wait); })]);
  } catch {
    throw later();
  } finally {
    clearTimeout(timer);
  }
}

/** Keep the file in the bucket. False means the bucket is not there yet, and
 * the caller keeps the file the way it did before. Anything else that goes
 * wrong is an error, so nobody believes a picture was saved when it was not. */
export async function putMediaFile(scope: MediaScope, hash: string, bytes: Buffer, mime: string): Promise<boolean> {
  const file = fileOf(scope, hash);
  if (isDemo()) {
    await mkdir(path.dirname(demoFile(file)), { recursive: true });
    await writeFile(demoFile(file), bytes, { mode: 0o600 });
    return true;
  }
  let client: ReturnType<typeof supabase>;
  // Without a database there is nothing to save the record in either, and
  // that save reports it.
  try { client = supabase(); } catch { return false; }
  const { error } = await inTime(client.storage.from(mediaBucket).upload(file, bytes, { contentType: mime, upsert: true }));
  if (!error) return true;
  // An upload has nothing else to miss, so "not found" is the bucket, however
  // the service words it.
  const { statusCode } = error as { statusCode?: string };
  if (statusCode === "404" || statusCode === "NoSuchBucket" || /bucket not found/i.test(error.message)) return false;
  console.error("Storefront media upload failed", error.name);
  throw later();
}

/** Read one file back and prove it is the one that was saved. */
export async function fetchMediaFile({ scope, hash }: MediaRecord): Promise<Buffer<ArrayBuffer> | undefined> {
  const file = fileOf(scope, hash!);
  let bytes: Buffer<ArrayBuffer>;
  if (isDemo()) {
    try { bytes = Buffer.from(await readFile(demoFile(file))); } catch { return undefined; }
  } else {
    const { data, error } = await inTime(supabase().storage.from(mediaBucket).download(file));
    if (error || !data) {
      if (error && /not found/i.test(error.message)) return undefined;
      console.error("Storefront media download failed", error?.name);
      throw later();
    }
    bytes = Buffer.from(await data.arrayBuffer());
  }
  return mediaHash(scope, bytes.toString("base64")) === hash ? bytes : undefined;
}

/** Files this server read already, oldest first. A name carries its content,
 * so a kept file can never be out of date. */
const kept = new Map<string, Promise<Buffer<ArrayBuffer> | undefined>>();
const keptBytes = new Map<string, number>();
const maxKeptBytes = 24 * 1024 * 1024;

/** The bytes of a picture or video, wherever its record keeps them. */
export async function readMediaFile(item: MediaRecord): Promise<Buffer<ArrayBuffer> | undefined> {
  if (item.data) return Buffer.from(item.data, "base64");
  const key = fileOf(item.scope, item.hash!);
  const known = kept.get(key);
  if (known) return known;
  const reading = fetchMediaFile(item);
  kept.set(key, reading);
  try {
    const bytes = await reading;
    if (!bytes) { kept.delete(key); return undefined; }
    keptBytes.set(key, bytes.length);
    let total = [...keptBytes.values()].reduce((sum, size) => sum + size, 0);
    for (const [old, size] of keptBytes) {
      if (total <= maxKeptBytes) break;
      total -= size; keptBytes.delete(old); kept.delete(old);
    }
    return bytes;
  } catch (error) {
    kept.delete(key);
    throw error;
  }
}
