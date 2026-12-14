import type { MetadataRoute } from "next";
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/api/", "/cart", "/track"],
    },
    sitemap: process.env.SITE_URL
      ? `${process.env.SITE_URL}/sitemap.xml`
      : undefined,
  };
}
