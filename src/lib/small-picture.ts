import type { StoreMedia } from "./store-media";

export const smallWidths = [400, 800, 1200];

/** Smaller copies already made by this server, newest last. The key is its
 * id, which carries a hash of the picture, so a copy never belongs to another. */
const ready = new Map<string, Buffer<ArrayBuffer>>();
const LIMIT = 120;

/** An uploaded picture at a fixed width, made once per server. Any other
 * width, or a picture that is already small, gets the original. A moving
 * picture with a width is its first frame, standing still. */
export async function smallPicture(item: Pick<StoreMedia, "id" | "width" | "kind">, bytes: Buffer<ArrayBuffer>, width: number) {
  if (!smallWidths.includes(width) || (item.kind !== "video" && (item.width ?? 0) <= width)) return bytes;
  const key = `${item.id}:${width}`;
  const kept = ready.get(key);
  if (kept) return kept;
  const { default: sharp } = await import("sharp");
  const small = Buffer.from(await sharp(bytes)
    .resize(width, width, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 78 })
    .toBuffer());
  ready.set(key, small);
  if (ready.size > LIMIT) ready.delete(ready.keys().next().value!);
  return small;
}
