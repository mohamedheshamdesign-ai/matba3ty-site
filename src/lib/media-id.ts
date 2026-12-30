import { createHash } from "node:crypto";

/** One rule for what a stored picture or video record looks like. Uploading,
 * serving and backup checking all use it: when the backup check kept an older
 * rule of its own, one new upload made the whole dashboard unreachable. */
export const maxWebpBytes = 200 * 1024;
export const maxVideoBytes = 1024 * 1024;
export const maxRegistryBytes = 4 * 1024 * 1024;

export type MediaScope = "settings" | "catalog";
export interface MediaRecord {
  id: string;
  scope: MediaScope;
  /** The file itself, for records saved before files moved to storage. */
  data?: string;
  /** For a file kept in storage: its full content hash and its size. */
  hash?: string;
  size?: number;
  kind?: "image" | "video";
}

export const mediaHash = (scope: MediaScope, data: string) =>
  createHash("sha256").update(`${scope}:${data}`).digest("hex");

export const mediaId = (scope: MediaScope, data: string) => `media-${mediaHash(scope, data)}`;

/** The id is either the full content hash, or a readable name that ends with
 * the first eight characters of it. Either way it proves the content. */
export function mediaIsIntact(item: MediaRecord): boolean {
  if (item.scope !== "settings" && item.scope !== "catalog") return false;
  const limit = item.kind === "video" ? maxVideoBytes : maxWebpBytes;
  let hash: string;
  if (item.data === undefined) {
    // Kept in storage. The bytes are compared with this hash on every read.
    if (!/^[a-f0-9]{64}$/.test(item.hash ?? "") || !Number.isInteger(item.size) || item.size! < 1 || item.size! > limit) return false;
    hash = item.hash!;
  } else {
    if (typeof item.data !== "string" || !item.data || Buffer.byteLength(item.data, "base64") > limit) return false;
    hash = mediaHash(item.scope, item.data);
  }
  return item.id === `media-${hash}` || item.id.endsWith(`-${hash.slice(0, 8)}`);
}
