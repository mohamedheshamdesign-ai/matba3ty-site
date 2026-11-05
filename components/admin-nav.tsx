"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ClipboardList,
  Database,
  FileJson,
  FolderTree,
  LayoutDashboard,
  MessageSquareText,
  Package,
  Settings,
  ShieldCheck,
} from "lucide-react";

const LINKS = [
  { href: "/admin", label: "لوحة التحكم", icon: LayoutDashboard, exact: true },
  { href: "/admin/orders", label: "الطلبات", icon: ClipboardList },
  { href: "/admin/quotes", label: "عروض الأسعار", icon: MessageSquareText },
  { href: "/admin/products", label: "المنتجات", icon: Package },
  { href: "/admin/categories", label: "التصنيفات", icon: FolderTree },
  { href: "/admin/pricing", label: "قواعد التسعير", icon: FileJson },
  { href: "/admin/pricing/data", label: "بيانات التسعير", icon: Database },
  { href: "/admin/settings", label: "الإعدادات", icon: Settings },
  { href: "/admin/audit", label: "سجل النشاط", icon: ShieldCheck },
] as const;

export function AdminNav({ horizontal = false }: { horizontal?: boolean }) {
  const pathname = usePathname();
  return (
    <nav
      className={horizontal ? "flex gap-1" : "flex flex-col gap-1"}
      aria-label="تنقل الإدارة"
    >      {LINKS.map((link) => {
        const active =
          link.href === "/admin"
            ? pathname === link.href
            : pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm transition-colors ${
              active
                ? "bg-white/12 font-semibold text-white"
                : "text-white/70 hover:bg-white/8 hover:text-white"
            }`}
          >
            <link.icon className="size-4 shrink-0" aria-hidden />
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
