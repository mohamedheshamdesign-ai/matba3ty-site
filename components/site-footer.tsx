import Image from "next/image";
import Link from "next/link";
import { Mail, MapPin, Phone } from "lucide-react";
import { FacebookIcon, InstagramIcon } from "@/components/social-icons";
import { listCategoriesWithCounts } from "@/lib/catalog";
import type { SiteSettings } from "@/lib/settings";
import { normalizeWhatsAppNumber } from "@/lib/settings";

export function SiteFooter({ settings }: { settings: SiteSettings }) {
  const whatsapp = normalizeWhatsAppNumber(settings.whatsapp || "");
  // Only link to categories that actually contain a published product, so the
  // footer never sends a visitor to an empty shelf.
  const categoryLinks = listCategoriesWithCounts(true)
    .filter((category) => category.active_product_count > 0)
    .slice(0, 5)
    .map((category) => ({
      href: `/products?category=${encodeURIComponent(category.slug)}`,
      label: category.name_ar,
    }));
  const social = [
    settings.facebook
      ? { href: settings.facebook, label: "فيسبوك", Icon: FacebookIcon }
      : null,
    settings.instagram
      ? { href: settings.instagram, label: "إنستجرام", Icon: InstagramIcon }
      : null,
  ].filter(Boolean) as {
    href: string;
    label: string;
    Icon: typeof FacebookIcon;
  }[];

  return (
    <footer className="mt-auto border-t border-white/10 bg-brand text-white">
      <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-2 lg:grid-cols-4 lg:px-8">
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <span className="relative block size-12 overflow-hidden rounded-md bg-white">
              <Image
                src="/brand/matba3ty-logo.png"
                alt={`شعار ${settings.siteName || "مطبعتي"}`}
                fill
                sizes="48px"
                className="object-contain"
                unoptimized
              />
            </span>
            <div>
              <p className="text-lg font-semibold text-white">
                {settings.siteName || "مطبعتي"}
              </p>
              <p className="text-xs text-white/60">
                {settings.tagline || "جودة · سرعة · ثقة"}
              </p>
            </div>
          </div>
          <p className="max-w-xs text-sm leading-7 text-white/70">
            {settings.siteDescription ||
              "طباعة ورقيات وبانرات وتصميم، بعناية في التفاصيل."}
          </p>
          {social.length > 0 && (
            <div className="flex items-center gap-2">
              {social.map(({ href, label, Icon }) => (
                <a
                  key={href}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={label}
                  className="inline-flex size-9 items-center justify-center rounded-md border border-white/15 text-white/80 transition-colors hover:border-white/40 hover:text-white"
                >
                  <Icon className="size-4" aria-hidden />
                </a>
              ))}
            </div>
          )}
        </div>

        <div>
          <h2 className="text-sm font-semibold text-white">تصفح</h2>
          <ul className="mt-4 space-y-2.5 text-sm text-white/70">
            <li>
              <Link className="transition-colors hover:text-white" href="/products">
                كل المنتجات
              </Link>
            </li>
            {categoryLinks.map((item) => (
              <li key={item.href}>
                <Link className="transition-colors hover:text-white" href={item.href}>
                  {item.label}
                </Link>
              </li>
            ))}
            <li>
              <Link className="transition-colors hover:text-white" href="/quote">
                طلب عرض سعر
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h2 className="text-sm font-semibold text-white">مطبعتي</h2>
          <ul className="mt-4 space-y-2.5 text-sm text-white/70">
            <li>
              <Link className="transition-colors hover:text-white" href="/about">
                من نحن
              </Link>
            </li>
            <li>
              <Link className="transition-colors hover:text-white" href="/design">
                خدمات التصميم
              </Link>
            </li>
            <li>
              <Link className="transition-colors hover:text-white" href="/business">
                للشركات
              </Link>
            </li>
            <li>
              <Link className="transition-colors hover:text-white" href="/contact">
                تواصل معنا
              </Link>
            </li>
            <li>
              <Link
                className="transition-colors hover:text-white"
                href="/order/lookup"
              >
                متابعة طلب
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h2 className="text-sm font-semibold text-white">تواصل</h2>
          <ul className="mt-4 space-y-3 text-sm text-white/70">
            {settings.phone && (
              <li className="flex items-center gap-2">
                <Phone className="size-4 shrink-0" aria-hidden />
                <a
                  href={`tel:${settings.phone.replace(/[^\d+]/g, "")}`}
                  className="transition-colors hover:text-white"
                  dir="ltr"
                >
                  {settings.phone}
                </a>
              </li>
            )}
            {whatsapp && (
              <li>
                <a
                  href={`https://wa.me/${whatsapp}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 transition-colors hover:text-white"
                >
                  <span className="inline-block size-2 rounded-full bg-[#25D366]" />
                  واتساب
                </a>
              </li>
            )}
            {settings.email && (
              <li className="flex items-center gap-2">
                <Mail className="size-4 shrink-0" aria-hidden />
                <a
                  href={`mailto:${settings.email}`}
                  className="transition-colors hover:text-white"
                >
                  {settings.email}
                </a>
              </li>
            )}
            {settings.address && (
              <li className="flex items-start gap-2">
                <MapPin className="mt-1 size-4 shrink-0" aria-hidden />
                <span>{settings.address}</span>
              </li>
            )}
            {!settings.phone && !whatsapp && !settings.email && (
              <li className="text-white/50">
                بيانات التواصل ستظهر هنا بعد ضبطها من لوحة الإدارة.
              </li>
            )}
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-2 px-4 py-5 text-xs text-white/50 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>© {new Date().getFullYear()} {settings.siteName || "مطبعتي"}. جميع الحقوق محفوظة.</p>
          <div className="flex flex-wrap items-center gap-4">
            <span>الأسعار المعروضة تُحسب على الخادم حسب المواصفات.</span>
            <Link href="/privacy" className="hover:text-white">
              الخصوصية
            </Link>
            <Link href="/terms" className="hover:text-white">
              الشروط
            </Link>
            <Link href="/admin" className="hover:text-white">
              الإدارة
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
