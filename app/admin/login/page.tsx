import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/admin-login-form";
import { countUsers, getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "دخول الإدارة",
  robots: { index: false, follow: false },
};

export default async function AdminLoginPage() {
  const user = await getCurrentUser();
  if (user) redirect("/admin");
  const users = countUsers();

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-muted px-4 py-10">
      <div className="w-full max-w-md">
        <div className="flex items-center gap-3">
          <span className="relative block size-12 overflow-hidden rounded-md bg-brand">
            <Image
              src="/brand/matba3ty-logo.png"
              alt="مطبعتي"
              fill
              sizes="48px"
              className="object-contain"
              unoptimized
            />
          </span>
          <div>
            <p className="text-lg font-semibold text-brand">مطبعتي</p>
            <p className="text-xs text-ink-muted">لوحة الإدارة</p>
          </div>
        </div>

        <div className="card mt-6 p-6">
          <h1 className="text-xl font-semibold">تسجيل الدخول</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            الدخول مخصص لفريق الإدارة فقط.
          </p>
          <div className="mt-5">
            <AdminLoginForm />
          </div>
          {users === 0 && (
            <div className="mt-5 rounded-md border border-accent-gold/30 bg-accent-gold/5 p-3 text-xs leading-6 text-ink-secondary">
              لا يوجد حساب إدارة بعد. أنشئ أول حساب من الخادم بالأمر{" "}
              <code className="rounded bg-surface-muted px-1 py-0.5" dir="ltr">
                npm run admin:create
              </code>
              .
            </div>
          )}
        </div>

        <p className="mt-4 text-center text-xs text-ink-muted">
          <Link href="/" className="hover:text-brand">
            العودة للمتجر
          </Link>
        </p>
      </div>
    </div>
  );
}
