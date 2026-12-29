// Product motion: short illustrative loops on product pages only, never on
// cards. A clip appears only on a product it actually shows (owner, 29 December
// 2026); a product without a clip of its own shows none. Bundled files
// live in public/shop/motion, decoded at build from
// assets/product-videos/*.b64 (same text-only repo tooling as images).
// The owner can replace/disable any of them per product from the
// dashboard (product.video); an owner upload wins over the bundled loop,
// and enabled:false hides motion for that product entirely.

export interface ProductVideo {
  src: string;
  poster: string;
  alt: string;
}

export interface OwnerVideo {
  src?: string;
  poster?: string;
  alt?: string;
  enabled?: boolean;
}

const motion = (name: string, alt: string): ProductVideo => ({
  src: `${process.env.NEXT_PUBLIC_MEDIA_BASE_URL ?? ""}/shop/motion/${name}.mp4`,
  poster: `${process.env.NEXT_PUBLIC_MEDIA_BASE_URL ?? ""}/shop/motion/${name}-poster.webp`,
  alt,
});

export const SHOW_BUNDLED_MOTION: boolean = true;

/** Each clip, what it shows, and the only products that is true for. Every
 * clip was watched on 29 December 2026. Clips that mix several products
 * (promo, sign-board, label-tag, notebook-calendar, poster-canvas,
 * folded-brochure, envelope-mailer, wrap-tape, bottle-cup, apparel, roll-up)
 * are left out, because no single product page can use them honestly.
 * Before adding an id here, open the clip and look for that product. */
export const clipSubjects: readonly { clip: string; alt: string; shows: readonly string[] }[] = [
  { clip: "business-cards-loop", alt: "فيديو توضيحي لكروت شخصية مطبوعة من مطبعتي", shows: ["business-cards", "printing-business-cards"] },
  { clip: "flyers-loop", alt: "فيديو توضيحي لفلاير مطبوع من مطبعتي", shows: ["flyers", "printing-flyers"] },
  { clip: "sticker-loop", alt: "فيديو توضيحي لاستيكرات مطبوعة من مطبعتي", shows: ["printing-stickers"] },
  { clip: "stickers-loop", alt: "فيديو توضيحي لاستيكرات مطبوعة على شيت من مطبعتي", shows: ["sheet-labels"] },
  { clip: "die-cut-loop", alt: "فيديو توضيحي لاستيكرات مقصوصة على الشكل من مطبعتي", shows: ["die-cut-stickers"] },
  { clip: "box-rotation", alt: "فيديو توضيحي لعلبة مطبوعة بتلف من مطبعتي", shows: ["printing-boxes", "custom-boxes-design"] },
  { clip: "bags-loop", alt: "فيديو توضيحي لشنطة ورق مطبوعة من مطبعتي", shows: ["printing-paper-bags", "bag-design"] },
  { clip: "booklet-loop", alt: "فيديو توضيحي لكتالوج مطبوع مفتوح من مطبعتي", shows: ["booklets-catalogues", "catalogue-design"] },
  { clip: "brochure-loop", alt: "فيديو توضيحي لبروشور مطوي من مطبعتي", shows: ["printing-brochures"] },
  { clip: "menu-loop", alt: "فيديو توضيحي لمنيو مطبوع من مطبعتي", shows: ["printing-menus"] },
  { clip: "calendar-loop", alt: "فيديو توضيحي لنتيجة مكتب مطبوعة من مطبعتي", shows: ["printing-calendars", "desk-calendars"] },
  { clip: "invitation-loop", alt: "فيديو توضيحي لدعوة فرح مطبوعة من مطبعتي", shows: ["printing-invitations", "wedding-invitations"] },
  { clip: "notebook-loop", alt: "فيديو توضيحي لنوت بوك سلك مطبوع من مطبعتي", shows: ["printing-notebooks"] },
  { clip: "id-card-loop", alt: "فيديو توضيحي لكارنيه بحبل من مطبعتي", shows: ["id-cards"] },
  { clip: "lanyard-loop", alt: "فيديو توضيحي لحبل بطاقة مطبوع من مطبعتي", shows: ["printing-lanyards"] },
  { clip: "mugs-loop", alt: "فيديو توضيحي لمج مطبوع بيلف من مطبعتي", shows: ["printed-mugs"] },
  { clip: "roll-up-stand-loop", alt: "فيديو توضيحي لرول أب واقف من مطبعتي", shows: ["printing-roll-up"] },
  { clip: "banner-loop", alt: "فيديو توضيحي لبانر متعلق من مطبعتي", shows: ["printing-banners"] },
  { clip: "flex-loop", alt: "فيديو توضيحي ليافطة فليكس مطبوعة من مطبعتي", shows: ["printing-flex"] },
  { clip: "canvas-loop", alt: "فيديو توضيحي للوحة كانفس مطبوعة من مطبعتي", shows: ["printing-canvas"] },
  { clip: "see-through-loop", alt: "فيديو توضيحي لسي ثرو على إزاز من مطبعتي", shows: ["printing-seethrough"] },
  { clip: "vinyl-loop", alt: "فيديو توضيحي لفينيل على إزاز محل من مطبعتي", shows: ["printing-vinyl"] },
  { clip: "feather-flag-loop", alt: "فيديو توضيحي لعلم ريشة مطبوع من مطبعتي", shows: ["feather-flags"] },
  { clip: "door-hanger-loop", alt: "فيديو توضيحي لعلاقة باب مطبوعة من مطبعتي", shows: ["door-hangers"] },
  { clip: "letterhead-loop", alt: "فيديو توضيحي لورق رسمي مطبوع من مطبعتي", shows: ["printing-letterheads"] },
  { clip: "envelope-loop", alt: "فيديو توضيحي لأظرف مطبوعة من مطبعتي", shows: ["printing-envelopes"] },
  { clip: "folder-loop", alt: "فيديو توضيحي لفولدر مطبوع من مطبعتي", shows: ["printing-presentation-folders"] },
  { clip: "prescription-loop", alt: "فيديو توضيحي لروشتات مطبوعة من مطبعتي", shows: ["printing-prescriptions"] },
  { clip: "invoice-loop", alt: "فيديو توضيحي لدفتر فواتير مطبوع من مطبعتي", shows: ["invoice-books"] },
  { clip: "receipt-loop", alt: "فيديو توضيحي لدفتر إيصالات مطبوع من مطبعتي", shows: ["receipt-books"] },
  { clip: "certificate-loop", alt: "فيديو توضيحي لشهادة تقدير مطبوعة من مطبعتي", shows: ["certificates-printing"] },
  { clip: "stamp-loop", alt: "فيديو توضيحي لختم وورق مختوم من مطبعتي", shows: ["rubber-stamps"] },
  { clip: "identity-loop", alt: "فيديو توضيحي لهوية بصرية على مطبوعات من مطبعتي", shows: ["visual-identity", "logo-design", "print-design"] },
  { clip: "social-loop", alt: "فيديو توضيحي لتصميم سوشيال ميديا على موبايل من مطبعتي", shows: ["facebook-design", "instagram-design"] },
];

