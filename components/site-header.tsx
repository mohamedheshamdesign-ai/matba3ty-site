import Image from "next/image";
import Link from "next/link";
import { Search, ShoppingCart } from "lucide-react";
import { MobileMenu } from "@/components/mobile-menu";
import { NAV_ITEMS } from "@/components/nav-items";

const iconButtonClass =
  "inline-flex size-10 items-center justify-center rounded-md text-ink transition-colors hover:bg-surface-muted hover:text-brand";

/**
 * Server-rendered storefront header. Only the mobile menu toggle/panel is a
 * client island (see `components/mobile-menu.tsx`): keeping `usePathname`
 * out of this shell avoids shipping shared React hydration code for the
 * logo, desktop navigation, and action icons on every storefront page.
 * Desktop active-path highlighting is intentionally not rendered here —
 * it is preserved in the mobile menu, which is where it is most useful.
 */
export function SiteHeader({
  cartCount = 0,
  siteName = "مطبعتي",
}: {
  cartCount?: number;
  siteName?: string;
}) {
  return (
    <header className="sticky top-0 z-50 border-b border-line bg-surface">
      <div className="flex h-20 items-stretch">
        <Link
          href="/"
          className="relative block h-full w-20 shrink-0 overflow-hidden bg-brand"
          aria-label={`${siteName} — الصفحة الرئيسية`}
        >
          <Image
            src="/brand/matba3ty-logo.png"
            alt={siteName}
            fill
            sizes="80px"
            className="object-contain"
            unoptimized
            priority
          />
        </Link>

        <div className="flex min-w-0 flex-1 items-center gap-6 px-4 sm:px-5 lg:px-6">
          <nav className="hidden min-w-0 flex-1 items-center gap-1 lg:flex" aria-label="التنقل الرئيسي">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-md px-3 py-2 text-sm font-medium transition-colors text-ink-secondary hover:bg-surface-muted hover:text-brand"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="ms-auto flex items-center gap-1 sm:gap-1.5">
            <Link href="/search" className={iconButtonClass} aria-label="بحث">
              <Search className="size-5" strokeWidth={1.75} aria-hidden />
            </Link>

            <Link
              href="/cart"
              className={`relative ${iconButtonClass}`}
              aria-label={`سلة التسوق، ${cartCount} عناصر`}
            >
              <ShoppingCart className="size-5" strokeWidth={1.75} aria-hidden />
              <span className="absolute top-1.5 end-1.5 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] leading-none font-medium text-white" aria-hidden>
                {cartCount}
              </span>
            </Link>

            <Link
              href="/contact"
              className="ms-1 hidden items-center justify-center rounded-md bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-deep sm:inline-flex"
            >
              تواصل معنا
            </Link>

            <MobileMenu />
          </div>
        </div>
      </div>
    </header>
  );
}
