import type { NextConfig } from "next";
import redirects from "./redirects.json";
import { validHostedMode } from "./src/lib/deployment-policy";

const staging = process.env.NEXT_PUBLIC_MATBA3TY_STAGING === "true";
const prelaunch = process.env.NEXT_PUBLIC_MATBA3TY_PRELAUNCH === "true";
const localDemo = process.env.MATBA3TY_DEMO === "true" && !staging && !prelaunch &&
  ((process.env.VERCEL === "1" && process.env.VERCEL_ENV === "preview" &&
    process.env.NETLIFY === undefined && process.env.CONTEXT === undefined) ||
   [process.env.NETLIFY, process.env.CONTEXT, process.env.VERCEL, process.env.VERCEL_ENV]
    .every(value => value === undefined));
if (!localDemo && !validHostedMode(staging, prelaunch)) throw new Error(
  "Invalid hosted deployment mode: Vercel Production requires NEXT_PUBLIC_MATBA3TY_PRELAUNCH=true and NEXT_PUBLIC_MATBA3TY_STAGING=false in Production scope; " +
  "Vercel Preview requires NEXT_PUBLIC_MATBA3TY_STAGING=true and NEXT_PUBLIC_MATBA3TY_PRELAUNCH=false in Preview scope; " +
  "MATBA3TY_DEMO is allowed only on a branch-scoped Vercel Preview with staging and prelaunch off; NETLIFY and CONTEXT must be absent on Vercel.");
if (prelaunch && staging) throw new Error("Private preview and public pre-launch builds are separate");
if (!prelaunch && (process.env.PRELAUNCH_PROJECT_REF || process.env.PRELAUNCH_SERVICE_ROLE_KEY))
  throw new Error("Pre-launch credentials require a pre-launch build");
if (!staging && (process.env.STAGING_PROJECT_REF || process.env.STAGING_SERVICE_ROLE_KEY || process.env.STAGING_PASSWORD)) {
  throw new Error("Staging credentials require a staging build");
}

// ANL-02: CSP opens only for analytics vendors the owner actually
// configured via env; with no IDs set the policy stays self-only.
const analyticsCsp = (() => {
  const script: string[] = [], connect: string[] = [], img: string[] = [], frame: string[] = [];
  if (process.env.NEXT_PUBLIC_GTM_ID) {
    script.push("https://www.googletagmanager.com");
    connect.push("https://www.googletagmanager.com");
    img.push("https://www.googletagmanager.com");
    frame.push("https://www.googletagmanager.com");
  }
  if (process.env.NEXT_PUBLIC_GA4_ID) {
    script.push("https://www.googletagmanager.com");
    connect.push("https://www.google-analytics.com", "https://analytics.google.com", "https://www.googletagmanager.com");
    img.push("https://www.google-analytics.com", "https://www.googletagmanager.com");
  }
  if (process.env.NEXT_PUBLIC_META_PIXEL_ID) {
    script.push("https://connect.facebook.net");
    connect.push("https://www.facebook.com");
    img.push("https://www.facebook.com");
  }
  const join = (hosts: string[]) => [...new Set(hosts)].join(" ");
  return { script: join(script), connect: join(connect), img: join(img), frame: join(frame) };
})();

const config: NextConfig = {
  // Only the private staging draft serves unoptimized photography behind
  // its access gate; the public site uses the image optimizer so every
  // product photo ships responsive sizes automatically. Production sizes
  // are a subset of the Next.js defaults with a 31-day cache, so already
  // cached variants stay valid and Vercel image transformations (free-plan
  // limit) are not burned on repeated resizes of already-small WebP photos.
  images: staging
    ? { unoptimized: true }
    : {
        formats: ["image/webp"],
        deviceSizes: [640, 828, 1080, 1920],
        imageSizes: [128, 256, 384],
        minimumCacheTTL: 2678400, // 31 days
      },
  poweredByHeader: false,
  devIndicators: false,
  // Keep the canonical and share tags in the initial head. A fast navigation
  // can otherwise retain streamed category tags in the product page body.
  htmlLimitedBots: /.*/,
  experimental: { globalNotFound: true },
  outputFileTracingRoot: process.cwd(),
  turbopack: { root: process.cwd() },
  serverExternalPackages: ["exceljs"],
  outputFileTracingIncludes: {
    "/*": ["./src/lib/vendor/*.js", "./src/lib/vendor/package.json",
      ...(staging || prelaunch ? ["./node_modules/@img/sharp-linux-x64/**/*", "./node_modules/@img/sharp-libvips-linux-x64/**/*"] : []),
    ],
  },
  async redirects() {
    const legacy = redirects.map((entry: { source: string; destination: string }) => ({
      ...entry,
      statusCode: 301,
    }));
    const site = process.env.SITE_URL;
    if (
      process.env.NODE_ENV === "development" &&
      process.env.MATBA3TY_DEMO === "true" &&
      site && /^http:\/\/127\.0\.0\.1:\d+\/?$/.test(site)
    ) {
      // Keep local demo pages and form submissions on the same origin.
      return [
        {
          source: "/:path*",
          has: [{ type: "host", value: "localhost" }],
          destination: `${new URL(site).origin}/:path*`,
          permanent: false,
        },
        ...legacy,
      ];
    }
    return legacy;
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          ...(staging ? [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive, nosnippet" }] : []),
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: `default-src 'self'; script-src 'self' 'unsafe-inline' ${process.env.NODE_ENV === "development" ? "'unsafe-eval'" : ""} ${analyticsCsp.script}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: ${analyticsCsp.img}; font-src 'self'; connect-src 'self' ${analyticsCsp.connect}; ${analyticsCsp.frame ? `frame-src ${analyticsCsp.frame}; ` : ""}frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`,
          },
        ],
      },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
    ];
  },
};
export default config;
