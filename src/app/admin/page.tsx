import type { Metadata } from "next";
import { Admin } from "@/components/admin";
import { isDemo } from "@/lib/storage";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "إدارة مطبعتي",
  robots: { index: false, follow: false },
};
export default function AdminPage() {
  return <Admin demo={isDemo()} />;
}
