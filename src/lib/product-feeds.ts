import "server-only";
import { startingPriceInfo } from "./discovery";
import { isApprovedSlug } from "./approved-prices";
import { approvedStart, shownStart } from "./price-approval";
import { isShown } from "./product-visibility";
import { ownPictures, wrongMainPictures } from "./product-image";
import { fixProductName } from "./display-text";
import { site } from "./discoverability";
import type { ShopConfig } from "./schema";

// The product lists ad platforms read. A product enters only when what the ad
// will say is true: it is on the shop, its price was approved as it stands,
// and its picture shows that product and no other.

type Product = ShopConfig["products"][number];
export interface FeedItem {
  id: string; title: string; description: string; link: string; image: string; imageId: string;
  price: string; category: string;
}
export type FeedReason = "hidden" | "quote" | "price" | "waiting" | "picture" | "shared" | "wrong";
export const feedReasons: Record<FeedReason, string> = {
  hidden: "مخفي من المتجر",
  quote: "بعرض سعر، ومفيش سعر ثابت نعلن بيه",
  price: "من غير سعر",
  waiting: "سعره لسه مستني موافقتك في «مراجعة الأسعار»",
  picture: "من غير صورة",
  shared: "صورته الأساسية نفس صورة منتج تاني",
  wrong: "صورته الأساسية لمنتج مختلف",
};

const mainPicture = (product: Product) => ownPictures(product)[0] ?? "";
function approvedPrice(config: ShopConfig, product: Product) {
  // «يبدأ من» is not a price somebody can order at, approved or not.
  if (product.saleMode === "quote") return null;
  return config.settings.pricesVerified || isApprovedSlug(product.slug) ? shownStart(config, product) : approvedStart(config, product);
}
/** «كروت شخصية – 100 كارت»: the price is for a pack, so the title says which. */
const packOf = ({ quantity, basis }: NonNullable<ReturnType<typeof startingPriceInfo>>) =>
  quantity ? `${quantity} ${/\d دفتر/.test(basis ?? "") ? "دفتر" : "قطعة"}` : (basis ?? "").replace(/^لأصغر اختيار:?\s*/, "").slice(0, 60);

export function productFeed(config: ShopConfig): { items: FeedItem[]; left: { id: string; name: string; reason: FeedReason }[] } {
  const shown = config.products.filter(isShown), items: FeedItem[] = [], left: { id: string; name: string; reason: FeedReason }[] = [];
  const uses = new Map<string, number>();
  for (const product of shown) uses.set(mainPicture(product), (uses.get(mainPicture(product)) ?? 0) + 1);
  for (const product of shown) {
    const name = fixProductName(product.name), picture = mainPicture(product), price = approvedPrice(config, product);
    const reason: FeedReason | undefined = product.saleMode === "quote" ? "quote"
      : !shownStart(config, product) ? "price" : !price ? "waiting"
      : !picture ? "picture" : wrongMainPictures.includes(product.id) ? "wrong" : uses.get(picture)! > 1 ? "shared" : undefined;
    if (reason || !price) { left.push({ id: product.id, name, reason: reason ?? "waiting" }); continue; }
    const pack = packOf(price);
    items.push({
      id: product.id, title: (pack ? `${name} – ${pack}` : name).slice(0, 150),
      description: (product.shortDescription || product.description || `${name} من مطبعتي`).replace(/\s+/g, " ").trim().slice(0, 1000),
      link: new URL(`/products/${product.slug}`, site).href,
      image: new URL(`/feeds/image/${picture}.jpg`, site).href, imageId: picture,
      price: `${price.price.toFixed(2)} EGP`, category: config.categories.find((item) => item.id === product.categoryId)?.name ?? "",
    });
  }
  for (const product of config.products) if (!isShown(product)) left.push({ id: product.id, name: fixProductName(product.name), reason: "hidden" });
  return { items, left };
}

/** A cell that starts like a formula would run in a spreadsheet. */
const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;
export function feedCsv(items: FeedItem[], kind: "meta" | "tiktok"): string {
  const columns = [kind === "meta" ? "id" : "sku_id", "title", "description", "availability", "condition", "price", "link", "image_link", "brand", "product_type"];
  const rows = items.map((item) => [item.id, item.title, item.description, "in stock", "new", item.price, item.link, item.image, "مطبعتي", item.category]);
  return [columns, ...rows].map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
const xml = (value: string) => value.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD]/g, "")
  .replace(/[<>&"']/g, (sign) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[sign]!);
export function feedXml(items: FeedItem[]): string {
  const tag = (name: string, value: string) => `<${name}>${xml(value)}</${name}>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>${tag("title", "مطبعتي Matba3ty")}${tag("link", site.href)}${tag("description", "مطبوعات من مطبعتي")}\n${
    items.map((item) => `<item>${tag("g:id", item.id)}${tag("g:title", item.title)}${tag("g:description", item.description)}${tag("g:link", item.link)}${tag("g:image_link", item.image)}${
      tag("g:availability", "in_stock")}${tag("g:condition", "new")}${tag("g:price", item.price)}${tag("g:brand", "مطبعتي")}${tag("g:identifier_exists", "no")}${tag("g:product_type", item.category)}</item>`).join("\n")}\n</channel></rss>\n`;
}
/** Five minutes near the reader: a saved price reaches the platforms on
 * their next visit, and their visits never load the shop. */
export const feedHeaders = (type: string) => ({
  "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "public, max-age=0, s-maxage=300", "X-Robots-Tag": "noindex",
});
