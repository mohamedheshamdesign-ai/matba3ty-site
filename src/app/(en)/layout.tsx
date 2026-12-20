import { RootDocument, rootMetadata, rootViewport } from "@/components/root-document";
import "../globals.css";
import "../counter.css";
import "../print-counter.css";
import "../vistaprint-demo.css";

export const viewport = rootViewport;
export const metadata = rootMetadata;

export default function EnglishRootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <RootDocument lang="en" dir="ltr">
      {/* The shop chrome (header/footer) is Arabic; tag and lay it out as
          such while the document itself is English LTR. English article
          content re-declares lang="en" dir="ltr" inside. */}
      <div lang="ar" dir="rtl">
        {children}
      </div>
    </RootDocument>
  );
}
