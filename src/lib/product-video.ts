// Product motion (2026-12-23 studio round, completed for all 147
// products): short illustrative archetype loops on product pages only — never on cards. Bundled files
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

/** Bundled loops keyed by product id (and slug aliases where they differ). */
export const bundledVideos: Record<string, ProductVideo> = {
  "a-frame-signs": motion("sign-board-loop", "فيديو توضيحي للافتة مطبوعة من مطبعتي"),
  "acrylic-photo-prints": motion("poster-canvas-loop", "فيديو توضيحي لبوستر وكانفس مطبوع من مطبعتي"),
  "acrylic-signs": motion("sign-board-loop", "فيديو توضيحي للافتة مطبوعة من مطبعتي"),
  "appointment": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "aprons": motion("apparel-loop", "فيديو توضيحي لملابس مطبوعة من مطبعتي"),
  "award-shields": motion("sign-board-loop", "فيديو توضيحي للافتة مطبوعة من مطبعتي"),
  "barcode-labels": motion("label-tag-loop", "فيديو توضيحي لليبل وتاج مطبوع من مطبعتي"),
  "binding-services": motion("notebook-calendar-loop", "فيديو توضيحي لنوت بوك وتقويم مطبوع من مطبعتي"),
  "booklets-catalogues": motion("notebook-calendar-loop", "فيديو توضيحي لنوت بوك وتقويم مطبوع من مطبعتي"),
  "bookmarks": motion("label-tag-loop", "فيديو توضيحي لليبل وتاج مطبوع من مطبعتي"),
  "bottle-jar-labels": motion("label-tag-loop", "فيديو توضيحي لليبل وتاج مطبوع من مطبعتي"),
  "branded-backpacks": motion("bags-loop", "فيديو توضيحي لشنطة مطبوعة من مطبعتي"),
  "branded-pencils": motion("promo-loop", "فيديو توضيحي لمنتجات دعائية مطبوعة من مطبعتي"),
  "branded-tech": motion("promo-loop", "فيديو توضيحي لمنتجات دعائية مطبوعة من مطبعتي"),
  "bubble-mailers": motion("envelope-mailer-loop", "فيديو توضيحي لظرف ومغلف مطبوع من مطبعتي"),
  "business-cards": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "car-magnets-decals": motion("stickers-loop", "فيديو توضيحي لاستيكر مطبوع بيتقشر من مطبعتي"),
  "coasters": motion("promo-loop", "فيديو توضيحي لمنتجات دعائية مطبوعة من مطبعتي"),
  "desk-calendars": motion("notebook-calendar-loop", "فيديو توضيحي لنوت بوك وتقويم مطبوع من مطبعتي"),
  "die-cut-stickers": motion("stickers-loop", "فيديو توضيحي لاستيكر مطبوع بيتقشر من مطبعتي"),
  "door-hangers": motion("label-tag-loop", "فيديو توضيحي لليبل وتاج مطبوع من مطبعتي"),
  "dtf-transfer-sheets": motion("wrap-tape-loop", "فيديو توضيحي لورق تغليف وشريط مطبوع من مطبعتي"),
  "embroidered-caps": motion("apparel-loop", "فيديو توضيحي لملابس مطبوعة من مطبعتي"),
  "envelope-seals": motion("stickers-loop", "فيديو توضيحي لاستيكر مطبوع بيتقشر من مطبعتي"),
  "event-favors": motion("box-rotation", "فيديو توضيحي لعلبة مطبوعة بتلف من مطبعتي"),
  "event-invitations": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "event-wristbands": motion("lanyard-loop", "فيديو توضيحي لحبل بطاقة مطبوع من مطبعتي"),
  "fabric-banners": motion("poster-canvas-loop", "فيديو توضيحي لبوستر وكانفس مطبوع من مطبعتي"),
  "feather-flags": motion("roll-up-loop", "فيديو توضيحي لرول أب مطبوع من مطبعتي"),
  "floor-decals": motion("stickers-loop", "فيديو توضيحي لاستيكر مطبوع بيتقشر من مطبعتي"),
  "flyers": motion("flyers-loop", "فيديو توضيحي لفلاير مطبوع من مطبعتي"),
  "foam-board-signs": motion("sign-board-loop", "فيديو توضيحي للافتة مطبوعة من مطبعتي"),
  "folded-business-cards": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "food-boxes": motion("box-rotation", "فيديو توضيحي لعلبة مطبوعة بتلف من مطبعتي"),
  "framed-photo-prints": motion("poster-canvas-loop", "فيديو توضيحي لبوستر وكانفس مطبوع من مطبعتي"),
  "fridge-magnets": motion("promo-loop", "فيديو توضيحي لمنتجات دعائية مطبوعة من مطبعتي"),
  "gift-certificates": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "gift-tags": motion("label-tag-loop", "فيديو توضيحي لليبل وتاج مطبوع من مطبعتي"),
  "greeting-cards": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "guest-books": motion("notebook-calendar-loop", "فيديو توضيحي لنوت بوك وتقويم مطبوع من مطبعتي"),
  "hang-tags": motion("label-tag-loop", "فيديو توضيحي لليبل وتاج مطبوع من مطبعتي"),
  "hoodies": motion("apparel-loop", "فيديو توضيحي لملابس مطبوعة من مطبعتي"),
  "id-cards": motion("lanyard-loop", "فيديو توضيحي لحبل بطاقة مطبوع من مطبعتي"),
  "instruction-cards": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "invoice-books": motion("notebook-calendar-loop", "فيديو توضيحي لنوت بوك وتقويم مطبوع من مطبعتي"),
  "keychains": motion("promo-loop", "فيديو توضيحي لمنتجات دعائية مطبوعة من مطبعتي"),
  "light-box": motion("sign-board-loop", "فيديو توضيحي للافتة مطبوعة من مطبعتي"),
  "logo-tablecloths": motion("apparel-loop", "فيديو توضيحي لملابس مطبوعة من مطبعتي"),
  "loyalty-cards": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "magnetic-calendars": motion("notebook-calendar-loop", "فيديو توضيحي لنوت بوك وتقويم مطبوع من مطبعتي"),
  "mailer-boxes": motion("box-rotation", "فيديو توضيحي لعلبة مطبوعة بتلف من مطبعتي"),
  "metal-signs": motion("sign-board-loop", "فيديو توضيحي للافتة مطبوعة من مطبعتي"),
  "mouse-pads": motion("promo-loop", "فيديو توضيحي لمنتجات دعائية مطبوعة من مطبعتي"),
  "neon-signs": motion("sign-board-loop", "فيديو توضيحي للافتة مطبوعة من مطبعتي"),
  "nfc-cards": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "non-woven-bags": motion("bags-loop", "فيديو توضيحي لشنطة مطبوعة من مطبعتي"),
  "notepads": motion("notebook-calendar-loop", "فيديو توضيحي لنوت بوك وتقويم مطبوع من مطبعتي"),
  "packaging-tape": motion("wrap-tape-loop", "فيديو توضيحي لورق تغليف وشريط مطبوع من مطبعتي"),
  "paper-cups": motion("bottle-cup-loop", "فيديو توضيحي لزجاجة وكوب مطبوع من مطبعتي"),
  "paper-mailers": motion("envelope-mailer-loop", "فيديو توضيحي لظرف ومغلف مطبوع من مطبعتي"),
  "paper-placemats": motion("wrap-tape-loop", "فيديو توضيحي لورق تغليف وشريط مطبوع من مطبعتي"),
  "perfect-bound-books": motion("notebook-calendar-loop", "فيديو توضيحي لنوت بوك وتقويم مطبوع من مطبعتي"),
  "phone-cases": motion("promo-loop", "فيديو توضيحي لمنتجات دعائية مطبوعة من مطبعتي"),
  "photo-magnets-keychains": motion("promo-loop", "فيديو توضيحي لمنتجات دعائية مطبوعة من مطبعتي"),
  "photo-prints": motion("poster-canvas-loop", "فيديو توضيحي لبوستر وكانفس مطبوع من مطبعتي"),
  "photo-textiles": motion("apparel-loop", "فيديو توضيحي لملابس مطبوعة من مطبعتي"),
  "pillow-gift-boxes": motion("box-rotation", "فيديو توضيحي لعلبة مطبوعة بتلف من مطبعتي"),
  "pizza-boxes": motion("box-rotation", "فيديو توضيحي لعلبة مطبوعة بتلف من مطبعتي"),
  "place-cards": motion("folded-brochure-loop", "فيديو توضيحي لبروشور ومنيو مطبوع من مطبعتي"),
  "polo-shirts": motion("apparel-loop", "فيديو توضيحي لملابس مطبوعة من مطبعتي"),
  "poly-mailers": motion("envelope-mailer-loop", "فيديو توضيحي لظرف ومغلف مطبوع من مطبعتي"),
  "pop-up-stand": motion("roll-up-loop", "فيديو توضيحي لرول أب مطبوع من مطبعتي"),
  "postcards": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "printed-mugs": motion("mugs-loop", "فيديو توضيحي لمج مطبوع بيلف من مطبعتي"),
  "printed-plastic-bags": motion("bags-loop", "فيديو توضيحي لشنطة مطبوعة من مطبعتي"),
  "printed-ribbon": motion("wrap-tape-loop", "فيديو توضيحي لورق تغليف وشريط مطبوع من مطبعتي"),
  "printed-tshirts": motion("apparel-loop", "فيديو توضيحي لملابس مطبوعة من مطبعتي"),
  "printing-boxes": motion("box-rotation", "فيديو توضيحي لعلبة مطبوعة بتلف من مطبعتي"),
  "printing-brochures": motion("folded-brochure-loop", "فيديو توضيحي لبروشور ومنيو مطبوع من مطبعتي"),
  "printing-calendars": motion("notebook-calendar-loop", "فيديو توضيحي لنوت بوك وتقويم مطبوع من مطبعتي"),
  "printing-envelopes": motion("envelope-mailer-loop", "فيديو توضيحي لظرف ومغلف مطبوع من مطبعتي"),
  "printing-invitations": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "printing-lanyards": motion("lanyard-loop", "فيديو توضيحي لحبل بطاقة مطبوع من مطبعتي"),
  "printing-menus": motion("folded-brochure-loop", "فيديو توضيحي لبروشور ومنيو مطبوع من مطبعتي"),
  "printing-notebooks": motion("notebook-calendar-loop", "فيديو توضيحي لنوت بوك وتقويم مطبوع من مطبعتي"),
  "printing-paper-bags": motion("bags-loop", "فيديو توضيحي لشنطة مطبوعة من مطبعتي"),
  "printing-posters": motion("poster-canvas-loop", "فيديو توضيحي لبوستر وكانفس مطبوع من مطبعتي"),
  "printing-roll-up": motion("roll-up-loop", "فيديو توضيحي لرول أب مطبوع من مطبعتي"),
  "promotional-pens": motion("promo-loop", "فيديو توضيحي لمنتجات دعائية مطبوعة من مطبعتي"),
  "pvc-signs": motion("sign-board-loop", "فيديو توضيحي للافتة مطبوعة من مطبعتي"),
  "qr-code-cards": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "qr-menu-stands": motion("folded-brochure-loop", "فيديو توضيحي لبروشور ومنيو مطبوع من مطبعتي"),
  "qr-stickers": motion("stickers-loop", "فيديو توضيحي لاستيكر مطبوع بيتقشر من مطبعتي"),
  "rack-cards": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "receipt-books": motion("notebook-calendar-loop", "فيديو توضيحي لنوت بوك وتقويم مطبوع من مطبعتي"),
  "rigid-gift-boxes": motion("box-rotation", "فيديو توضيحي لعلبة مطبوعة بتلف من مطبعتي"),
  "rip-flyers": motion("flyers-loop", "فيديو توضيحي لفلاير مطبوع من مطبعتي"),
  "roll-labels": motion("label-tag-loop", "فيديو توضيحي لليبل وتاج مطبوع من مطبعتي"),
  "sealing-stickers": motion("stickers-loop", "فيديو توضيحي لاستيكر مطبوع بيتقشر من مطبعتي"),
  "sebaa-invitations": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "sheet-labels": motion("label-tag-loop", "فيديو توضيحي لليبل وتاج مطبوع من مطبعتي"),
  "shipping-boxes": motion("box-rotation", "فيديو توضيحي لعلبة مطبوعة بتلف من مطبعتي"),
  "shipping-labels": motion("label-tag-loop", "فيديو توضيحي لليبل وتاج مطبوع من مطبعتي"),
  "shop-bag-design": motion("design-process-loop", "فيديو توضيحي لعملية التصميم في مطبعتي"),
  "shop-catalogue-design": motion("design-process-loop", "فيديو توضيحي لعملية التصميم في مطبعتي"),
  "shop-certificates-printing": motion("poster-canvas-loop", "فيديو توضيحي لبوستر وكانفس مطبوع من مطبعتي"),
  "shop-custom-boxes-design": motion("design-process-loop", "فيديو توضيحي لعملية التصميم في مطبعتي"),
  "shop-educational-notes-printing": motion("notebook-calendar-loop", "فيديو توضيحي لنوت بوك وتقويم مطبوع من مطبعتي"),
  "shop-facebook-design": motion("design-process-loop", "فيديو توضيحي لعملية التصميم في مطبعتي"),
  "shop-instagram-design": motion("design-process-loop", "فيديو توضيحي لعملية التصميم في مطبعتي"),
  "shop-logo-design": motion("design-process-loop", "فيديو توضيحي لعملية التصميم في مطبعتي"),
  "shop-notebook-covers-printing": motion("notebook-calendar-loop", "فيديو توضيحي لنوت بوك وتقويم مطبوع من مطبعتي"),
  "shop-print-design": motion("design-process-loop", "فيديو توضيحي لعملية التصميم في مطبعتي"),
  "shop-printing-banners": motion("poster-canvas-loop", "فيديو توضيحي لبوستر وكانفس مطبوع من مطبعتي"),
  "shop-printing-canvas": motion("poster-canvas-loop", "فيديو توضيحي لبوستر وكانفس مطبوع من مطبعتي"),
  "shop-printing-flex": motion("poster-canvas-loop", "فيديو توضيحي لبوستر وكانفس مطبوع من مطبعتي"),
  "shop-printing-letterheads": motion("flyers-loop", "فيديو توضيحي لفلاير مطبوع من مطبعتي"),
  "shop-printing-prescriptions": motion("flyers-loop", "فيديو توضيحي لفلاير مطبوع من مطبعتي"),
  "shop-printing-presentation-folders": motion("folded-brochure-loop", "فيديو توضيحي لبروشور ومنيو مطبوع من مطبعتي"),
  "shop-printing-seethrough": motion("stickers-loop", "فيديو توضيحي لاستيكر مطبوع بيتقشر من مطبعتي"),
  "shop-printing-stickers": motion("stickers-loop", "فيديو توضيحي لاستيكر مطبوع بيتقشر من مطبعتي"),
  "shop-printing-vinyl": motion("poster-canvas-loop", "فيديو توضيحي لبوستر وكانفس مطبوع من مطبعتي"),
  "shop-rubber-stamps": motion("promo-loop", "فيديو توضيحي لمنتجات دعائية مطبوعة من مطبعتي"),
  "shop-visual-identity": motion("design-process-loop", "فيديو توضيحي لعملية التصميم في مطبعتي"),
  "spin-wheel": motion("promo-loop", "فيديو توضيحي لمنتجات دعائية مطبوعة من مطبعتي"),
  "square-business-cards": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "static-clings": motion("stickers-loop", "فيديو توضيحي لاستيكر مطبوع بيتقشر من مطبعتي"),
  "sticky-notes": motion("notebook-calendar-loop", "فيديو توضيحي لنوت بوك وتقويم مطبوع من مطبعتي"),
  "table-tents": motion("folded-brochure-loop", "فيديو توضيحي لبروشور ومنيو مطبوع من مطبعتي"),
  "tabletop-rollup": motion("roll-up-loop", "فيديو توضيحي لرول أب مطبوع من مطبعتي"),
  "takeaway-bags": motion("bags-loop", "فيديو توضيحي لشنطة مطبوعة من مطبعتي"),
  "thank-you": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "tickets-vouchers": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "tissue-paper": motion("wrap-tape-loop", "فيديو توضيحي لورق تغليف وشريط مطبوع من مطبعتي"),
  "tote-bags": motion("bags-loop", "فيديو توضيحي لشنطة مطبوعة من مطبعتي"),
  "tumblers-bottles": motion("bottle-cup-loop", "فيديو توضيحي لزجاجة وكوب مطبوع من مطبعتي"),
  "uniforms": motion("apparel-loop", "فيديو توضيحي لملابس مطبوعة من مطبعتي"),
  "uv-dtf-stickers": motion("stickers-loop", "فيديو توضيحي لاستيكر مطبوع بيتقشر من مطبعتي"),
  "wall-calendars": motion("notebook-calendar-loop", "فيديو توضيحي لنوت بوك وتقويم مطبوع من مطبعتي"),
  "wall-graphics": motion("poster-canvas-loop", "فيديو توضيحي لبوستر وكانفس مطبوع من مطبعتي"),
  "waterproof-roll-labels": motion("label-tag-loop", "فيديو توضيحي لليبل وتاج مطبوع من مطبعتي"),
  "wedding-invitations": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "welcome-boards": motion("sign-board-loop", "فيديو توضيحي للافتة مطبوعة من مطبعتي"),
  "window-stickers": motion("stickers-loop", "فيديو توضيحي لاستيكر مطبوع بيتقشر من مطبعتي"),
  "wrapping-paper": motion("wrap-tape-loop", "فيديو توضيحي لورق تغليف وشريط مطبوع من مطبعتي"),
  "x-banner": motion("roll-up-loop", "فيديو توضيحي لرول أب مطبوع من مطبعتي"),
  "yard-signs": motion("sign-board-loop", "فيديو توضيحي للافتة مطبوعة من مطبعتي"),
  "printing-business-cards": motion("business-cards-loop", "فيديو توضيحي لكارت مطبوع بيتقلب وش وضهر من مطبعتي"),
  "printing-flyers": motion("flyers-loop", "فيديو توضيحي لفلاير مطبوع من مطبعتي"),
  "printing-stickers": motion("stickers-loop", "فيديو توضيحي لاستيكر مطبوع بيتقشر من مطبعتي"),
};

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
