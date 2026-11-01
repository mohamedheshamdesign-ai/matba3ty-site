"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, requireAdmin } from "@/lib/auth";
import { setSettings } from "@/lib/settings";
import { formString, isValidEmail } from "@/lib/validation";

const CURRENCIES = new Set(["EGP", "USD", "SAR", "AED"]);

function decimalOrNull(value: string): string | null {
  if (!value) return "";
  return /^\d{1,9}(\.\d{1,2})?$/.test(value) ? value : null;
}

function percent(value: string): number | null {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) return null;
  return parsed;
}

export async function saveSettingsAction(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const fail = (code: string) => redirect(`/admin/settings?error=${code}`);

  const siteName = formString(formData, "siteName", 80);
  const tagline = formString(formData, "tagline", 120);
  const siteDescription = formString(formData, "siteDescription", 400);
  const heroTitle = formString(formData, "homepageHeroTitle", 160);
  const heroText = formString(formData, "homepageHeroText", 600);
  const announcement = formString(formData, "announcement", 160);
  const phone = formString(formData, "phone", 40);
  const email = formString(formData, "email", 254);
  const address = formString(formData, "address", 300);
  const whatsapp = formString(formData, "whatsapp", 30).replace(/[^\d]/g, "");
  const facebook = formString(formData, "facebook", 300);
  const instagram = formString(formData, "instagram", 300);
  const shippingMode = formString(formData, "shippingMode", 20);
  const shippingFlat = formString(formData, "shippingFlat", 20);
  const freeShippingFrom = formString(formData, "freeShippingFrom", 20);
  const paymentInstructions = formString(formData, "paymentInstructions", 2000);
  const currency = formString(formData, "currency", 3).toUpperCase();
  const orderPrefix = formString(formData, "orderPrefix", 10).toUpperCase();
  const lowMarginRaw = formString(formData, "lowMarginPct", 10);
  const depositPercentRaw = formString(formData, "depositPercent", 10);
  const depositEnabled = formData.get("depositEnabled") === "on" ? "true" : "false";

  if (siteName.length < 2) fail("siteName");
  if (!isValidEmail(email)) fail("email");
  if (shippingMode !== "quote" && shippingMode !== "flat") fail("shipping");
  const flat = decimalOrNull(shippingFlat);
  const freeFrom = decimalOrNull(freeShippingFrom);
  if (flat === null || freeFrom === null) fail("shipping");
  if (!CURRENCIES.has(currency)) fail("currency");
  if (!/^[A-Z0-9]{2,8}$/.test(orderPrefix)) fail("prefix");
  const lowMargin = percent(lowMarginRaw);
  const depositPercent = percent(depositPercentRaw);
  if (lowMargin === null || depositPercent === null) fail("percent");
  for (const [key, url] of [
    ["facebook", facebook],
    ["instagram", instagram],
  ] as const) {
    if (url && !/^https?:\/\/[^\s]+$/i.test(url)) fail(key);
  }

  setSettings({
    siteName,
    tagline,
    siteDescription,
    homepageHeroTitle: heroTitle,
    homepageHeroText: heroText,
    announcement,
    phone,
    email,
    address,
    whatsapp,
    facebook,
    instagram,
    shippingMode,
    shippingFlat: flat ?? "0",
    freeShippingFrom: freeFrom ?? "",
    paymentInstructions,
    currency,
    orderPrefix,
    lowMarginPct: String(lowMargin),
    depositEnabled,
    depositPercent: String(depositPercent),
  });

  audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "settings.update",
    entity: "settings",
    details: { shippingMode, currency, orderPrefix, depositEnabled },
  });
  revalidatePath("/admin/settings");
  revalidatePath("/");
  revalidatePath("/contact");
  redirect("/admin/settings?saved=1");
}
