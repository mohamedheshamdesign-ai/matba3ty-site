import studioPhotos from "./studio-photos.json";
import { vistaprintProductSeeds } from "./vistaprint-catalog";

// Product photography v4 (2026-12-18 launch round): every product ships a
// main / detail / third-view gallery with descriptive SEO filenames
// (e.g. business-cards-printing-egypt-main.webp) and Arabic alt text.
// Files live in public/shop, decoded at build from
// assets/product-images/*.webp.b64. Owner-uploaded images get the same
// treatment automatically at upload time (see store-media.ts).

export interface BundledGallery {
  main: string;
  detail: string;
  size: string;
  alt: string;
}

export const bundledGalleries: Record<string, BundledGallery> = {
  "appointment-cards": { main: "appointment-cards-printing-egypt-main", detail: "appointment-cards-printing-egypt-detail", size: "appointment-cards-printing-egypt-size", alt: "كروت مواعيد مطبوعة من مطبعتي في مصر" },
  "bag-design": { main: "paper-bag-design-egypt-main", detail: "paper-bag-design-egypt-detail", size: "paper-bag-design-egypt-size", alt: "تصميم أكياس ورقية من مطبعتي في مصر" },
  "catalogue-design": { main: "catalogue-design-egypt-main", detail: "catalogue-design-egypt-detail", size: "catalogue-design-egypt-size", alt: "تصميم كتالوج من مطبعتي في مصر" },
  "certificates-printing": { main: "certificates-printing-egypt-main", detail: "certificates-printing-egypt-detail", size: "certificates-printing-egypt-size", alt: "شهادات تقدير مطبوعة من مطبعتي في مصر" },
  "custom-boxes-design": { main: "custom-boxes-design-egypt-main", detail: "custom-boxes-design-egypt-detail", size: "custom-boxes-design-egypt-size", alt: "تصميم علب مخصصة من مطبعتي في مصر" },
  "educational-notes-printing": { main: "educational-notes-printing-egypt-main", detail: "educational-notes-printing-egypt-detail", size: "educational-notes-printing-egypt-size", alt: "مذكرات تعليمية مطبوعة من مطبعتي في مصر" },
  "event-wristbands": { main: "event-wristbands-printing-egypt-main", detail: "event-wristbands-printing-egypt-detail", size: "event-wristbands-printing-egypt-size", alt: "أساور فعاليات مطبوعة من مطبعتي في مصر" },
  "facebook-design": { main: "facebook-post-design-egypt-main", detail: "facebook-post-design-egypt-detail", size: "facebook-post-design-egypt-size", alt: "تصميم منشورات فيسبوك من مطبعتي في مصر" },
  "id-cards": { main: "id-cards-printing-egypt-main", detail: "id-cards-printing-egypt-detail", size: "id-cards-printing-egypt-size", alt: "كارنيهات وبطاقة هوية مطبوعة من مطبعتي في مصر" },
  "instagram-design": { main: "instagram-post-design-egypt-main", detail: "instagram-post-design-egypt-detail", size: "instagram-post-design-egypt-size", alt: "تصميم منشورات انستجرام من مطبعتي في مصر" },
  "invoice-books": { main: "invoice-books-printing-egypt-main", detail: "invoice-books-printing-egypt-detail", size: "invoice-books-printing-egypt-size", alt: "دفتر فواتير مطبوعة من مطبعتي في مصر" },
  "light-box": { main: "light-box-sign-egypt-main", detail: "light-box-sign-egypt-detail", size: "light-box-sign-egypt-size", alt: "لايت بوكس مطبوعة من مطبعتي في مصر" },
  "logo-design": { main: "logo-design-egypt-main", detail: "logo-design-egypt-detail", size: "logo-design-egypt-size", alt: "تصميم لوجو من مطبعتي في مصر" },
  "mouse-pads": { main: "mouse-pads-printing-egypt-main", detail: "mouse-pads-printing-egypt-detail", size: "mouse-pads-printing-egypt-size", alt: "ماوس باد مطبوعة من مطبعتي في مصر" },
  "notebook-covers-printing": { main: "notebook-covers-printing-egypt-main", detail: "notebook-covers-printing-egypt-detail", size: "notebook-covers-printing-egypt-size", alt: "أغلفة كشاكيل مطبوعة من مطبعتي في مصر" },
  "pizza-boxes": { main: "pizza-boxes-printing-egypt-main", detail: "pizza-boxes-printing-egypt-detail", size: "pizza-boxes-printing-egypt-size", alt: "علب بيتزا مطبوعة من مطبعتي في مصر" },
  "pop-up-stand": { main: "pop-up-stand-egypt-main", detail: "pop-up-stand-egypt-detail", size: "pop-up-stand-egypt-size", alt: "بوب أب ستاند مطبوعة من مطبعتي في مصر" },
  "print-design": { main: "print-design-egypt-main", detail: "print-design-egypt-detail", size: "print-design-egypt-size", alt: "تصميم مطبوعات من مطبعتي في مصر" },
  "printing-banners": { main: "banners-printing-egypt-main", detail: "banners-printing-egypt-detail", size: "banners-printing-egypt-size", alt: "بانرات مطبوعة من مطبعتي في مصر" },
  "printing-boxes": { main: "boxes-printing-egypt-main", detail: "boxes-printing-egypt-detail", size: "boxes-printing-egypt-size", alt: "علب مطبوعة من مطبعتي في مصر" },
  "printing-brochures": { main: "brochures-printing-egypt-main", detail: "brochures-printing-egypt-detail", size: "brochures-printing-egypt-size", alt: "بروشورات مطبوعة من مطبعتي في مصر" },
  "printing-business-cards": { main: "business-cards-printing-egypt-main", detail: "business-cards-printing-egypt-detail", size: "business-cards-printing-egypt-size", alt: "كروت شخصية مطبوعة من مطبعتي في مصر" },
  "printing-calendars": { main: "calendars-printing-egypt-main", detail: "calendars-printing-egypt-detail", size: "calendars-printing-egypt-size", alt: "نتيجة وتقويم مطبوعة من مطبعتي في مصر" },
  "printing-canvas": { main: "canvas-printing-egypt-main", detail: "canvas-printing-egypt-detail", size: "canvas-printing-egypt-size", alt: "كانفس مطبوع من مطبعتي في مصر" },
  "printing-envelopes": { main: "envelopes-printing-egypt-main", detail: "envelopes-printing-egypt-detail", size: "envelopes-printing-egypt-size", alt: "أظرف مطبوعة من مطبعتي في مصر" },
  "printing-flex": { main: "flex-banner-printing-egypt-main", detail: "flex-banner-printing-egypt-detail", size: "flex-banner-printing-egypt-size", alt: "فليكس مطبوعة من مطبعتي في مصر" },
  "printing-flyers": { main: "flyers-printing-egypt-main", detail: "flyers-printing-egypt-detail", size: "flyers-printing-egypt-size", alt: "فلايرات مطبوعة من مطبعتي في مصر" },
  "printing-invitations": { main: "invitations-printing-egypt-main", detail: "invitations-printing-egypt-detail", size: "invitations-printing-egypt-size", alt: "دعوات مطبوعة من مطبعتي في مصر" },
  "printing-lanyards": { main: "lanyards-printing-egypt-main", detail: "lanyards-printing-egypt-detail", size: "lanyards-printing-egypt-size", alt: "لانيارد مطبوعة من مطبعتي في مصر" },
  "printing-letterheads": { main: "letterheads-printing-egypt-main", detail: "letterheads-printing-egypt-detail", size: "letterheads-printing-egypt-size", alt: "ليترهيد أوراق رسمية مطبوعة من مطبعتي في مصر" },
  "printing-menus": { main: "menus-printing-egypt-main", detail: "menus-printing-egypt-detail", size: "menus-printing-egypt-size", alt: "منيو مطبوعة من مطبعتي في مصر" },
  "printing-notebooks": { main: "notebooks-printing-egypt-main", detail: "notebooks-printing-egypt-detail", size: "notebooks-printing-egypt-size", alt: "نوت بوك مطبوعة من مطبعتي في مصر" },
  "printing-paper-bags": { main: "paper-bags-printing-egypt-main", detail: "paper-bags-printing-egypt-detail", size: "paper-bags-printing-egypt-size", alt: "أكياس ورقية مطبوعة من مطبعتي في مصر" },
  "printing-posters": { main: "posters-printing-egypt-main", detail: "posters-printing-egypt-detail", size: "posters-printing-egypt-size", alt: "بوستر مطبوعة من مطبعتي في مصر" },
  "printing-prescriptions": { main: "prescriptions-printing-egypt-main", detail: "prescriptions-printing-egypt-detail", size: "prescriptions-printing-egypt-size", alt: "روشتات طبية مطبوعة من مطبعتي في مصر" },
  "printing-presentation-folders": { main: "presentation-folders-printing-egypt-main", detail: "presentation-folders-printing-egypt-detail", size: "presentation-folders-printing-egypt-size", alt: "فولدرات مطبوعة من مطبعتي في مصر" },
  "printing-roll-up": { main: "roll-up-banner-printing-egypt-main", detail: "roll-up-banner-printing-egypt-detail", size: "roll-up-banner-printing-egypt-size", alt: "رول أب مطبوعة من مطبعتي في مصر" },
  "printing-seethrough": { main: "see-through-sticker-printing-egypt-main", detail: "see-through-sticker-printing-egypt-detail", size: "see-through-sticker-printing-egypt-size", alt: "سي ثرو مطبوعة من مطبعتي في مصر" },
  "printing-stickers": { main: "stickers-printing-egypt-main", detail: "stickers-printing-egypt-detail", size: "stickers-printing-egypt-size", alt: "استيكرات مطبوعة من مطبعتي في مصر" },
  "printing-vinyl": { main: "vinyl-printing-egypt-main", detail: "vinyl-printing-egypt-detail", size: "vinyl-printing-egypt-size", alt: "فينيل مطبوعة من مطبعتي في مصر" },
  "rubber-stamps": { main: "rubber-stamps-egypt-main", detail: "rubber-stamps-egypt-detail", size: "rubber-stamps-egypt-size", alt: "أختام مطبوعة من مطبعتي في مصر" },
  "thank-you-cards": { main: "thank-you-cards-printing-egypt-main", detail: "thank-you-cards-printing-egypt-detail", size: "thank-you-cards-printing-egypt-size", alt: "كروت شكر مطبوعة من مطبعتي في مصر" },
  "tote-bags": { main: "tote-bags-printing-egypt-main", detail: "tote-bags-printing-egypt-detail", size: "tote-bags-printing-egypt-size", alt: "حقائب قماش مطبوعة من مطبعتي في مصر" },
  "uniforms": { main: "uniforms-printing-egypt-main", detail: "uniforms-printing-egypt-detail", size: "uniforms-printing-egypt-size", alt: "يونيفورم مطبوعة من مطبعتي في مصر" },
  "visual-identity": { main: "visual-identity-design-egypt-main", detail: "visual-identity-design-egypt-detail", size: "visual-identity-design-egypt-size", alt: "هوية بصرية مطبوعة من مطبعتي في مصر" },
  "x-banner": { main: "x-banner-stand-egypt-main", detail: "x-banner-stand-egypt-detail", size: "x-banner-stand-egypt-size", alt: "إكس بانر مطبوعة من مطبعتي في مصر" },
};

