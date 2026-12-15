import type { NextConfig } from "next";
import redirects from "./redirects.json";

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // Keep the canonical and share tags in the initial head. A fast navigation
  // can otherwise retain streamed category tags in the product page body.
  htmlLimitedBots: /.*/,
  outputFileTracingRoot: process.cwd(),
  turbopack: { root: process.cwd() },
  serverExternalPackages: ["exceljs"],
  outputFileTracingIncludes: {
    "/*": ["./src/lib/vendor/*.js", "./src/lib/vendor/package.json"],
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
    ];
  },
};
export default config;
