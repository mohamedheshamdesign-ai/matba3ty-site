import { readFileSync } from "node:fs";
import type { NextConfig } from "next";
import redirects from "./redirects.json";
import { validHostedMode } from "./src/lib/deployment-policy";
import { platforms } from "./src/lib/tracking/platforms";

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

// Public pages may load the measuring tools the owner can switch on in the
// dashboard. The list is fixed, so a number saved there works without a new
// build, and no saved text can ever add a host. Private pages allow nothing
// from outside: no order code or dashboard screen shares a page with a tracker.
const hostsOf = (kind: "script" | "connect" | "img" | "frame") =>
  [...new Set(Object.values(platforms).flatMap(({ hosts }) => hosts[kind] ?? []))].join(" ");
const outside = { script: hostsOf("script"), connect: hostsOf("connect"), img: hostsOf("img"), frame: hostsOf("frame") };
const nothing = { script: "", connect: "", img: "", frame: "" };
const policy = (open: typeof outside) => ({
  key: "Content-Security-Policy",
  value: `default-src 'self'; script-src 'self' 'unsafe-inline' ${process.env.NODE_ENV === "development" ? "'unsafe-eval'" : ""} ${open.script}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: ${open.img}; font-src 'self'; connect-src 'self' ${open.connect}; ${open.frame ? `frame-src ${open.frame}; ` : ""}frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`,
});
const privatePages = "admin|api|auth|setup|track|account|checkout|orders";

// Written by scripts/decode-product-images.mjs just before dev and build.
const mediaVersion = (() => {
  try { return readFileSync("public/shop/version.txt", "utf8").trim(); } catch { return ""; }
})();

const config: NextConfig = {
  env: { NEXT_PUBLIC_MEDIA_VERSION: mediaVersion },
  // Serve the already-small WebP originals directly in every mode:
  // Vercel image transformations hit 100% of the free-plan limit
  // (2026-12-22) and uncached sizes errored. Product photos ship at
  // ~40-50KB, so the optimizer bought little and cost quota. No paid
  // upgrade; re-enable only with a plan/quota decision by the owner.
  images: { unoptimized: true },
  poweredByHeader: false,
  devIndicators: false,
  // Keep the canonical and share tags in the initial head. A fast navigation
  // can otherwise retain streamed category tags in the product page body.
  // Every visitor and checker gets them there, not only known bots.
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
        ],
      },
      { source: `/((?!(?:${privatePages})(?:/|$)).*)`, headers: [policy(staging ? nothing : outside)] },
      { source: `/:place(${privatePages})/:path*`, headers: [policy(nothing)] },
      { source: "/shop/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      // The address carries this build's version, so this file never changes.
      // Any other version is an older or newer page and keeps the one-day rule.
      ...(mediaVersion ? [{ source: "/shop/:path*", has: [{ type: "query" as const, key: "v", value: mediaVersion }], headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }] : []),
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
    ];
  },
};
export default config;
