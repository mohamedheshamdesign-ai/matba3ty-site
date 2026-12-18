import "server-only";
import type { Staff } from "./schema";
import { currentStaff, digest, HttpError } from "./security";
import { audit, mutate, type State } from "./storage";

export type StoreMedia = {
  id: string;
  scope: "settings" | "catalog";
  data: string;
};

const maxWebpBytes = 200 * 1024;
const maxRegistryBytes = 4 * 1024 * 1024;

// Only these public/shop/*.webp basenames are shared between scopes.
const bundled = new Set([
  "appointment-cards",
  "bag-design",
  "catalogue-design",
  "certificates-printing",
  "custom-boxes-design",
  "educational-notes-printing",
  "facebook-design",
  "instagram-design",
  "logo-design",
  "notebook-covers-printing",
  "print-design",
  "printing-banners",
  "printing-boxes",
  "printing-brochures",
  "printing-calendars",
  "printing-invitations",
  "printing-menus",
  "printing-notebooks",
  "printing-paper-bags",
  "printing-posters",
  "printing-roll-up",
  "printing-business-cards",
  "printing-canvas",
  "printing-flex",
  "printing-flyers",
  "printing-letterheads",
  "printing-prescriptions",
  "printing-presentation-folders",
  "printing-seethrough",
  "printing-stickers",
  "printing-vinyl",
  "rubber-stamps",
  "thank-you-cards",
  "visual-identity",
]);

export function checkImages(
  state: State,
  ids: string[],
  scope: StoreMedia["scope"],
): void {
  for (const id of new Set(ids)) {
    if (id === "" || bundled.has(id)) continue;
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
      if (webp.length <= maxWebpBytes) return webp.toString("base64");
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

export async function saveStoreMedia(
  actor: Staff,
  scope: StoreMedia["scope"],
  bytes: Buffer,
  mime: string,
) {
  const data = await encodeImage(bytes, mime);
  const id = mediaId(scope, data);
  return mutate((state) => {
    // Permissions and remaining space can change during encoding or a revision retry.
    const current = currentStaff(state.staff, actor, scope, state.authChanges);

    const registry = state.media ?? [];
    const existing = registry.find((item) => item.id === id);
    if (existing) {
      if (existing.scope !== scope || existing.data !== data)
        throw new HttpError(409, "راجع سجل صور المتجر.");
      return { id, created: false };
    }
    const next = [...registry, { id, scope, data }];
    if (Buffer.byteLength(JSON.stringify(next)) > maxRegistryBytes)
      throw new HttpError(409, "مساحة صور المتجر ممتلئة.");
    state.media = next;
    audit(state, current.name, "media.uploaded", id);
    return { id, created: true };
  });
}

export function publishedMedia({ config }: State, { id, scope }: StoreMedia) {
  if (scope === "catalog")
    return config.products.some(
      (product) =>
        (product.active || product.inquiries) &&
        (product.image === id || product.gallery?.includes(id)),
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
    Buffer.byteLength(item.data, "base64") > maxWebpBytes ||
    mediaId(item.scope, item.data) !== id
  )
    return;
  return item;
}
