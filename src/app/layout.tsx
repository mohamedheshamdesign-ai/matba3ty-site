import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "مطبعتي | اطبع على ذوقك", template: "%s | مطبعتي" },
  description:
    "مطبوعات تليق بشغلك. كروت شخصية وفلايرات وتغليف، بمقاسات وخامات تختارها بنفسك.",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