/** Bundled loops keyed by product id. */
export const bundledVideos: Record<string, ProductVideo> = Object.fromEntries(
  clipSubjects.flatMap(({ clip, alt, shows }) => shows.map((id) => [id, motion(clip, alt)])),
);

/** Blender rotation renders used where they exist for packaging products. */
export const bundledRotations: Record<string, ProductVideo> = {};

export function resolveProductVideo(product: {
  id: string;
  slug?: string;
  name: string;
  video?: OwnerVideo;
}): ProductVideo | undefined {
  const owner = product.video;
  if (owner?.enabled === false) return undefined;
  if (owner?.src) {
    return {
      src: owner.src,
      poster: owner.poster ?? "",
      alt: owner.alt?.trim() || `فيديو توضيحي ل${product.name} من مطبعتي`,
    };
  }
  if (!SHOW_BUNDLED_MOTION) return undefined;
  return (
    bundledVideos[product.id] ??
    (product.slug ? bundledVideos[product.slug] : undefined)
  );
}

export function resolveRotation(product: {
  id: string;
  slug?: string;
}): ProductVideo | undefined {
  if (!SHOW_BUNDLED_MOTION) return undefined;
  return (
    bundledRotations[product.id] ??
    (product.slug ? bundledRotations[product.slug] : undefined)
  );
}

/** Dashboard upload budget: one short loop, never a heavy file. */
export const MAX_VIDEO_BYTES = 1024 * 1024;
export const VIDEO_MIME_TYPES = ["video/mp4", "video/webm"] as const;

export function videoSeoName(slug: string): string {
  const clean = slug.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return `${clean}-printing-egypt-video`;
}
