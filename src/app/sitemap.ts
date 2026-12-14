import type { MetadataRoute } from "next";
import { readState } from "@/lib/storage";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!process.env.SITE_URL) return [];
  const base = process.env.SITE_URL;
  return [
    "",
    "/guide",
    "/policies",
    "/contact",
    "/about",
    ...(await readState()).config.products
      .filter((item) => item.active)
      .map((item) => `/products/${item.slug}`),
  ].map((route) => ({ url: `${base}${route}` }));
}
