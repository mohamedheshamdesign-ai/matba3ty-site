import { RootDocument, rootMetadata, rootViewport } from "@/components/root-document";
import "../globals.css";
import "../counter.css";
import "../print-counter.css";
import "../vistaprint-demo.css";

export const viewport = rootViewport;
export const metadata = rootMetadata;

export default function ArabicRootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <RootDocument lang="ar" dir="rtl">
      {children}
    </RootDocument>
  );
}
