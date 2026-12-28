import { isShown } from "./product-visibility";
import type { ShopConfig } from "./schema";

type Product = ShopConfig["products"][number];

/** The products the owner chose for the first launch (handwritten lists,
 * 2026-12-28). Everything else becomes a draft and is finished after launch.
 * Only the dashboard action below uses this list: nothing hides on its own,
 * and the owner can publish or archive any product at any time. */
export const LAUNCH_PRODUCT_IDS: ReadonlySet<string> = new Set([
  // Cards
  "business-cards", "appointment", "id-cards", "printing-invitations",
  // Flyers and menus. Flyers and brochures are two separate products.
  "flyers", "printing-brochures", "printing-menus", "door-hangers",
  // Paper and office
  "printing-letterheads", "printing-envelopes", "printing-presentation-folders",
  "printing-notebooks", "printing-calendars", "booklets-catalogues",
  "invoice-books", "receipt-books", "printing-prescriptions",
  "certificates-printing", "rubber-stamps",
  "notebook-covers-printing", "educational-notes-printing",
  // Stickers
  "printing-stickers", "die-cut-stickers", "printing-vinyl", "printing-seethrough",
  // Packaging
  "printing-boxes", "printing-paper-bags",
  // Large format
  "printing-roll-up", "printing-banners", "printing-flex", "printing-canvas", "feather-flags",
  // Design services
  "visual-identity", "logo-design", "print-design", "custom-boxes-design",
  "catalogue-design", "bag-design", "facebook-design", "instagram-design",
]);

/** Shown products that are not part of the first launch. */
export const outsideLaunch = (products: Product[]) =>
  products.filter((product) => isShown(product) && !LAUNCH_PRODUCT_IDS.has(product.id));

/** The same list with the rest turned into drafts. No product data is lost. */
export const keepLaunchOnly = (products: Product[]): Product[] => {
  const rest = new Set(outsideLaunch(products).map((product) => product.id));
  return products.map((product) =>
    rest.has(product.id) ? { ...product, active: false, inquiries: false, hidden: true } : product);
};
