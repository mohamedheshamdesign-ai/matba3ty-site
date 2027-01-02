import { shownEntries } from "./offer-products";
import "server-only";
import { choiceImages } from "./customer-choices";
import { publicWork } from "./proof";
import type { Staff } from "./schema";
import { currentStaff, HttpError } from "./security";
import { fetchMediaFile, putMediaFile } from "./media-files";
import { maxRegistryBytes, maxVideoBytes, maxWebpBytes, mediaHash, mediaIsIntact } from "./media-id";
import { audit, mutate, type State } from "./storage";
import { isBundledImage } from "./product-image";
import { arabicImageAlt, seoMediaId, type ImageKind } from "./image-seo";

export type StoreMedia = {
  id: string;
  scope: "settings" | "catalog";
  /** Where the file is: inside the shop's data (older uploads), or in private
   * storage under its content hash (see media-files.ts). */
  data?: string;
  hash?: string;
  size?: number;
  /** Absent = image (legacy records). A video is a short product loop, or an
   * animated picture kept as moving WebP (mime "image/webp"). */
  kind?: "image" | "video";
  mime?: string;
  /** Automatic image SEO, filled at upload: descriptive filename is the
   * id itself; alt is generated Arabic; width/height describe the stored
   * WebP so responsive variants can be derived without decoding. */
  alt?: string;
  width?: number;
  height?: number;
};

// Bundled public/shop/*.webp basenames are shared between scopes.

export function checkImages(
  state: State,
  ids: string[],
  scope: StoreMedia["scope"],
): void {
  for (const id of new Set(ids)) {
    if (id === "" || isBundledImage(id)) continue;
    if (readStoreMedia(state, id)?.scope !== scope)
      throw new HttpError(400, "اختار صورة متاحة للقسم ده.");
  }
}

function matchesType(bytes: Buffer, mime: string) {
  if (mime === "image/jpeg")
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === "image/png")
    return bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
  return (
    mime === "image/webp" &&
    bytes.toString("latin1", 0, 4) === "RIFF" &&
    bytes.toString("latin1", 8, 12) === "WEBP"
  );
}

async function encodeImage(bytes: Buffer, mime: string) {
  if (!matchesType(bytes, mime))
    throw new HttpError(415, "اختار صورة JPEG أو PNG أو WebP.");
  const { default: sharp } = await import("sharp");
  try {
    const image = sharp(bytes, {
      autoOrient: true,
      failOn: "warning",
      limitInputPixels: 24_000_000,
    });
    const { format, pages, width, height } = await image.metadata();
    if (
      `image/${format}` !== mime ||
      (pages ?? 1) !== 1 ||
      Math.max(width, height) > 16_384
    )
      throw new HttpError(400, "اختار صورة ثابتة بأبعاد أصغر.");

    // Sharp strips metadata by default. Each retry uses the original pixels.
    for (const [edge, quality] of [
      [1600, 82],
      [1024, 74],
      [640, 68],
      [320, 62],
    ]) {
      const webp = await image
        .clone()
        .resize(edge, edge, { fit: "inside", withoutEnlargement: true })
        .webp({ quality })
        .timeout({ seconds: 5 })
        .toBuffer();
      if (webp.length <= maxWebpBytes) {
        const meta = await sharp(webp).metadata();
        return {
          bytes: webp,
          width: meta.width ?? width,
          height: meta.height ?? height,
        };
      }
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "تعذّر قراءة الصورة. راجع الملف وأبعاده.");
  }
  throw new HttpError(413, "الصورة كبيرة بعد الضغط. اختار صورة أصغر.");
}

export interface MediaSeoHint {
  slug?: string;
  name?: string;
  kind?: ImageKind;
}

const hashOf = (item: StoreMedia) => item.data === undefined ? item.hash : mediaHash(item.scope, item.data);

/** Put the file away first, then say how its record keeps it. A record that is
 * refused afterwards leaves only a file nobody can open by any address. */
async function putAway(scope: StoreMedia["scope"], bytes: Buffer, mime: string) {
  const data = bytes.toString("base64"), hash = mediaHash(scope, data);
  return { hash, kept: await putMediaFile(scope, hash, bytes, mime) ? { hash, size: bytes.length } : { data } };
}

