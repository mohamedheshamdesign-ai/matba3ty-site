// Automatic image SEO pipeline: any image uploaded in the dashboard (or
// added in code) gets a descriptive filename, Arabic alt text, WebP
// compression and responsive sizes with no manual step. The upload route
// stores the SEO name/alt on the media record; the sitemap lists the
// descriptive URL; Next's image optimizer derives responsive variants
// from the stored original via the sizes attribute.

/** Descriptive filename base from a product slug/name, e.g.
 * "printing-business-cards" -> "business-cards-printing-egypt". */
export function seoImageBase(slugOrName: string): string {
  const cleaned = slugOrName
    .toLowerCase()
    .replace(/^printing-/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");
  const base = cleaned || "matba3ty-printing";
  return base.includes("egypt") ? base : `${base}-printing-egypt`;
}

export type ImageKind = "main" | "detail" | "size" | "extra";

/** Arabic alt text generated from the product name and image kind. */
export function arabicImageAlt(productName: string, kind: ImageKind = "main"): string {
  const name = productName.trim() || "مطبوعات";
  if (kind === "detail") return `تفاصيل قريبة لخامة وتشطيب ${name} من مطبعتي`;
  if (kind === "size") return `دليل مقاس ${name} من مطبعتي`;
  if (kind === "extra") return `${name} — صورة إضافية من مطبعتي`;
  // Grammar by product kind: design services are not «مطبوعة», and a name
  // that already says مطبوعة/مطبوع must not repeat it («علب مطبوعة مطبوعة»).
  if (name.startsWith("تصميم")) return `${name} من مطبعتي في مصر`;
  if (/مطبو(عة|ع|عات)/.test(name)) return `${name} من مطبعتي في مصر`;
  return `${name} مطبوعة من مطبعتي في مصر`;
}

/** Full SEO media id: descriptive base + kind + short content hash, so
 * the served filename itself describes the image, e.g.
 * business-cards-printing-egypt-main-a1b2c3d4.webp */
export function seoMediaId(slugOrName: string, kind: ImageKind, hash: string): string {
  // Shorten the name, never the hash: the hash is what proves the content.
  const ending = `-${kind}-${hash.slice(0, 8)}`;
  return seoImageBase(slugOrName).slice(0, 70 - ending.length).replace(/-+$/, "") + ending;
}