// Vistaprint-catalog expansion galleries: main/detail/size in the same
// navy/gold visual system, SEO basenames *-printing-egypt-*.
for (const seed of vistaprintProductSeeds) {
  bundledGalleries[seed.id] = {
    main: `${seed.id}-printing-egypt-main`,
    detail: `${seed.id}-printing-egypt-detail`,
    size: `${seed.id}-printing-egypt-size`,
    alt: seed.imageAlt,
  };
}

// Legacy demo product ids share the canonical product photography.
bundledGalleries["business-cards"] = bundledGalleries["printing-business-cards"];
bundledGalleries["flyers"] = bundledGalleries["printing-flyers"];
bundledGalleries["thank-you"] = bundledGalleries["thank-you-cards"];
bundledGalleries["appointment"] = bundledGalleries["appointment-cards"];

/** Every bundled image basename (main + detail + size for all products). */
export const bundledProductImages = new Set(
  Object.values(bundledGalleries).flatMap((gallery) => [
    gallery.main,
    gallery.detail,
    gallery.size,
  ]),
);

/** Pre-v4 bundled basenames, so stored configs that still point at the old
 * filenames are recognised as bundled (and upgraded by the v4 seeding)
 * instead of being treated as owner uploads. */
export const legacyBundledImages = new Set([
  "appointment-cards", "bag-design", "catalogue-design", "certificates-printing",
  "custom-boxes-design", "educational-notes-printing", "facebook-design",
  "instagram-design", "logo-design", "notebook-covers-printing", "print-design",
  "printing-banners", "printing-boxes", "printing-brochures",
  "printing-business-cards", "printing-calendars", "printing-canvas",
  "printing-flex", "printing-flyers", "printing-invitations",
  "printing-letterheads", "printing-menus", "printing-notebooks",
  "printing-paper-bags", "printing-posters", "printing-prescriptions",
  "printing-presentation-folders", "printing-roll-up", "printing-seethrough",
  "printing-stickers", "printing-vinyl", "rubber-stamps", "thank-you-cards",
  "visual-identity", "printing-envelopes", "invoice-books", "id-cards",
  "printing-lanyards", "tote-bags", "x-banner", "light-box", "pop-up-stand",
  "pizza-boxes", "mouse-pads", "event-wristbands", "uniforms",
]);

