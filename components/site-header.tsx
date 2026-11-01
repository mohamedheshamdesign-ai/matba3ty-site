"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { Menu, Search, ShoppingCart, X } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "الرئيسية" },
  { href: "/products", label: "المنتجات والخدمات" },
  { href: "/design", label: "خدمات التصميم" },
  { href: "/business", label: "للشركات" },
  { href: "/about", label: "من نحن" },
] as const;

const CART_COUNT_FALLBACK = 0;

const iconButtonClass =
  "inline-flex size-10 items-center justify-center rounded-md text-ink transition-colors hover:bg-surface-muted hover:text-brand";

function isActivePath(pathname: string, href: string) {
  if (href === "/") {
    return pathname === "/";
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SiteHeader({
  cartCount = CART_COUNT_FALLBACK,
  siteName = "مطبعتي",
}: {
  cartCount?: number;
  siteName?: string;
}) {
  const pathname = usePathname();
  const menuId = useId();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const onChange = () => {
      if (media.matches) {
        setMenuOpen(false);
      }
    };

    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-surface">
      <div className="flex h-20 items-stretch">
        <Link
          href="/"
          className="relative block h-full w-20 shrink-0 overflow-hidden bg-brand"
          aria-label="مطبعتي — الصفحة الرئيسية"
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
            {NAV_ITEMS.map((item) => {
              const isActive = isActivePath(pathname, item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={`rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-surface-muted text-brand"
                      : "text-ink-secondary hover:bg-surface-muted hover:text-brand"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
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
              <span className="absolute top-1.5 end-1.5 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] leading-none font-medium text-white">
                {cartCount}
              </span>
            </Link>

            <Link
              href="/contact"
              className="ms-1 hidden items-center justify-center rounded-md bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-deep sm:inline-flex"
            >
              تواصل معنا
            </Link>

            <button
              type="button"
              className={`${iconButtonClass} lg:hidden`}
              aria-label={menuOpen ? "إغلاق القائمة" : "فتح القائمة"}
              aria-expanded={menuOpen}
              aria-controls={menuId}
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? (
                <X className="size-5" strokeWidth={1.75} aria-hidden />
              ) : (
                <Menu className="size-5" strokeWidth={1.75} aria-hidden />
              )}
            </button>
          </div>
        </div>
      </div>

      <div
        id={menuId}
        hidden={!menuOpen}
        className="border-t border-line bg-surface lg:hidden"
      >
        <nav className="flex flex-col px-4 py-3 sm:px-5" aria-label="تنقل الجوال">
          {NAV_ITEMS.map((item) => {
            const isActive = isActivePath(pathname, item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`rounded-md px-3 py-3 text-base font-medium ${
                  isActive
                    ? "bg-surface-muted text-brand"
                    : "text-ink-secondary hover:bg-surface-muted hover:text-brand"
                }`}
                onClick={() => setMenuOpen(false)}
              >
                {item.label}
              </Link>
            );
          })}

          <Link
            href="/contact"
            className="mt-3 inline-flex items-center justify-center rounded-md bg-brand px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-brand-deep sm:hidden"
            onClick={() => setMenuOpen(false)}
          >
            تواصل معنا
          </Link>
        </nav>
      </div>
    </header>
  );
}
