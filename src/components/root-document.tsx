import type { Metadata, Viewport } from "next";
import { AppStatus } from "@/components/app-status";
import { StagingBanner } from "@/components/staging-banner";
import { isStaging } from "@/lib/staging";
import { previewOnly, site } from "@/lib/discoverability";
import { Analytics } from "@/components/analytics";
import { readTracking } from "@/lib/tracking/settings";
import { FontPreloads } from "@/components/font-preloads";

export const rootViewport: Viewport = {
  themeColor: "#172039",
  viewportFit: "cover",
  width: "device-width",
  initialScale: 1,
};

/** Proof that the domain is the owner's: what was pasted in the dashboard
 * first, then what the hosting settings hold. Next.js writes each token as a
 * plain attribute, so nothing pasted can become markup. */
export function siteVerification(tracking?: unknown): Metadata["verification"] {
  const { meta, google, bing, pinterest, tiktok } = readTracking(tracking).verify;
  const other = Object.fromEntries(Object.entries({
    "msvalidate.01": bing || process.env.NEXT_PUBLIC_BING_VERIFICATION, "facebook-domain-verification": meta,
    "p:domain_verify": pinterest, "tiktok-developers-site-verification": tiktok,
  }).filter((entry): entry is [string, string] => Boolean(entry[1])));
  const code = google || process.env.NEXT_PUBLIC_GSC_VERIFICATION;
  return { ...(code && { google: code }), ...(Object.keys(other).length && { other }) };
}

export const rootMetadata: Metadata = {
  metadataBase: site,
  manifest: "/manifest.webmanifest",
  robots: previewOnly ? { index: false } : undefined,
  appleWebApp: { capable: true, title: isStaging() ? "مطبعتي تجريبي" : "مطبعتي", statusBarStyle: "default" },
  icons: { icon: [{ url: "/shop/logo-dark.svg", type: "image/svg+xml" }, { url: "/shop/icon-192.png", sizes: "192x192", type: "image/png" }], apple: "/shop/icon-180.png" },
  title: { default: "مطبعتي | مطبعة أونلاين في مصر — مطبوعات شغلك من مكان واحد", template: "%s | مطبعتي" },
  description:
    "مطبعتي Matba3ty — مطبعة أونلاين في مصر. كروت شخصية وفلايرات واستيكرز وتغليف وبانرات بأسعار واضحة، واطلب على واتساب. اطبع كل حاجة من مكان واحد.",
  // No canonical here: every indexable page sets its own, and an inherited
  // "/" would tell search engines that cart or tracking pages are the home.
  openGraph: {
    siteName: "مطبعتي Matba3ty",
    locale: "ar_EG",
    type: "website",
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "مطبعتي Matba3ty — مطبوعات شغلك من مكان واحد" }],
  },
  twitter: { card: "summary_large_image" },
  verification: siteVerification(),
};

/** Shared document shell for the two root layouts: Arabic pages render
 * <html lang="ar" dir="rtl">, English pages <html lang="en" dir="ltr">
 * (a11y finding 1), with identical head/body chrome otherwise. */
export function RootDocument({
  lang,
  dir,
  children,
}: Readonly<{ lang: "ar" | "en"; dir: "rtl" | "ltr"; children: React.ReactNode }>) {
  return (
    <html lang={lang} dir={dir} data-scroll-behavior="smooth">
      <body className={isStaging() ? "private-preview" : undefined}>
        <FontPreloads />
        {isStaging() && <StagingBanner />}
        <AppStatus />
        <Analytics enabled={!isStaging()} />
        {children}
      </body>
    </html>
  );
}