export function isBundledImage(id: string): boolean {
  // life-*: prints in real places (life-photos.ts).
  return bundledProductImages.has(id) || /^life-[a-z-]+$/.test(id) || legacyBundledImages.has(id) ||
    [...legacyBundledImages].some(
      (base) => id === `${base}-detail` || id === `${base}-size`,
    );
}

/** Public URL path for any product image id: bundled files are static
 * /shop/*.webp; owner uploads are served by the media route under their
 * descriptive SEO filename. */
export function imagePath(id: string): string {
  if (!id) return "";
  if (isBundledImage(id)) return `${process.env.NEXT_PUBLIC_MEDIA_BASE_URL ?? ""}/shop/${id}.webp`;
  if (id.startsWith("media-")) return `/api/v1/media/${id}`;
  return `/api/v1/media/${id}.webp`;
}

/** Where the important part of a cover sits, in percent from the left and the
 * top. The owner marks it when a picture is cut (product editor). */
export interface ImageFocus { x: number; y: number }

/** Changes when any bundled picture or clip changes (version.txt, made by
 * scripts/decode-product-images.mjs), so a browser may keep them for a year. */
const mediaVersion = process.env.NEXT_PUBLIC_MEDIA_VERSION ? `?v=${process.env.NEXT_PUBLIC_MEDIA_VERSION}` : "";
export const versioned = (path: string) => /\/shop\/[^?]+$/.test(path) ? `${path}${mediaVersion}` : path;

