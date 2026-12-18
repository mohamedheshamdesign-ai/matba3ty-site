import type { MetadataRoute } from "next";
import { previewOnly } from "@/lib/discoverability";
import { isStaging } from "@/lib/staging";
export default function robots(): MetadataRoute.Robots {
  if (isStaging()) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: [{
      userAgent: "*",
      allow: ["/", "/api/v1/media/", "/llms.txt"],
      disallow: ["/api/", "/admin", "/cart", "/track"],
    }],
    sitemap: !previewOnly && process.env.SITE_URL
      ? new URL('/sitemap.xml',process.env.SITE_URL).href
      : undefined,
  };
}
