import type { Metadata, Viewport } from "next";
import { AppStatus } from "@/components/app-status";
import { StagingBanner } from "@/components/staging-banner";
import { isStaging } from "@/lib/staging";
import { isPrelaunch, prelaunchNotice, prelaunchNoticeEn } from "@/lib/prelaunch";
import { previewOnly, site } from '@/lib/discoverability';
import "./globals.css";
import "./counter.css";
import "./print-counter.css";

export const viewport: Viewport = {
  themeColor: "#172039",
  viewportFit: "cover",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: site,
  robots:previewOnly ? {index:false} : undefined,
  appleWebApp: { capable: true, title: isStaging() ? "مطبعتي تجريبي" : "مطبعتي", statusBarStyle: "default" },
  icons: { icon: "/shop/icon-192.png", apple: "/shop/icon-180.png" },
  title: { default: "مطبعتي | اطبع على ذوقك", template: "%s | مطبعتي" },
  description:
    "مطبوعات تليق بشغلك. كروت شخصية وفلايرات وتغليف، بمقاسات وخامات تختارها بنفسك.",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl" data-scroll-behavior="smooth">
      <head>
        <link rel="manifest" href="/manifest.webmanifest" />
        <link
          rel="preload"
          href="/fonts/arabic-bold.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/arabic-regular.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body className={isStaging() ? "private-preview" : undefined}>
        {isStaging() && <StagingBanner />}
        {isPrelaunch() && <aside className="prelaunch-notice" aria-label="مرحلة الإطلاق الأولي"><div className="container"><p><strong>إطلاق أولي · </strong>{prelaunchNotice}</p><p lang="en" dir="ltr">{prelaunchNoticeEn}</p></div></aside>}
        <AppStatus />
        {children}
      </body>
    </html>
  );
}
