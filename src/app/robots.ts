import type { MetadataRoute } from "next";
import { previewOnly } from "@/lib/discoverability";
import { isStaging } from "@/lib/staging";
import { isPrelaunch } from "@/lib/prelaunch";
export default function robots(): MetadataRoute.Robots {
  if (isStaging()) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: [{
      userAgent: "*",
      allow: ["/", "/api/v1/media/"],
      disallow: ["/api/", "/admin", "/cart", "/track"],
    }, ...(isPrelaunch() ? [{ userAgent: "GPTBot", disallow: "/" }] : [])],
    sitemap: !previewOnly && process.env.SITE_URL
      ? new URL('/sitemap.xml',process.env.SITE_URL).href
      : undefined,
  };
}
