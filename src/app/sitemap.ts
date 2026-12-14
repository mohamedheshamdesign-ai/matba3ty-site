import type { MetadataRoute } from "next";
import { readState } from "@/lib/storage";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!process.env.SITE_URL) return [];
  const base = process.env.SITE_URL;
  const { config } = await readState();
  const products = config.products.filter(
    (item) => item.active || item.inquiries,
  );
  return [
    "",
    "/guide",
    "/policies",
    "/contact",
    "/about",
    "/quote",
    "/en",
    ...config.categories
      .filter((c) =>
        products.some(
          (p) => p.categoryId === c.id || p.otherCategories.includes(c.id),
        ),
      )
      .map((c) => `/?category=${c.id}`),
    ...products.map((item) => `/products/${item.slug}`),
  ].map((route) => ({ url: `${base}${route}` }));
}