export async function saveStoreMedia(
  actor: Staff,
  scope: StoreMedia["scope"],
  bytes: Buffer,
  mime: string,
  seo: MediaSeoHint = {},
) {
  const { bytes: webp, width, height, moving } = mime === "image/gif" ? await encodeMoving(bytes) : { ...await encodeImage(bytes, mime), moving: false };
  const { hash, kept } = await putAway(scope, webp, "image/webp");
  // Automatic image SEO: descriptive filename + Arabic alt, no manual step.
  const kind = seo.kind ?? "main";
  const id = seo.slug
    ? seoMediaId(seo.slug, moving ? "moving" : kind, hash)
    : `media-${hash}`;
  const alt = seo.name ? arabicImageAlt(seo.name, kind) : undefined;
  return mutate((state) => {
    // Permissions and remaining space can change during encoding or a revision retry.
    const current = currentStaff(state.staff, actor, scope, state.authChanges);

    const registry = state.media ?? [];
    const existing = registry.find((item) => item.id === id);
    if (existing) {
      if (existing.scope !== scope || hashOf(existing) !== hash)
        throw new HttpError(409, "راجع سجل صور المتجر.");
      return { id, created: false, alt: existing.alt ?? alt, filename: `${id}.webp` };
    }
    const next: StoreMedia[] = [...registry, { id, scope, ...kept, alt, width, height, ...(moving ? { kind: "video" as const, mime: "image/webp" } : {}) }];
    if (Buffer.byteLength(JSON.stringify(next)) > maxRegistryBytes)
      throw new HttpError(409, "مساحة صور المتجر ممتلئة.");
    state.media = next;
    audit(state, current.name, "media.uploaded", id);
    return { id, created: true, alt, filename: `${id}.webp` };
  });
}

/** A GIF becomes a moving WebP: far lighter, and every browser plays it. The
 * phone downloads it beside other pictures, so it has to stay small. */
const maxMovingBytes = 600 * 1024;
const maxFrames = 200;
async function encodeMoving(bytes: Buffer) {
  if (!/^GIF8[79]a$/.test(bytes.toString("latin1", 0, 6))) throw new HttpError(415, "الملف ده مش GIF. اختار ملف تاني.");
  const { default: sharp } = await import("sharp");
  const options = { animated: true, limitInputPixels: 160_000_000 } as const;
  try {
    const { pages = 1, pageHeight, width, height } = await sharp(bytes, options).metadata();
    if (pages > maxFrames) throw new HttpError(413, "الـGIF طويل. قصّره لحوالي 10 ثواني وارفعه تاني.");
    for (const [edge, quality] of [[640, 70], [480, 60], [400, 45], [320, 35]]) {
      const webp = await sharp(bytes, options)
        .resize(edge, edge, { fit: "inside", withoutEnlargement: true })
        .webp({ quality, effort: 2, loop: 0 })
        .timeout({ seconds: 12 })
        .toBuffer();
      if (webp.length > (pages > 1 ? maxMovingBytes : maxWebpBytes)) continue;
      const meta = await sharp(webp).metadata();
      return { bytes: webp, moving: pages > 1, width: meta.width ?? width, height: meta.pageHeight ?? meta.height ?? pageHeight ?? height };
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "تعذّر قراءة الـGIF. جرّب ملف تاني.");
  }
  throw new HttpError(413, "الـGIF تقيل على موبايل العميل. اختار واحد أقصر أو أصغر.");
}

/** Owner-uploaded product loop: MP4/WebM only, magic-byte checked,
 * hard 1MB budget so the state registry stays lean. */
