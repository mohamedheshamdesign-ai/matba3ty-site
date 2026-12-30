import "../../../admin.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Admin } from "@/components/admin";
import { readAdminPath } from "@/lib/admin-links";
import { isDemo, supabase } from "@/lib/storage";
import { needsSetup } from "@/lib/setup";
import { isStaging } from "@/lib/staging";
import { OwnerSetup } from "@/components/owner-setup";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "إدارة مطبعتي",
  robots: { index: false, follow: false },
};
export default async function AdminPage({ params }: { params: Promise<{ place?: string[] }> }) {
  const place = readAdminPath(["/admin", ...((await params).place ?? [])].join("/"));
  if (!place) notFound();
  if (!isDemo() && !isStaging()) {
    const hasSetupToken = (process.env.OWNER_SETUP_TOKEN?.length ?? 0) >= 32;
    let setup: Awaited<ReturnType<typeof needsSetup>>;
    try {
      setup = await needsSetup(supabase());
    } catch {
      // Setup state or environment cannot be read: show the blocked screen
      // instead of failing the whole admin page.
      return <OwnerSetup blocked />;
    }
    // First-time setup needs the private token; recovery and blocked
    // screens must stay reachable after that token is removed.
    if (setup === "new" && hasSetupToken) return <OwnerSetup />;
    if (setup === "reconcile" && hasSetupToken) return <OwnerSetup recovery />;
    if (setup === "password-reconcile") return <OwnerSetup recovery passwordRecovery />;
    if (setup === "blocked") return <OwnerSetup blocked />;
  }
  return <Admin demo={isDemo()} start={place} />;
}
