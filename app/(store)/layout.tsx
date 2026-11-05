import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { getCartItemCount } from "@/lib/cart";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = {
  title: {
    default: "مطبعتي | طباعة ورقيات وبانرات في مصر",
    template: "%s | مطبعتي",
  },
};

export default async function StoreLayout({ children }: LayoutProps<"/">) {
  const [cartCount, settings] = await Promise.all([
    getCartItemCount(),
    Promise.resolve(getSettings()),
  ]);

  return (
    <>
      <a href="#main-content" className="skip-link">
        تجاوز إلى المحتوى الرئيسي
      </a>
      <SiteHeader
        cartCount={cartCount}
        siteName={settings.siteName || "مطبعتي"}
      />
      <main id="main-content" tabIndex={-1} className="flex-1">
        {children}
      </main>
      <SiteFooter settings={settings} />
    </>
  );
}
