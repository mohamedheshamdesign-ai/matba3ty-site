import { z } from "zod";

// What the owner sets in «الإعلانات والتتبّع». The numbers here are public by
// nature: every visitor's browser reads them. A secret token never belongs in
// this file's shapes; tokens live encrypted in their own table.

export const platformIds = [
  "meta", "ga4", "google_ads", "tiktok", "snapchat", "gtm", "clarity",
  "pinterest", "linkedin", "x", "microsoft",
] as const;
export type PlatformId = (typeof platformIds)[number];

export const eventNames = [
  "page_view", "view_list", "view_product", "customize", "search", "add_to_cart",
  "begin_checkout", "lead", "contact", "quote_request", "purchase", "refund",
] as const;
export type TrackEvent = (typeof eventNames)[number];

/** The two kinds a visitor can say yes to apart: counting visits, and ads. A
 * tag manager can hold anything, so it goes with the ads. */
export const kinds = ["visits", "ads"] as const;
export type Kind = (typeof kinds)[number];
export const kindOf = (id: PlatformId): Kind => id === "ga4" || id === "clarity" ? "visits" : "ads";

/** The shape each platform writes its number in. Anything else is refused on
 * the server, so nothing unchecked can reach a script address. */
export const idPatterns: Record<PlatformId, RegExp> = {
  meta: /^\d{10,20}$/,
  ga4: /^G-[A-Z0-9]{6,14}$/,
  google_ads: /^AW-\d{8,13}$/,
  tiktok: /^[A-Z0-9]{16,24}$/,
  snapchat: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  gtm: /^GTM-[A-Z0-9]{5,10}$/,
  clarity: /^[a-z0-9]{8,14}$/,
  pinterest: /^\d{10,16}$/,
  linkedin: /^\d{4,10}$/,
  x: /^[a-z0-9]{4,8}$/,
  microsoft: /^\d{6,12}$/,
};
/** Platforms that accept more than one number at once. */
export const manyIds: readonly PlatformId[] = ["meta", "tiktok"];
/** Platforms the server can also write to, and so can hold a token. */
export const serverPlatforms = ["meta", "ga4", "tiktok", "snapchat"] as const;
export type ServerPlatform = (typeof serverPlatforms)[number];
export const hasServer = (id: PlatformId): id is ServerPlatform => (serverPlatforms as readonly string[]).includes(id);

/** Tidies what people paste: spaces, the invisible direction marks that come
 * along from an Arabic page, Arabic digits, and each platform's letter case. */
export function cleanId(platform: PlatformId, value: string): string {
  const text = value.replace(/[\s\p{Cf}]+/gu, "").replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
  return platform === "ga4" || platform === "google_ads" || platform === "gtm" || platform === "tiktok" ? text.toUpperCase()
    : platform === "snapchat" || platform === "clarity" || platform === "x" ? text.toLowerCase() : text;
}

/** Which of our moments can carry a Google Ads label. */
export const labelEvents = ["lead", "quote_request", "add_to_cart", "begin_checkout", "contact"] as const;
export type LabelEvent = (typeof labelEvents)[number];
const label = z.string().trim().regex(/^$|^[A-Za-z0-9_-]{6,40}$/).default("");

const one = z.object({
  enabled: z.boolean().default(false),
  ids: z.array(z.string().max(60)).max(5).default([]),
});
/** One field of the same kind for every name in a list. */
const each = <K extends string, T extends z.ZodType>(names: readonly K[], make: (name: K) => T) =>
  z.object(Object.fromEntries(names.map((name) => [name, make(name)])) as Record<K, T>);
const platformsSchema = each(platformIds, (id) => one.superRefine((value, ctx) => {
  if (value.ids.some((item) => !idPatterns[id].test(item))) ctx.addIssue({ code: "custom", message: `${id}:id` });
  if (value.ids.length > 1 && !manyIds.includes(id)) ctx.addIssue({ code: "custom", message: `${id}:many` });
  if (new Set(value.ids).size !== value.ids.length) ctx.addIssue({ code: "custom", message: `${id}:twice` });
}).prefault({})).prefault({});

const token = z.string().trim().max(200).regex(/^[A-Za-z0-9_\-=.]*$/).default("");
export const verifySites = ["meta", "google", "bing", "pinterest", "tiktok"] as const;
export type VerifySite = (typeof verifySites)[number];

/** When an order becomes a sale (decision D5). */
export const saleMoments = ["confirmed", "production", "delivered"] as const;
export type SaleMoment = (typeof saleMoments)[number];
export const consentModes = ["ask", "always", "off"] as const;
export type ConsentMode = (typeof consentModes)[number];
export const defaultConsentText = "وافق على الكوكيز عشان نحسّن الموقع ونخلّي طلبك أسهل كل مرة، ونعرف إعلاناتنا بتوصل ولا لأ. اسمك وعنوانك وملفاتك مش جزء منها.";
/** The first wording. A stored copy of it shows the new one; anything the owner
 * wrote stays. */
const firstConsentText = "بنستخدم أدوات قياس عشان نعرف الإعلانات بتجيب نتيجة ولا لأ. توافق؟";