/** What an <img> needs: the picture and its smaller copies, so a 96 point
 * thumbnail never downloads the 1200 pixel file. Pages, feeds and share tags
 * keep the plain address from imagePath(). */
export function imageSources(id: string): { src: string; srcSet?: string } {
  const path = imagePath(id);
  if (!path) return { src: "" };
  if (!isBundledImage(id)) return {
    src: path, srcSet: `${path}?w=400 400w, ${path}?w=800 800w, ${path}?w=1200 1200w`,
  };
  // Another media host is only known to hold the originals.
  if (process.env.NEXT_PUBLIC_MEDIA_BASE_URL) return { src: versioned(path) };
  return {
    src: versioned(path),
    srcSet: [...[320, 640].map((width) => `${versioned(`/shop/w${width}/${id}.webp`)} ${width}w`), `${versioned(path)} 1200w`].join(", "),
  };
}

// Only these two original demo records have a matching bundled photograph
// when the stored image is still empty.
export function productImage(id: string, image: string) {
  if (image) return image;
  return bundledGalleries[id]?.main ?? "";
}

/** The third picture of these products shows something else: a mouse pad page
 * with pens, a cloth bag page with paper bags. Every picture was looked at on
 * 29 December 2026. They stay out until a right one replaces them. */
export const wrongThirdPictures: readonly string[] = [
  // Pens, keychains, mugs, paper bags, T-shirts, plain boxes
  "mouse-pads", "keychains", "promotional-pens", "paper-cups", "coasters", "tumblers-bottles",
  "tote-bags", "hoodies", "pizza-boxes", "wrapping-paper", "food-boxes", "mailer-boxes", "rigid-gift-boxes",
  // Padded envelopes on the page of a thin plastic mailer
  "poly-mailers",
  // Another card, certificate or menu
  "thank-you", "wedding-invitations", "event-invitations", "loyalty-cards", "gift-certificates",
  "table-tents", "event-wristbands", "bookmarks",
  // Two products that show each other
  "printing-posters", "foam-board-signs", "light-box", "acrylic-signs", "desk-calendars", "wall-calendars",
  // A sticker sheet where the product is a roll or a window, and the reverse
  "roll-labels", "waterproof-roll-labels", "bottle-jar-labels", "window-stickers", "sheet-labels",
  // Canvas and loose photo prints
  "photo-prints", "photo-magnets-keychains",
];
/** The cover of these products shows a near neighbour: boxes that share one
 * picture, a bubble mailer for a plastic one, a hang tag for a gift tag. They
 * stay on the shop, but no ad may use them until a right cover replaces them. */
