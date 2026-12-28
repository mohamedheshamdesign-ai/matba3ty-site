import type { MetadataRoute } from "next";
import { previewOnly } from "@/lib/discoverability";
import { isStaging } from "@/lib/staging";
export default function robots(): MetadataRoute.Robots {
  if (isStaging()) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: [{
      userAgent: "*",
      allow: ["/", "/api/v1/media/", "/llms.txt"],
      // Cart and tracking say "noindex" in the page itself, which a crawler
      // can only read when it is allowed to open them.
      disallow: ["/api/", "/admin"],
    }],
    sitemap: !previewOnly && process.env.SITE_URL
      ? new URL('/sitemap.xml',process.env.SITE_URL).href
      : undefined,
  };
}
