// A real-looking picture for each choice, so the customer sees the paper,
// the shine or the size before reading about it. The pictures are our own
// renders (scripts/blender/choice_images.py): thickness and proportions are
// true to scale. A choice with no matching picture simply shows its name.

import { imagePath, versioned } from "@/lib/product-image";

const MEDIA = `${process.env.NEXT_PUBLIC_MEDIA_BASE_URL ?? ""}/shop/choices`;
const PAPERS = [60, 70, 80, 90, 100, 115, 120, 130, 150, 170, 200, 250];
const CARDS = [300, 350];

/** Small, medium and large of one box kind. Boxes that are not listed show
 * their size as words: another kind's picture would be a wrong promise. */
const BOX_KIND: Record<string, string> = {
  "printing-boxes": "box", "pizza-boxes": "pizza", "mailer-boxes": "mailer", "shipping-boxes": "shipping",
  "pillow-gift-boxes": "pillow", "rigid-gift-boxes": "rigid", "food-boxes": "food",
};
/** The banner on a wall stands for these only. Canvas, stickers for glass and
 * tablecloths use the size drawing under the choices. */
const WALL_BANNERS = new Set(["shop-printing-banners", "printing-banners", "shop-printing-flex", "printing-flex", "fabric-banners"]);

/** One side or two, drawn on the product itself. The rest are card-like and
 * keep the business card. */
const SIDES_KIND: Record<string, string> = {
  "id-cards": "idcard", flyers: "flyer", "printing-menus": "menu", "printing-brochures": "brochure",
  "shop-notebook-covers-printing": "cover", "shop-educational-notes-printing": "notes",
  "shop-printing-presentation-folders": "folder", "shop-printing-prescriptions": "rx",
};

const BY_ID: Record<string, string> = {
  "one-side": "one-side", "two-sides": "two-sides",
  "no-lamination": "lamination-none", "matte-lamination": "lamination-matte", "gloss-lamination": "lamination-gloss",
  "paper-coated": "paper-coated",
  "sticker-paper": "sticker-paper", "sticker-vinyl": "sticker-vinyl", "sticker-transparent": "sticker-transparent", "sticker-laminated": "sticker-laminated",
  "flex-standard": "flex-standard", "flex-laminated": "flex-laminated", mesh: "mesh", fabric: "fabric",
  "size-1x1": "size-1x1", "size-2x1": "size-2x1", "size-3x1": "size-3x1", "size-4x2": "size-4x2", "size-6x3": "size-6x3",
  "rollup-80x200": "rollup-80x200", "rollup-85x200": "rollup-85x200", "rollup-100x200": "rollup-100x200", "rollup-120x200": "rollup-120x200", "rollup-150x200": "rollup-150x200",
  "pages-16": "pages-16", "pages-32": "pages-32", "pages-48": "pages-48", "pages-64": "pages-64",
};

/** The picture's weight must be the real one, give or take a few grams. */
function near(weights: number[], gsm: number) {
  const best = weights.reduce((a, b) => (Math.abs(b - gsm) < Math.abs(a - gsm) ? b : a));
  return Math.abs(best - gsm) <= 5 ? best : undefined;
}

export function choicePicture(groupId: string, value: { id: string; label: string }, productSlug = ""): string | undefined {
  if (/^size-\dx\d$/.test(value.id) && !WALL_BANNERS.has(productSlug)) return undefined;
  if ((value.id === "one-side" || value.id === "two-sides") && Object.hasOwn(SIDES_KIND, productSlug))
    return `${SIDES_KIND[productSlug]}-${value.id === "one-side" ? "one" : "two"}`;
  if (Object.hasOwn(BY_ID, value.id)) return BY_ID[value.id];
  if (/^bag-[sml]$/.test(value.id)) {
    if (/box/.test(productSlug)) return BOX_KIND[productSlug] && value.id.replace("bag", BOX_KIND[productSlug]);
    return /bag/.test(productSlug) ? value.id : undefined;
  }
  const gsm = /paper/.test(groupId) ? Number(value.label.match(/(\d{2,3})\s*(?:جرام|جم)/)?.[1]) : 0;
  if (!gsm) return undefined;
  const card = near(CARDS, gsm);
  if (card) return `card-paper-${card}`;
  const paper = near(PAPERS, gsm);
  return paper ? `paper-${paper}` : undefined;
}

export function ChoiceArt({ groupId, value, productSlug }: {
  groupId: string;
  value: { id: string; label: string; image?: string };
  productSlug?: string;
}) {
  // The product's own picture, set in the dashboard, wins over the shared one.
  if (value.image) {
    const path = imagePath(value.image);
    return (
      <picture>
        {/* Someone who asked for less movement gets the first frame. */}
        {/-moving-[a-f0-9]{8}$/.test(value.image) && <source media="(prefers-reduced-motion: reduce)" srcSet={`${path}?w=400`} />}
        <img className="choice-art" src={path} alt="" width={480} height={320} loading="lazy" decoding="async" />
      </picture>
    );
  }
  const name = choicePicture(groupId, value, productSlug);
  // The label beside it already says what this is, so the picture is silent.
  // eslint-disable-next-line @next/next/no-img-element
  return name ? <img className="choice-art" src={versioned(`${MEDIA}/${name}.webp`)} alt="" width={480} height={320} loading="lazy" decoding="async" /> : null;
}
