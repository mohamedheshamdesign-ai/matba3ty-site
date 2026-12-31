import { isShown } from "./product-visibility";
import type { ShopConfig } from "./schema";

type Product = ShopConfig["products"][number];

/** The products the owner keeps in the shop (handwritten pages and dashboard
 * screenshots, 31 December 2026; this replaces the list of 28 December). The
 * rest become drafts. Only the dashboard action below uses this list: nothing
 * hides on its own, and any product can be published or archived at any time. */
export const LAUNCH_PRODUCT_IDS: ReadonlySet<string> = new Set([
  // Cards
  "business-cards", "id-cards",
  // Flyers and menus. Flyers and brochures are two separate products.
  "flyers", "printing-brochures", "printing-menus",
  // Paper and office
  "printing-letterheads", "printing-envelopes", "printing-presentation-folders",
  "invoice-books", "printing-prescriptions", "rubber-stamps",
  "booklets-catalogues", "notebook-covers-printing",
  // On no page and in no screenshot: it stays until the owner says otherwise.
  "educational-notes-printing",
  // Stickers
  "printing-stickers", "printing-vinyl", "printing-seethrough",
  // Boxes and bags
  "printing-boxes", "tote-bags",
  // Large format
  "printing-roll-up", "printing-banners", "printing-flex", "printing-canvas",
  // Design services
  "visual-identity", "logo-design", "print-design", "custom-boxes-design",
  "catalogue-design", "bag-design", "facebook-design", "instagram-design",
]);

/** Shown products that are not on that list. */
export const outsideLaunch = (products: Product[]) =>
  products.filter((product) => isShown(product) && !LAUNCH_PRODUCT_IDS.has(product.id));

/** The same list with the rest turned into drafts. No product data is lost. */
export const keepLaunchOnly = (products: Product[]): Product[] => {
  const rest = new Set(outsideLaunch(products).map((product) => product.id));
  return products.map((product) =>
    rest.has(product.id) ? { ...product, active: false, inquiries: false, hidden: true } : product);
};
