import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic } from "next/font/google";
import "./globals.css";

const ibmPlexSansArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-arabic",
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://www.matba3ty.store";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "مطبعتي | طباعة ورقيات وبانرات في مصر",
    template: "%s | مطبعتي",
  },
  description:
    "مطبعتي — منصة طباعة عربية للمنتجات المطبوعة والتصميم: بطاقات عمل، فلايرات، تغليف، بانرات وهدايا دعائية.",
  applicationName: "مطبعتي",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "ar_EG",
    siteName: "مطبعتي",
    title: "مطبعتي | طباعة ورقيات وبانرات",
    description:
      "اطلب احتياجات شركتك المطبوعة: بطاقات عمل، فلايرات، تغليف، بانرات وهدايا دعائية.",
    images: [
      {
        url: "/brand/matba3ty-logo.png",
        width: 1080,
        height: 1080,
        alt: "مطبعتي",
        type: "image/png",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "مطبعتي | طباعة ورقيات وبانرات",
    description:
      "اطلب احتياجات شركتك المطبوعة: بطاقات عمل، فلايرات، تغليف، بانرات وهدايا دعائية.",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#0A2540",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`${ibmPlexSansArabic.variable} h-full antialiased`}
    >
      <body
        className={`${ibmPlexSansArabic.className} flex min-h-full flex-col bg-surface`}
      >
        {children}
      </body>
    </html>
  );
}
