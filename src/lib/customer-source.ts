// Where a customer came from, in the shop's own words, and why a job went
// wrong. The same names are read by the forms, the lists and the numbers.
export const customerSources = {
  post: "ريل أو بوست",
  ad: "إعلان",
  google: "جوجل",
  group: "جروب",
  referral: "ترشيح",
  returning: "عميل رجع",
  other: "تاني",
} as const;
export type CustomerSource = keyof typeof customerSources;
export const sourceIds = Object.keys(customerSources) as [CustomerSource, ...CustomerSource[]];

export const troubleKinds = { late: "اتأخر", reprint: "اتطبع تاني" } as const;
export type TroubleKind = keyof typeof troubleKinds;
export const troubleReasons = {
  file: "ملف", material: "خامة", machine: "مكنة", supplier: "مورد", shipping: "شحن", other: "تاني",
} as const;
export type TroubleReason = keyof typeof troubleReasons;
export type Trouble = { kind: TroubleKind; reason: TroubleReason; at: string };

type Known = { cameFrom?: CustomerSource; source?: string; referrer?: string };

/** What the link itself says. A visit from a social app without a marked link
 * could be a post, a group or an advert, so it stays for staff to say. */
export function sourceFromLink({ source, referrer }: Pick<Known, "source" | "referrer">): CustomerSource | undefined {
  const parts = Object.fromEntries((source ?? "").toLowerCase().split(" · ").map((part) => part.split("=", 2) as [string, string]));
  const from = parts.utm_source ?? "", medium = parts.utm_medium ?? "";
  if (/^(paid|cpc|ppc|ads?|paid[-_ ]?social|cpm)$/.test(medium)) return "ad";
  if (/^groups?$/.test(medium)) return "group";
  if (/^google/.test(from)) return "google";
  if (/^(social|bio|post|reel|story|organic)$/.test(medium) || /^(facebook|instagram|tiktok|snapchat|fb|ig)$/.test(from)) return "post";
  if (from) return undefined;
  try { return referrer && /(^|\.)google\.(com?\.)?[a-z]{2,3}$/.test(new URL(referrer).hostname) ? "google" : undefined; } catch { return undefined; }
}

/** What staff wrote always wins over what the link says. */
export const sourceOfLead = (lead: Known): CustomerSource | undefined => lead.cameFrom ?? sourceFromLink(lead);
export const sourceOfOrder = (order: { cameFrom?: CustomerSource }, lead?: Known) => order.cameFrom ?? (lead && sourceOfLead(lead));