export async function saveStoreVideo(
  actor: Staff,
  bytes: Buffer,
  mime: string,
  seo: MediaSeoHint = {},
) {
  const isMp4 = mime === "video/mp4" &&
    bytes.subarray(4, 8).toString("latin1") === "ftyp";
  const isWebm = mime === "video/webm" &&
    bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  if (!isMp4 && !isWebm)
    throw new HttpError(415, "اختار فيديو MP4 أو WebM.");
  if (bytes.length > maxVideoBytes)
    throw new HttpError(413, "الفيديو أكبر من 1 ميجابايت. اختار Loop قصير مضغوط.");
  const { hash, kept } = await putAway("catalog", bytes, mime);
  const id = seo.slug
    ? `${seo.slug.slice(0, 40)}-printing-egypt-video-${hash.slice(0, 8)}`
    : `media-${hash}`;
  const alt = seo.name ? `فيديو توضيحي ل${seo.name} من مطبعتي` : undefined;
  return mutate((state) => {
    const current = currentStaff(state.staff, actor, "catalog", state.authChanges);
    const registry = state.media ?? [];
    const existing = registry.find((item) => item.id === id);
    if (existing) {
      if (hashOf(existing) !== hash) throw new HttpError(409, "راجع سجل وسائط المتجر.");
      return { id, created: false, alt: existing.alt ?? alt, filename: `${id}.${isWebm ? "webm" : "mp4"}` };
    }
    const next = [...registry, { id, scope: "catalog" as const, ...kept, kind: "video" as const, mime, alt }];
    if (Buffer.byteLength(JSON.stringify(next)) > maxRegistryBytes)
      throw new HttpError(409, "مساحة وسائط المتجر ممتلئة.");
    state.media = next;
    audit(state, current.name, "media.video_uploaded", id);
    return { id, created: true, alt, filename: `${id}.${isWebm ? "webm" : "mp4"}` };
  });
}

export function publishedMedia({ config }: State, { id, scope }: StoreMedia) {
  if (scope === "catalog")
    return shownEntries(config).some(
      (product) =>
        (product.image === id || product.gallery?.includes(id) || choiceImages(product).includes(id) ||
          product.video?.src === `/api/v1/media/${id}` ||
          product.video?.poster === `/api/v1/media/${id}`),
    );
  const home = config.settings.home;
  return (
    publicWork(config).some((item) => item.photo === id) ||
    (home?.heroImage === id && !home.hidden?.includes("hero")) ||
    (home?.promoImage === id && !home.hidden?.includes("promo"))
  );
}

export function readStoreMedia(state: State, id: string) {
  const item = state.media?.find((record) => record.id === id);
  if (!item || !mediaIsIntact(item)) return;
  return item;
}

/** How many files are still inside the shop's data. */
export const mediaToMove = (state: Pick<State, "media">) => (state.media ?? []).filter((item) => item.data !== undefined).length;

/** Move a few older files from the shop's data to storage. Each one is written,
 * read back and compared before its record lets go of the copy it has, so a
 * stop halfway loses nothing. Addresses and permissions stay as they are. */
export async function moveStoreMedia(actor: Staff, state: State, atOnce = 8) {
  const ready = new Map<string, { data: string; hash: string; size: number }>();
  for (const item of (state.media ?? []).filter((record) => record.data !== undefined && mediaIsIntact(record)).slice(0, atOnce)) {
    const data = item.data!, bytes = Buffer.from(data, "base64"), hash = mediaHash(item.scope, data);
    if (!await putMediaFile(item.scope, hash, bytes, item.kind === "video" ? item.mime ?? "video/mp4" : "image/webp"))
      throw new HttpError(409, "مخزن الصور لسه ما اتعملش. شغّل ملف قاعدة البيانات بتاعه الأول.");
    if (!await fetchMediaFile({ id: item.id, scope: item.scope, hash }))
      throw new HttpError(503, "الصور ما اتأكدش حفظها، فسبناها مكانها. جرّب تاني.");
    ready.set(item.id, { data, hash, size: bytes.length });
  }
  return mutate((current) => {
    const person = currentStaff(current.staff, actor, "settings", current.authChanges);
    if (person.role !== "owner") throw new HttpError(403, "الخطوة دي لصاحب المطبعة بس.");
    let moved = 0;
    current.media = (current.media ?? []).map((item) => {
      const file = ready.get(item.id);
      if (!file || item.data !== file.data) return item;
      moved++;
      const { data: _data, ...rest } = item;
      void _data;
      return { ...rest, hash: file.hash, size: file.size };
    });
    if (moved) audit(current, person.name, "media.moved", String(moved));
    return { moved, left: mediaToMove(current) };
  });
}
