import type { MetadataRoute } from "next";
import { listCategories, listProducts } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.matba3ty.store").replace(/\/$/, "");
  const now = new Date();
  const staticPages = [
    "",
    "/products",
    "/quote",
    "/about",
    "/design",
    "/business",
    "/contact",
    "/privacy",
    "/terms",
  ].map((path) => ({
    url: `${base}${path}`,
    lastModified: now,
    changeFrequency: "weekly" as const,
    priority: path === "" ? 1 : 0.7,
  }));

  const categories = listCategories().map((category) => ({
    url: `${base}/products?category=${encodeURIComponent(category.slug)}`,
    lastModified: now,
    changeFrequency: "weekly" as const,
    priority: 0.6,
  }));

  const products = listProducts({ limit: 200 }).map((product) => ({
    url: `${base}/products/${product.slug}`,
    lastModified: new Date(product.updated_at),
    changeFrequency: "weekly" as const,
    priority: 0.8,
  }));

  return [...staticPages, ...categories, ...products];
}
