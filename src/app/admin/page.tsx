import type { Metadata } from "next";
import { Admin } from "@/components/admin";
import { isDemo, supabase } from "@/lib/storage";
import { needsSetup } from "@/lib/setup";
import { isStaging } from "@/lib/staging";
import { OwnerSetup } from "@/components/owner-setup";
import "./operations.css";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "إدارة مطبعتي",
  robots: { index: false, follow: false },
};
export default async function AdminPage() {
  if (
    !isDemo() && !isStaging() &&
    (process.env.OWNER_SETUP_TOKEN?.length ?? 0) >= 32 &&
    (await needsSetup(supabase()))
  )
    return <OwnerSetup />;
  return <Admin demo={isDemo()} />;
}
