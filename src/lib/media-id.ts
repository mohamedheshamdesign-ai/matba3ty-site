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
  data: string;
  kind?: "image" | "video";
}

export const mediaHash = (scope: MediaScope, data: string) =>
  createHash("sha256").update(`${scope}:${data}`).digest("hex");

export const mediaId = (scope: MediaScope, data: string) => `media-${mediaHash(scope, data)}`;

/** The id is either the full content hash, or a readable name that ends with
 * the first eight characters of it. Either way it proves the content. */
export function mediaIsIntact(item: MediaRecord): boolean {
  if (typeof item.data !== "string" || !item.data) return false;
  if (item.scope !== "settings" && item.scope !== "catalog") return false;
  if (Buffer.byteLength(item.data, "base64") > (item.kind === "video" ? maxVideoBytes : maxWebpBytes))
    return false;
  const hash = mediaHash(item.scope, item.data);
  return item.id === `media-${hash}` || item.id.endsWith(`-${hash.slice(0, 8)}`);
}
