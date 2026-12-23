import "server-only";
import type { Staff } from "./schema";
import { currentStaff, digest, HttpError } from "./security";
import { audit, mutate, type State } from "./storage";
import { isBundledImage } from "./product-image";
import { arabicImageAlt, seoMediaId, type ImageKind } from "./image-seo";

export type StoreMedia = {
  id: string;
  scope: "settings" | "catalog";
  data: string;
  /** Absent = image (legacy records). Videos are short product loops. */
  kind?: "image" | "video";
  mime?: string;
  /** Automatic image SEO, filled at upload: descriptive filename is the
   * id itself; alt is generated Arabic; width/height describe the stored
   * WebP so responsive variants can be derived without decoding. */
  alt?: string;
  width?: number;
  height?: number;
};

const maxWebpBytes = 200 * 1024;
export const maxVideoBytes = 1024 * 1024;
const maxRegistryBytes = 4 * 1024 * 1024;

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
          data: webp.toString("base64"),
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

function mediaId(scope: StoreMedia["scope"], data: string) {
  return `media-${digest(`${scope}:${data}`)}`;
}

export interface MediaSeoHint {
  slug?: string;
  name?: string;
  kind?: ImageKind;
}

export async function saveStoreMedia(
  actor: Staff,
  scope: StoreMedia["scope"],
  bytes: Buffer,
  mime: string,
  seo: MediaSeoHint = {},
) {
  const { data, width, height } = await encodeImage(bytes, mime);
  // Automatic image SEO: descriptive filename + Arabic alt, no manual step.
  const kind = seo.kind ?? "main";
  const id = seo.slug
    ? seoMediaId(seo.slug, kind, digest(`${scope}:${data}`))
    : mediaId(scope, data);
  const alt = seo.name ? arabicImageAlt(seo.name, kind) : undefined;
  return mutate((state) => {
    // Permissions and remaining space can change during encoding or a revision retry.
    const current = currentStaff(state.staff, actor, scope, state.authChanges);

    const registry = state.media ?? [];
    const existing = registry.find((item) => item.id === id);
    if (existing) {
      if (existing.scope !== scope || existing.data !== data)
        throw new HttpError(409, "راجع سجل صور المتجر.");
      return { id, created: false, alt: existing.alt ?? alt, filename: `${id}.webp` };
    }
    const next = [...registry, { id, scope, data, alt, width, height }];
    if (Buffer.byteLength(JSON.stringify(next)) > maxRegistryBytes)
      throw new HttpError(409, "مساحة صور المتجر ممتلئة.");
    state.media = next;
    audit(state, current.name, "media.uploaded", id);
    return { id, created: true, alt, filename: `${id}.webp` };
  });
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
    throw new HttpError(413, "الفيديو أكبر من ١ ميجابايت. اختار Loop قصير مضغوط.");
  const data = bytes.toString("base64");
  const id = seo.slug
    ? `${seo.slug}-printing-egypt-video-${digest(`catalog:${data}`).slice(0, 8)}`
    : mediaId("catalog", data);
  const alt = seo.name ? `فيديو توضيحي ل${seo.name} من مطبعتي` : undefined;
  return mutate((state) => {
    const current = currentStaff(state.staff, actor, "catalog", state.authChanges);
    const registry = state.media ?? [];
    const existing = registry.find((item) => item.id === id);
    if (existing) {
      if (existing.data !== data) throw new HttpError(409, "راجع سجل وسائط المتجر.");
      return { id, created: false, alt: existing.alt ?? alt, filename: `${id}.${isWebm ? "webm" : "mp4"}` };
    }
    const next = [...registry, { id, scope: "catalog" as const, data, kind: "video" as const, mime, alt }];
    if (Buffer.byteLength(JSON.stringify(next)) > maxRegistryBytes)
      throw new HttpError(409, "مساحة وسائط المتجر ممتلئة.");
    state.media = next;
    audit(state, current.name, "media.video_uploaded", id);
    return { id, created: true, alt, filename: `${id}.${isWebm ? "webm" : "mp4"}` };
  });
}

export function publishedMedia({ config }: State, { id, scope }: StoreMedia) {
  if (scope === "catalog")
    return config.products.some(
      (product) =>
        (product.active || product.inquiries) &&
        (product.image === id || product.gallery?.includes(id) ||
          product.video?.src === `/api/v1/media/${id}` ||
          product.video?.poster === `/api/v1/media/${id}`),
    );
  const home = config.settings.home;
  return (
    (home?.heroImage === id && !home.hidden?.includes("hero")) ||
    (home?.promoImage === id && !home.hidden?.includes("promo"))
  );
}

export function readStoreMedia(state: State, id: string) {
  const item = state.media?.find((record) => record.id === id);
  if (
    !item ||
    (item.scope !== "settings" && item.scope !== "catalog") ||
    typeof item.data !== "string" ||
    !item.data ||
    Buffer.byteLength(item.data, "base64") > (item.kind === "video" ? maxVideoBytes : maxWebpBytes) ||
    (mediaId(item.scope, item.data) !== id &&
      !id.endsWith(`-${digest(`${item.scope}:${item.data}`).slice(0, 8)}`))
  )
    return;
  return item;
}
