/**
 * Shared navigation items for the storefront header (server shell) and the
 * client mobile-menu island. Kept in a plain module (no "use client") so
 * server components can import it without client-boundary export loss.
 */
export const NAV_ITEMS = [
  { href: "/", label: "الرئيسية" },
  { href: "/products", label: "المنتجات والخدمات" },
  { href: "/design", label: "خدمات التصميم" },
  { href: "/quote", label: "طلب عرض سعر" },
  { href: "/business", label: "للشركات" },
  { href: "/about", label: "من نحن" },
] as const;
