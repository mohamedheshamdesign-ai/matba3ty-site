import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { ExternalLink, LogOut } from "lucide-react";
import { AdminNav } from "@/components/admin-nav";
import { requireUser } from "@/lib/auth";
import { logoutAction } from "./session-actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    default: "لوحة الإدارة | مطبعتي",
    template: "%s | لوحة مطبعتي",
  },
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();

  return (
    <div className="min-h-screen bg-surface-muted lg:grid lg:grid-cols-[16rem_1fr]">
      <a href="#main-content" className="skip-link">
        تجاوز إلى المحتوى الرئيسي
      </a>
      <aside className="hidden bg-brand lg:flex lg:flex-col">
        <div className="flex h-20 items-center gap-3 border-b border-white/10 px-5">
          <span className="relative block size-10 overflow-hidden rounded-md bg-white">
            <Image
              src="/brand/matba3ty-logo.png"
              alt="مطبعتي"
              fill
              sizes="40px"
              className="object-contain"
              unoptimized
            />
          </span>
          <div>
            <p className="text-sm font-semibold text-white">مطبعتي</p>
            <p className="text-xs text-white/50">لوحة الإدارة</p>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <AdminNav />
        </div>
        <div className="border-t border-white/10 p-3">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-white/70 hover:bg-white/8 hover:text-white"
          >
            <ExternalLink className="size-4" aria-hidden />
            عرض المتجر
          </Link>
          <div className="mt-2 rounded-md bg-white/6 p-3">
            <p className="truncate text-sm font-medium text-white">{user.name}</p>
            <p className="truncate text-xs text-white/50">{user.email}</p>
            <form action={logoutAction} className="mt-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 text-xs text-white/70 hover:text-white"
              >
                <LogOut className="size-3.5" aria-hidden />
                تسجيل الخروج
              </button>
            </form>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="border-b border-line bg-surface lg:hidden">
          <div className="flex h-16 items-center justify-between gap-3 px-4">
            <Link href="/admin" className="text-sm font-semibold text-brand">
              مطبعتي — الإدارة
            </Link>
            <div className="flex items-center gap-3 text-xs text-ink-muted">
              <Link href="/" className="hover:text-brand">
                المتجر
              </Link>
              <form action={logoutAction}>
                <button type="submit" className="hover:text-brand">
                  خروج
                </button>
              </form>
            </div>
          </div>
          <div className="overflow-x-auto px-2 pb-2">
            <div className="min-w-max px-1">
              <AdminNav horizontal />
            </div>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl p-4 sm:p-6 lg:p-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