export const wrongMainPictures: readonly string[] = [
  "poly-mailers", "gift-tags", "mailer-boxes", "rigid-gift-boxes", "food-boxes",
  "waterproof-roll-labels", "bottle-jar-labels", "event-invitations", "photo-magnets-keychains",
];
const notThisProduct = new Set(wrongThirdPictures.map((id) => bundledGalleries[id].size));

/** The pictures of a product in order, cover first, without the wrong ones. */
export function ownPictures(product: { id: string; image?: string; gallery?: string[] }): string[] {
  return [productImage(product.id, product.image ?? ""), ...(product.gallery ?? [])].filter(
    (image, index, all) => image && !notThisProduct.has(image) && all.indexOf(image) === index,
  );
}

/** Launch products photographed in the Blender studio (28 December 2026).
 * Their third picture is another angle of the product, not a size guide. */
const studioAngles = new Set(Object.values(studioPhotos).flat().map((name) => `${name}-size`));

export type GalleryKind = "main" | "detail" | "size" | "extra";

export interface GalleryImage {
  id: string;
  kind: GalleryKind;
  label: string;
  alt: string;
}

/** File names ending in "-size" are an old habit: none shows a measurement
 * (scripts/derive-product-gallery.py). A real guide is marked by the owner. */
export function galleryKind(image: string): GalleryKind {
  if (image.endsWith("-detail")) return "detail";
  return "extra";
}

/** Ordered gallery for a product page: main image first, then the stored
 * gallery entries (detail close-up, another view, or owner additions).
 * Degrades to just the main image when no gallery is stored. Alt text is
 * always descriptive Arabic, generated from the product name when the
 * owner has not written their own. */
export function productGallery(product: {
  id: string;
  name: string;
  image?: string;
  imageAlt?: string;
  gallery?: string[];
  sizeGuide?: string;
}): GalleryImage[] {
  return ownPictures(product).map((image, index) => {
    const kind = index === 0 ? "main" : image === product.sizeGuide ? "size" : galleryKind(image);
    const bundledThird = isBundledImage(image) && image.endsWith("-size");
    const label =
      kind === "main"
        ? "الصورة الرئيسية"
        : kind === "detail"
          ? "تفاصيل قريبة"
          : kind === "size"
            ? "دليل المقاس"
            : studioAngles.has(image) ? "من زاوية تانية"
              : bundledThird ? "صورة إضافية" : `صورة إضافية ${index + 1}`;
    const alt =
      kind === "main"
        ? product.imageAlt?.trim() ||
          bundledGalleries[product.id]?.alt ||
          `${product.name} مطبوعة من مطبعتي في مصر`
        : kind === "detail"
          ? `تفاصيل قريبة لخامة وتشطيب ${product.name} من مطبعتي`
          : kind === "size"
            ? `دليل مقاس ${product.name} من مطبعتي`
            : studioAngles.has(image) ? `${product.name} من زاوية تانية، تصميم للتوضيح`
              : bundledThird ? `${product.name} — صورة إضافية من مطبعتي` : `${product.name} — صورة إضافية ${index + 1} من مطبعتي`;
    return { id: image, kind, label, alt };
  });
}

/** Derived gallery filenames for a bundled main image, or [] when the
 * image is owner-uploaded / unknown (no derived files exist for it). */
export function derivedGalleryImages(image: string): string[] {
  for (const gallery of Object.values(bundledGalleries))
    if (gallery.main === image) return [gallery.detail, gallery.size];
  return [];
}
