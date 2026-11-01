"use server";

import { redirect } from "next/navigation";
import { clearSessionCookie, logout } from "@/lib/auth";

export async function logoutAction(): Promise<void> {
  await logout();
  await clearSessionCookie();
  redirect("/admin/login");
}
