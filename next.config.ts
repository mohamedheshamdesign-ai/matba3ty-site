import type { NextConfig } from "next";

/**
 * A deliberately conservative CSP.
 *
 * Next.js ships inline hydration/bootstrap scripts and inline style tags, so
 * `'unsafe-inline'` is required for script/style unless we move to nonces.
 * Everything else is locked down: no third-party scripts, no framing, no
 * plugins, forms can only post back to this site. That still blocks the most
 * common injected-payload and clickjacking paths.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "frame-src 'none'",
].join("; ");

const SENSITIVE_PATHS = [
  "/admin/:path*",
  "/order/:path*",
  "/quote/:path*",
  "/cart",
  "/checkout",
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // lucide-react ships large ESM; tree-shaking it can drop tens of KB of JS
    // from every storefront page that renders an icon.
    optimizePackageImports: ["lucide-react"],
  },
  images: {
    // Modern formats only; product images remain served from this origin, so
    // no remotePatterns are configured and the CSP img-src 'self' still holds.
    formats: ["image/avif", "image/webp"],
  },
  async headers() {
    const headers = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
    ];
    // Only ask browsers to force HTTPS in production. Sending HSTS on a local
    // plain-HTTP development host would be ignored by browsers but is noise.
    if (process.env.NODE_ENV === "production") {
      headers.push({ key: "Content-Security-Policy", value: CSP });
      headers.push({
        key: "Strict-Transport-Security",
        value: "max-age=31536000; includeSubDomains",
      });
    }
    return [
      {
        source: "/:path*",
        headers,
      },
      // Customer-specific and staff-only pages must never sit in a shared
      // cache or a browser back/forward cache.
      ...SENSITIVE_PATHS.map((source) => ({
        source,
        headers: [
          {
            key: "Cache-Control",
            value: "private, no-store, max-age=0, must-revalidate",
          },
        ],
      })),
    ];
  },
};

export default nextConfig;
