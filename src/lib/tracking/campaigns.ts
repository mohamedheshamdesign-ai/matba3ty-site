// Campaign links and the name of a source, the same on both sides.
export const campaignSources = [
  { id: "facebook", name: "فيسبوك" }, { id: "instagram", name: "إنستجرام" }, { id: "tiktok", name: "تيك توك" },
  { id: "snapchat", name: "سناب شات" }, { id: "google", name: "جوجل" }, { id: "whatsapp", name: "واتساب" }, { id: "print", name: "ورقة مطبوعة" },
] as const;
export const campaignKinds = [
  { id: "paid", name: "إعلان مدفوع" }, { id: "social", name: "بوست أو ستوري" }, { id: "bio", name: "لينك البروفايل" }, { id: "qr", name: "كود QR" }, { id: "message", name: "رسالة" },
] as const;

/** «عرض رمضان 2027» cannot travel in an address, so the name is written in
 * small English letters with dashes. One long word is read as a number by the
 * shop's own attribution, so it needs a dash or fewer letters. */
export const cleanCampaign = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
export const campaignProblem = (name: string) => !name ? "اكتب اسم الحملة بحروف إنجليزي، زي ramadan-cards."
  : /^[a-z0-9]{14,}$/.test(name) ? "الاسم طويل من غير شرطة. اكتبه كلمتين، زي ramadan-cards." : undefined;

export function campaignLink(base: string, input: { source: string; kind: string; campaign: string }) {
  const url = new URL(base);
  url.searchParams.set("utm_source", input.source);
  url.searchParams.set("utm_medium", input.kind);
  url.searchParams.set("utm_campaign", input.campaign);
  return url.href;
}

/** «فيسبوك · إعلان مدفوع · ramadan-cards», or the site that sent the visitor. */
export function sourceOf(lead: { source?: string; referrer?: string }): string {
  const parts = Object.fromEntries((lead.source ?? "").split(" · ").map((part) => part.split("=", 2) as [string, string]));
  const nameOf = (list: readonly { id: string; name: string }[], id?: string) => list.find((item) => item.id === id?.toLowerCase())?.name ?? id;
  const said = [nameOf(campaignSources, parts.utm_source), nameOf(campaignKinds, parts.utm_medium), parts.utm_campaign].filter(Boolean);
  if (said.length) return said.join(" · ");
  try { return lead.referrer ? new URL(lead.referrer).hostname.replace(/^www\./, "") : "من غير مصدر معروف"; } catch { return "من غير مصدر معروف"; }
}
