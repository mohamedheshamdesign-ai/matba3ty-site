// Product motion (2026-12-23 studio round): short illustrative loops and
// rotation renders on product pages only — never on cards. Bundled files
// live in public/shop/motion, decoded at build from
// assets/product-videos/*.b64 (same text-only repo tooling as images).
// The owner can replace/disable any of them per product from the
// dashboard (product.video); an owner upload wins over the bundled loop,
// and enabled:false hides motion for that product entirely.

export interface ProductVideo {
  src: string;
  poster: string;
  alt: string;
  /** Interactive 3D model kind, when this product has a tap-to-load viewer. */
  model3d?: "box" | "bag" | "mug" | "roll-up";
}

export interface OwnerVideo {
  src?: string;
  poster?: string;
  alt?: string;
  enabled?: boolean;
}

const motion = (name: string, alt: string, model3d?: ProductVideo["model3d"]): ProductVideo => ({
  src: `/shop/motion/${name}.mp4`,
  poster: `/shop/motion/${name}-poster.webp`,
  alt,
  ...(model3d ? { model3d } : {}),
});

/** Bundled loops keyed by product id (and slug aliases where they differ). */
export const bundledVideos: Record<string, ProductVideo> = {
  "business-cards": motion("business-cards-loop", "فيديو توضيحي لكارت شخصي بيتقلب وش وضهر من مطبعتي"),
  "printing-business-cards": motion("business-cards-loop", "فيديو توضيحي لكارت شخصي بيتقلب وش وضهر من مطبعتي"),
  flyers: motion("flyers-loop", "فيديو توضيحي لفلاير مطبوع بيتفتح من مطبعتي"),
  "printing-flyers": motion("flyers-loop", "فيديو توضيحي لفلاير مطبوع بيتفتح من مطبعتي"),
  "printing-stickers": motion("stickers-loop", "فيديو توضيحي لاستيكر مطبوع بيتقشر من مطبعتي"),
  "die-cut-stickers": motion("stickers-loop", "فيديو توضيحي لاستيكر مطبوع بيتقشر من مطبعتي"),
  "printing-roll-up": motion("roll-up-loop", "فيديو توضيحي لرول أب بيتركب من مطبعتي", "roll-up"),
  "tabletop-rollup": motion("roll-up-loop", "فيديو توضيحي لرول أب بيتركب من مطبعتي", "roll-up"),
  "printing-paper-bags": motion("bags-loop", "فيديو توضيحي لكيس ورقي مطبوع من مطبعتي", "bag"),
  "takeaway-bags": motion("bags-loop", "فيديو توضيحي لكيس مطبوع من مطبعتي", "bag"),
  "non-woven-bags": motion("bags-loop", "فيديو توضيحي لكيس مطبوع من مطبعتي", "bag"),
  "printed-mugs": motion("mugs-loop", "فيديو توضيحي لمج مطبوع بيلف من مطبعتي", "mug"),
  "printing-boxes": motion("box-rotation", "فيديو توضيحي لعلبة مطبوعة بتلف من مطبعتي", "box"),
  "mailer-boxes": motion("box-rotation", "فيديو توضيحي لعلبة مطبوعة بتلف من مطبعتي", "box"),
  "rigid-gift-boxes": motion("box-rotation", "فيديو توضيحي لعلبة هدايا مطبوعة بتلف من مطبعتي", "box"),
  "food-boxes": motion("box-rotation", "فيديو توضيحي لعلبة مطبوعة بتلف من مطبعتي", "box"),
};

/** Blender rotation renders used where they exist for packaging products. */
export const bundledRotations: Record<string, ProductVideo> = {
  "printing-paper-bags": motion("bag-rotation", "فيديو توضيحي لكيس ورقي مطبوع بيلف من مطبعتي", "bag"),
  "printed-mugs": motion("mug-rotation", "فيديو توضيحي لمج مطبوع بيلف من مطبعتي", "mug"),
  "printing-roll-up": motion("roll-up-rotation", "فيديو توضيحي لرول أب بيلف من مطبعتي", "roll-up"),
};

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
  return (
    bundledVideos[product.id] ??
    (product.slug ? bundledVideos[product.slug] : undefined)
  );
}

export function resolveRotation(product: {
  id: string;
  slug?: string;
}): ProductVideo | undefined {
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
