import { RootDocument, rootMetadata, rootViewport } from "@/components/root-document";
import "../v2.css";

export const viewport = rootViewport;
export const metadata = rootMetadata;

export default function EnglishRootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <RootDocument lang="en" dir="ltr">
      {children}
    </RootDocument>
  );
}
