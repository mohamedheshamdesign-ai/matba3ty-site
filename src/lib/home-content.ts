import { z } from "zod";
import { heroStage } from "./hero-stage";
import { sectors as shopSectors } from "./categories";

const label = z.string().trim().min(1).max(120);
const text = z.string().trim().max(500);
const key = z.string().regex(/^[a-z0-9-]{1,70}$/);
const image = z.union([key, z.literal("")]);
const destination = z.string().regex(/^(?:\/#products|\/(?:quote|track|contact|guide|about|policies|install|en)|\/products\/[a-z0-9-]{1,70}|\/\?category=[a-z0-9-]{1,70}#products|\/categories\/[a-z0-9-]{1,70})$/);
export const sections = ["hero", "featured", "categories", "promo", "steps", "faq"] as const;
const unique = (items: string[]) => new Set(items).size === items.length;
export const homeSchema = z.object({
  headline: label, description: text, englishHeading: z.string().trim().max(120),
  button: label, link: destination, secondary: z.string().trim().max(60), secondaryLink: destination,
  heroImage: image, announcement: z.string().trim().max(200), announcementEn: z.string().trim().max(200),
  announce: z.boolean(), announcementLink: z.union([destination, z.literal("")]),
  featured: z.array(key).max(12).refine(unique), featuredTitle: z.string().trim().max(100),
  count: z.number().int().min(1).max(12), categories: z.array(key).max(50).refine(unique),
  categoryTitle: label, promoImage: image, promoTitle: z.string().trim().max(120),
  promoText: text, promoLink: destination,
  stepsTitle: label, steps: z.array(label).max(6), faqTitle: label,
  faq: z.array(z.object({question:label,answer:text.min(1),questionEn:z.string().trim().max(120).optional(),answerEn:text.optional(),
    /** The site's own answer, unchanged: it keeps following the prices and the payment text. */
    auto:z.literal(true).optional()}).refine(item=>!!item.questionEn===!!item.answerEn,{path:['answerEn']})).max(10),
  /** The turning products beside the headline. Missing: the site's own set. */
  stage: z.array(z.enum(heroStage.map((piece) => piece.slug))).max(heroStage.length).refine(unique).optional(),
  /** «بتطبع لمين»: which kinds of business, in order. An empty list hides it. */
  sectors: z.array(z.string().refine((id) => shopSectors.some((sector) => sector.id === id))).max(shopSectors.length).refine(unique).optional(),
  sectorsTitle: z.string().trim().max(100).optional(),
  footer: text, social: z.string().regex(/^$|^https:\/\/(?:www\.)?(?:facebook|instagram|linkedin)\.com\/[a-zA-Z0-9._/-]{1,120}$/),
  whatsapp: z.string().regex(/^$|^20\d{10}$/), email: z.union([z.literal(""), z.email()]), address: z.string().max(300),
  order: z.array(z.enum(sections)).length(sections.length).refine(unique),
  hidden: z.array(z.enum(sections)).max(sections.length).refine(unique),
});
export type HomeContent = z.infer<typeof homeSchema>;
