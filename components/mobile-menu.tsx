"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { Menu, X } from "lucide-react";

import { NAV_ITEMS } from "@/components/nav-items";

const iconButtonClass =
  "inline-flex size-10 items-center justify-center rounded-md text-ink transition-colors hover:bg-surface-muted hover:text-brand";

function isActivePath(pathname: string, href: string) {
  if (href === "/") {
    return pathname === "/";
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Client island for the mobile menu only. The header shell (logo, desktop
 * navigation, search/cart/contact actions) is server-rendered, so the
 * hydration cost on every storefront page is just this toggle + panel.
 */
export function MobileMenu() {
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
    <>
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

      <div
        id={menuId}
        hidden={!menuOpen}
        className="absolute inset-x-0 top-full border-b border-line bg-surface lg:hidden"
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
    </>
  );
}
