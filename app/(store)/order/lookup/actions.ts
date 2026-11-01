"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { lookupOrderAccess } from "@/lib/order-access";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { formString } from "@/lib/validation";

export async function lookupOrder(formData: FormData): Promise<void> {
  const number = formString(formData, "number", 40);
  const phone = formString(formData, "phone", 30);
  const limit = rateLimit(`lookup:${clientIp(await headers())}`, 8, 10 * 60_000);
  if (!limit.ok) redirect("/order/lookup?error=rate");

  if (!number || !phone) redirect("/order/lookup?error=missing");
  const result = await lookupOrderAccess(number, phone);
  if (!result.ok || !result.number) redirect("/order/lookup?error=invalid");
  redirect(`/order/${encodeURIComponent(result.number)}`);
}