export const trackingSchema = z.object({
  platforms: platformsSchema,
  /** «ربط مباشر» or «GTM بس»: both at once would count everything twice. */
  route: z.enum(["direct", "gtm"]).default("direct"),
  labels: each(labelEvents, () => label).prefault({}),
  events: each(eventNames, () => z.boolean().default(true)).prefault({}),
  saleMoment: z.enum(saleMoments).default("confirmed"),
  /** A price nobody approved yet goes to ad platforms without its value. */
  sendPreliminaryValue: z.boolean().default(false),
  /** Test event codes, so a trial shows in the platform's test screen. */
  testCodes: z.object({
    meta: z.string().trim().regex(/^$|^[A-Za-z0-9]{4,30}$/).default(""),
    tiktok: z.string().trim().regex(/^$|^[A-Za-z0-9]{4,30}$/).default(""),
  }).prefault({}),
  verify: each(verifySites, () => token).prefault({}),
  consent: z.object({
    mode: z.enum(consentModes).default("ask"),
    text: z.string().trim().min(10).max(200).default(defaultConsentText).transform((text) => text === firstConsentText ? defaultConsentText : text),
    /** Days a click number from an ad is kept. */
    keepDays: z.number().int().min(7).max(365).default(90),
  }).prefault({}),
});
export type TrackingSettings = z.infer<typeof trackingSchema>;
export const defaultTracking = (): TrackingSettings => trackingSchema.parse({});
/** Saved settings of any age. A shape nobody can read is the same as «off». */
export function readTracking(stored: unknown): TrackingSettings {
  const known = trackingSchema.safeParse(stored ?? {});
  return known.success ? known.data : { ...defaultTracking(), consent: { ...defaultTracking().consent, mode: "off" } };
}

/** The only thing a visitor's browser receives. Built field by field, so a
 * new private setting can never slip into it. */
export interface PublicTracking {
  platforms: Partial<Record<PlatformId, string[]>>;
  labels: Partial<Record<LabelEvent, string>>;
  off: TrackEvent[];
  consent: { mode: ConsentMode; text: string; keepDays: number };
  sendPreliminaryValue: boolean;
}
export function publicTracking(settings: TrackingSettings): PublicTracking {
  const active = (id: PlatformId) => settings.consent.mode !== "off" && settings.platforms[id].enabled && settings.platforms[id].ids.length > 0 &&
    (settings.route === "gtm" ? id === "gtm" : id !== "gtm");
  return {
    platforms: Object.fromEntries(platformIds.filter(active).map((id) => [id, [...settings.platforms[id].ids]])),
    labels: active("google_ads") ? Object.fromEntries(Object.entries(settings.labels).filter(([, value]) => value)) : {},
    off: eventNames.filter((name) => !settings.events[name]),
    consent: { ...settings.consent },
    sendPreliminaryValue: settings.sendPreliminaryValue,
  };
}

/** The same settings with only the kinds this visitor agreed to. */
export const settingsFor = (settings: TrackingSettings, agreed: readonly Kind[]): TrackingSettings => ({
  ...settings,
  platforms: Object.fromEntries(platformIds.map((id) => [id, agreed.includes(kindOf(id)) ? settings.platforms[id] : { ...settings.platforms[id], enabled: false }])) as TrackingSettings["platforms"],
});

const customerNames: Record<PlatformId, string> = {
  meta: "Meta (فيسبوك وإنستجرام)", ga4: "Google Analytics", google_ads: "Google Ads", tiktok: "TikTok", snapchat: "Snapchat",
  gtm: "Google Tag Manager", clarity: "Microsoft Clarity", pinterest: "Pinterest", linkedin: "LinkedIn", x: "X", microsoft: "Microsoft Ads",
};
/** The tools really in use, by the names customers know. */
export const toolNames = (settings: TrackingSettings) =>
  (Object.keys(publicTracking(settings).platforms) as PlatformId[]).map((id) => customerNames[id]);

/** The tag each site looks for on the page. */
export const verifyTags: Record<VerifySite, string> = {
  meta: "facebook-domain-verification", google: "google-site-verification", bing: "msvalidate.01",
  pinterest: "p:domain_verify", tiktok: "tiktok-developers-site-verification",
};
/** Takes the code out of a pasted verification tag, or the code itself. Null
 * for anything else: another site's tag, a file name or a domain. */
export function verificationToken(site: VerifySite, pasted: string): string | null {
  const text = pasted.trim(), tag = verifyTags[site];
  if (!text) return "";
  const named = /^([a-z][a-z0-9.:-]*)\s*[=:]\s*([^=\s].*)$/i.exec(text);
  let found: string | undefined = text;
  if (/<meta\b/i.test(text)) found = /\bname\s*=\s*["']([^"']+)["']/i.exec(text)?.[1].toLowerCase() === tag
    ? /\bcontent\s*=\s*["']([^"']+)["']/i.exec(text)?.[1] : undefined;
  else if (named) found = named[1].toLowerCase() === tag ? named[2] : undefined;
  const clean = (found ?? "").trim();
  return /^[A-Za-z0-9_-]{6,198}={0,2}$/.test(clean) ? clean : null;
}
