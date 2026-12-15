import type { MetadataRoute } from "next";
import { previewOnly } from "@/lib/discoverability";
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/api/v1/media/"],
      disallow: ["/api/"],
    },
    sitemap: !previewOnly && process.env.SITE_URL
      ? new URL('/sitemap.xml',process.env.SITE_URL).href
      : undefined,
  };
}
