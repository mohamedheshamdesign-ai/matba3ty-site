import type { NextConfig } from "next";
import redirects from "./redirects.json";
import { validHostedMode } from "./src/lib/deployment-policy";

const staging = process.env.NEXT_PUBLIC_MATBA3TY_STAGING === "true";
const prelaunch = process.env.NEXT_PUBLIC_MATBA3TY_PRELAUNCH === "true";
const localDemo = process.env.MATBA3TY_DEMO === "true" &&
  [process.env.NETLIFY, process.env.CONTEXT, process.env.VERCEL, process.env.VERCEL_ENV]
    .every(value => value === undefined);
if (!localDemo && !validHostedMode(staging, prelaunch)) throw new Error(
  "Invalid hosted deployment mode: Vercel Production requires NEXT_PUBLIC_MATBA3TY_PRELAUNCH=true and NEXT_PUBLIC_MATBA3TY_STAGING=false in Production scope; " +
  "Vercel Preview requires NEXT_PUBLIC_MATBA3TY_STAGING=true and NEXT_PUBLIC_MATBA3TY_PRELAUNCH=false in Preview scope; " +
  "MATBA3TY_DEMO, NETLIFY and CONTEXT must be absent on Vercel.");
if (prelaunch && staging) throw new Error("Private preview and public pre-launch builds are separate");
if (!prelaunch && (process.env.PRELAUNCH_PROJECT_REF || process.env.PRELAUNCH_SERVICE_ROLE_KEY))
  throw new Error("Pre-launch credentials require a pre-launch build");
if (!staging && (process.env.STAGING_PROJECT_REF || process.env.STAGING_SERVICE_ROLE_KEY || process.env.STAGING_PASSWORD)) {
  throw new Error("Staging credentials require a staging build");
}

const config: NextConfig = {
  // Only the private staging draft serves unoptimized photography behind
  // its access gate; the public site uses the image optimizer so every
  // product photo ships responsive sizes automatically.
  ...(staging ? { images: { unoptimized: true } } : {}),
  poweredByHeader: false,
  devIndicators: false,
  // Keep the canonical and share tags in the initial head. A fast navigation
  // can otherwise retain streamed category tags in the product page body.
  htmlLimitedBots: /.*/,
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
            value: `default-src 'self'; script-src 'self' 'unsafe-inline' ${process.env.NODE_ENV === "development" ? "'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`,
          },
        ],
      },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
    ];
  },
};
export default config;
