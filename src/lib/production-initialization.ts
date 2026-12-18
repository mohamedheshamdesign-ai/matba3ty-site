import { z } from "zod";
import { importedConfig } from "./catalog-import";
import {
  categorySchema, choiceGroupSchema, configSchema, discountSchema, finishingSchema, machineSchema,
  paperSchema, productSchema, settingsSchema, shippingSchema, sizeSchema,
  type ShopConfig,
} from "./schema";
import { defaultChoiceGroups, type CustomerChoiceGroup } from "./customer-choices";
import { demoConfig } from "./seed";
import { masterFinishing, masterPapers } from "./master-data-seed";
import type { State } from "./storage";

export const productionProject = "lzsholmnnqjuloakzzjb";
export const productionOrigin = "https://www.matba3ty.store";
export const productionUrl = `https://${productionProject}.supabase.co`;
export const setupRecoveryMessage = "Shop setup requires operator reconciliation before retrying.";

export function assertProductionProject(project: string) {
  if (project !== productionProject) throw new Error(setupRecoveryMessage);
}

// The CLI derives its destination; no caller-supplied URL selects the backend.
export function productionSetupEndpoint(environment: Record<string, string | undefined>) {
  if (environment.NEXT_PUBLIC_MATBA3TY_PRELAUNCH !== "true" ||
      environment.NEXT_PUBLIC_MATBA3TY_STAGING !== "false" ||
      environment.MATBA3TY_STAGING_GATE !== "false" ||
      environment.SITE_URL?.replace(/\/$/, "") !== productionOrigin ||
      environment.PRELAUNCH_PROJECT_REF !== productionProject ||
      (environment.OWNER_SETUP_TOKEN?.length ?? 0) < 32 ||
      ["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY",
        "STAGING_PROJECT_REF", "STAGING_SERVICE_ROLE_KEY", "STAGING_PASSWORD", "MATBA3TY_DEMO"]
        .some(name => !!environment[name]) ||
      environment.PAYMOB_VERIFIED === "true" ||
      ["CONTEXT", "NETLIFY", "VERCEL", "VERCEL_ENV", "VERCEL_TARGET_ENV"]
        .some(name => environment[name] !== undefined)) {
    throw new Error("Invalid production bootstrap configuration.");
  }
  return `${productionOrigin}/api/v1/setup`;
}

// ---------------------------------------------------------------------------
// Default catalog + customer-choice seeding (owner-approved 2026-12-18).
//
// Runs exactly once per stored config, gated by
// config.defaultCatalogInitialized (and per product by
// product.customerChoicesInitialized): it adds the competitor quote-mode
// products that are missing, assigns sensible plain-language choice groups
// to known products that have none yet, fills missing cover images for the
// original demo products, and maps the seeded choice values to master data
// only where an exact match exists. It never overwrites an existing
// product's name, price, image or assignments, never invents a price
// (paper/protection deltas stay blank = confirmed on WhatsApp), and after
// the markers are set every owner deletion/toggle is respected.
// ---------------------------------------------------------------------------

type Product = ShopConfig["products"][number];

const ALL_GROUPS = ["paper-type", "protection", "sides", "quantity"] as const;
const PAPER_SIDES_QTY = ["paper-type", "sides", "quantity"] as const;
const PROTECTION_QTY = ["protection", "quantity"] as const;

/** Sensible default choice groups per known product id. Design services get
 * none: the quantity values (100-1000 pieces) do not describe a design job,
 * and the owner can assign groups in the dashboard if wanted. */
export const defaultChoiceGroupIdsByProduct: Record<string, readonly string[]> = {
  "business-cards": ALL_GROUPS,
  "printing-business-cards": ALL_GROUPS,
  "thank-you": ALL_GROUPS,
  appointment: ALL_GROUPS,
  flyers: ALL_GROUPS,
  "printing-flyers": ALL_GROUPS,
  "printing-presentation-folders": ALL_GROUPS,
  "printing-stickers": PROTECTION_QTY,
  "printing-letterheads": PAPER_SIDES_QTY,
  "printing-prescriptions": PAPER_SIDES_QTY,
  "certificates-printing": PAPER_SIDES_QTY,
  "notebook-covers-printing": PAPER_SIDES_QTY,
  "educational-notes-printing": PAPER_SIDES_QTY,
  "rubber-stamps": ["quantity"],
  "printing-canvas": PROTECTION_QTY,
  "printing-seethrough": PROTECTION_QTY,
  "printing-banners": PROTECTION_QTY,
  "printing-flex": PROTECTION_QTY,
  "printing-vinyl": PROTECTION_QTY,
  "logo-design": [],
  "print-design": [],
  "custom-boxes-design": [],
  "visual-identity": [],
  "facebook-design": [],
  "instagram-design": [],
  "catalogue-design": [],
  "bag-design": [],
  // Competitor quote products added below.
  "printing-roll-up": ["quantity"],
  "printing-paper-bags": ["protection", "sides", "quantity"],
  "printing-boxes": PROTECTION_QTY,
  "printing-menus": ALL_GROUPS,
  "printing-calendars": ALL_GROUPS,
  "printing-notebooks": ALL_GROUPS,
  "printing-invitations": ALL_GROUPS,
  "printing-brochures": ALL_GROUPS,
  "printing-posters": ALL_GROUPS,
};

/** Default sale mode per known product. Standard products carry a detailed
 * price per option combination; large-format, custom packaging and design
 * services are quote-request. The owner can switch any product later. */
export const defaultSaleModeByProduct: Record<string, "quote" | "detailed"> = {
  "business-cards": "detailed",
  "printing-business-cards": "detailed",
  "thank-you": "detailed",
  appointment: "detailed",
  flyers: "detailed",
  "printing-flyers": "detailed",
  "printing-presentation-folders": "detailed",
  "printing-stickers": "detailed",
  "printing-letterheads": "detailed",
  "printing-prescriptions": "detailed",
  "certificates-printing": "detailed",
  "notebook-covers-printing": "detailed",
  "educational-notes-printing": "detailed",
  "printing-menus": "detailed",
  "printing-calendars": "detailed",
  "printing-notebooks": "detailed",
  "printing-invitations": "detailed",
  "printing-brochures": "detailed",
  "printing-posters": "detailed",
  "rubber-stamps": "quote",
  "printing-canvas": "quote",
  "printing-seethrough": "quote",
  "printing-banners": "quote",
  "printing-flex": "quote",
  "printing-vinyl": "quote",
  "printing-roll-up": "quote",
  "printing-paper-bags": "quote",
  "printing-boxes": "quote",
  "logo-design": "quote",
  "print-design": "quote",
  "custom-boxes-design": "quote",
  "visual-identity": "quote",
  "facebook-design": "quote",
  "instagram-design": "quote",
  "catalogue-design": "quote",
  "bag-design": "quote",
};

interface CompetitorProductSeed {
  id: string;
  name: string;
  englishName: string;
  description: string;
  englishDescription: string;
  shortDescription: string;
  imageAlt: string;
  color: string;
  artwork: Product["artwork"];
}

/** Competitor products the owner asked to add as quote-mode listings.
 * No prices are invented: packs stay empty and the price is confirmed on
 * WhatsApp after the customer picks their choices. */
export const competitorProductSeeds: CompetitorProductSeed[] = [
  {
    id: "printing-roll-up",
    name: "رول أب",
    englishName: "Roll-up Stand",
    description: "رول أب للمعارض والمحلات والمؤتمرات، بيتركب ويتفك بسرعة وسهل في النقل. اختار الكمية وابعتلنا التصميم، والسعر النهائي يُأكد على واتساب حسب المقاس.",
    englishDescription: "Roll-up stand for exhibitions, shops and conferences. Pick a quantity and send your artwork; the final price is confirmed on WhatsApp based on size.",
    shortDescription: "ستاند عرض للمعارض والمحلات، والسعر يُأكد على واتساب.",
    imageAlt: "رول أب مطبوع معروض على حامل قابل للطي",
    color: "#b9d9df",
    artwork: "flyers",
  },
  {
    id: "printing-paper-bags",
    name: "أكياس ورقية مطبوعة",
    englishName: "Printed Paper Bags",
    description: "أكياس ورقية مطبوعة باسم ولوجو محلك للتغليف والتسليم. اختار الحماية والطباعة والكمية، والسعر النهائي يُأكد على واتساب حسب المقاس ونوع الورق.",
    englishDescription: "Printed paper bags with your shop name and logo for packaging and delivery. The final price is confirmed on WhatsApp based on size and paper.",
    shortDescription: "أكياس باسم محلك، والسعر يُأكد على واتساب.",
    imageAlt: "أكياس ورقية مطبوعة بلوجو محل",
    color: "#e2dcba",
    artwork: "packaging",
  },
  {
    id: "printing-boxes",
    name: "علب مطبوعة",
    englishName: "Printed Boxes",
    description: "علب مطبوعة لتغليف منتجاتك بشكل يليق بعلامتك. اختار الحماية والكمية وابعتلنا المقاس، والسعر النهائي يُأكد على واتساب حسب المقاس والخامة.",
    englishDescription: "Printed boxes to package your products under your brand. Send the size you need; the final price is confirmed on WhatsApp based on size and material.",
    shortDescription: "علب تغليف مطبوعة، والسعر يُأكد على واتساب.",
    imageAlt: "علب مطبوعة مغلقة بتصميم علامة تجارية",
    color: "#eacbde",
    artwork: "packaging",
  },
  {
    id: "printing-menus",
    name: "منيو",
    englishName: "Menus",
    description: "منيو مطبوع للمطاعم والكافيهات بشكل واضح وسهل القراءة. اختار نوع الورق والحماية والكمية وهيظهر السعر حسب اختيارك.",
    englishDescription: "Printed menus for restaurants and cafes. Pick paper, protection and quantity to see the price for your combination.",
    shortDescription: "منيو للمطاعم والكافيهات بسعر حسب اختيارك.",
    imageAlt: "منيو مطبوع مفتوح على طاولة مطعم",
    color: "#ccd0e7",
    artwork: "stationery",
  },
  {
    id: "printing-calendars",
    name: "تقويم (نتيجة)",
    englishName: "Calendars",
    description: "تقويم ونتيجة مطبوعة باسم شركتك تتوزع على العملاء وتفضل قدامهم طول السنة. اختار نوع الورق والحماية والكمية وهيظهر السعر حسب اختيارك.",
    englishDescription: "Printed calendars with your company name, made to stay in front of your customers all year. Pick your options to see the price.",
    shortDescription: "نتيجة باسم شركتك بسعر حسب اختيارك.",
    imageAlt: "تقويم مكتب مطبوع بشهور السنة",
    color: "#cfe3c0",
    artwork: "stationery",
  },
  {
    id: "printing-notebooks",
    name: "نوت بوك وأجندة",
    englishName: "Notebooks and Agendas",
    description: "نوت بوك وأجندة مطبوعة للشركات والهدايا والتدريب. اختار نوع الورق والحماية والكمية وهيظهر السعر حسب اختيارك.",
    englishDescription: "Printed notebooks and agendas for companies, gifts and training. Pick your options to see the price.",
    shortDescription: "نوت بوك وأجندة للشركات بسعر حسب اختيارك.",
    imageAlt: "نوت بوك وأجندة بغلاف مطبوع",
    color: "#d9c7e7",
    artwork: "stationery",
  },
  {
    id: "printing-invitations",
    name: "دعوات",
    englishName: "Invitations",
    description: "دعوات مطبوعة للأفراح والمناسبات وافتتاحات الشركات. اختار نوع الورق والحماية والكمية وهيظهر السعر حسب اختيارك.",
    englishDescription: "Printed invitations for weddings, events and company openings. Pick your options to see the price.",
    shortDescription: "دعوات للمناسبات بسعر حسب اختيارك.",
    imageAlt: "دعوة مطبوعة أنيقة بزخارف بسيطة",
    color: "#f2d5c4",
    artwork: "cards",
  },
  {
    id: "printing-brochures",
    name: "بروشور",
    englishName: "Brochures",
    description: "بروشور مطبوع ومطوي لعرض خدماتك ومنتجاتك بشكل مرتب. اختار نوع الورق والحماية والكمية وهيظهر السعر حسب اختيارك.",
    englishDescription: "Folded printed brochures that present your services and products clearly. Pick your options to see the price.",
    shortDescription: "بروشور مطوي لخدماتك بسعر حسب اختيارك.",
    imageAlt: "بروشور مطوي مفتوح يعرض خدمات شركة",
    color: "#bfe0d8",
    artwork: "flyers",
  },
  {
    id: "printing-posters",
    name: "بوستر",
    englishName: "Posters",
    description: "بوستر مطبوع للإعلانات والعروض والفعاليات. اختار نوع الورق والحماية والكمية وهيظهر السعر حسب اختيارك.",
    englishDescription: "Printed posters for ads, offers and events. Pick your options to see the price.",
    shortDescription: "بوستر إعلاني بسعر حسب اختيارك.",
    imageAlt: "بوستر مطبوع معلق على حائط",
    color: "#f6d8a8",
    artwork: "flyers",
  },
];

function competitorProduct(seed: CompetitorProductSeed, categoryId: string): Product {
  return {
    id: seed.id,
    slug: seed.id,
    name: seed.name,
    englishName: seed.englishName,
    description: seed.description,
    englishDescription: seed.englishDescription,
    shortDescription: seed.shortDescription,
    image: seed.id,
    imageAlt: seed.imageAlt,
    gallery: [],
    categoryId,
    otherCategories: [],
    color: seed.color,
    artwork: seed.artwork,
    active: false,
    inquiries: true,
    saleMode: defaultSaleModeByProduct[seed.id] ?? "quote",
    customerChoices: [],
    customerChoicesInitialized: false,
    priceMatrixGroupIds: [],
    combinationPrices: [],
    listed: false,
    packs: [],
    sizeIds: [],
    paperIds: [],
    finishingIds: [],
    machineId: "",
    colors: [],
    turnaround: [],
    sides: [1],
    quantities: [1],
    pricing: { method: "markup", markupPct: 0 },
    overheadPct: 0,
    priceBreaks: [],
  };
}

/** Cover images that already ship in public/shop for the original demo
 * products; filled only when the product has no image yet. */
const knownProductImages: Record<string, { image: string; imageAlt: string }> = {
  "printing-letterheads": {
    image: "printing-letterheads",
    imageAlt: "أوراق رسمية ليترهيد مطبوعة بهوية شركة على مكتب",
  },
  "rubber-stamps": {
    image: "rubber-stamps",
    imageAlt: "أختام مطبوعة بجانب ورقة عليها طبعات دائرية ملونة",
  },
  "printing-business-cards": {
    image: "printing-business-cards",
    imageAlt: "كروت شخصية مطبوعة مرتبة على سطح مكتب",
  },
  "printing-stickers": {
    image: "printing-stickers",
    imageAlt: "شيت استيكرات وملصقات ملونة بأشكال مختلفة",
  },
  "notebook-covers-printing": {
    image: "notebook-covers-printing",
    imageAlt: "أغلفة مذكرات مطبوعة ملونة مرتبة فوق بعضها",
  },
  "printing-flyers": {
    image: "printing-flyers",
    imageAlt: "فلايرات مطبوعة ملونة مرتبة فوق بعضها",
  },
  "educational-notes-printing": {
    image: "educational-notes-printing",
    imageAlt: "مذكرات تعليمية مطبوعة ومجلدة بسلك",
  },
  "printing-presentation-folders": {
    image: "printing-presentation-folders",
    imageAlt: "فولدرات تقديم مطبوعة بجيب داخلي",
  },
  "logo-design": {
    image: "logo-design",
    imageAlt: "أوراق اسكتش تصميم لوجو بأشكال هندسية ملونة",
  },
  "print-design": {
    image: "print-design",
    imageAlt: "مجموعة مطبوعات ورقية مصممة بألوان زاهية",
  },
  "custom-boxes-design": {
    image: "custom-boxes-design",
    imageAlt: "علب وكراتين مطبوعة بتصميمات ملونة",
  },
  "printing-canvas": {
    image: "printing-canvas",
    imageAlt: "لوحة كانفاس مطبوعة على حامل خشبي",
  },
  "printing-seethrough": {
    image: "printing-seethrough",
    imageAlt: "فيلم سي ثرو مطبوع على زجاج واجهة",
  },
  "printing-banners": {
    image: "printing-banners",
    imageAlt: "بانر مطبوع كبير بألوان زاهية وحلقات تعليق",
  },
  "printing-flex": {
    image: "printing-flex",
    imageAlt: "لافتة فيليكس مضيئة بتصميم ملون",
  },
  "printing-vinyl": {
    image: "printing-vinyl",
    imageAlt: "رول فينيل مطبوع ملون مفتوح على سطح داكن",
  },
  "certificates-printing": {
    image: "certificates-printing",
    imageAlt: "شهادات مطبوعة أنيقة بختم ذهبي",
  },
  "printing-prescriptions": {
    image: "printing-prescriptions",
    imageAlt: "دفاتر روشتات طبية مطبوعة مرتبة",
  },
  "visual-identity": {
    image: "visual-identity",
    imageAlt: "مجموعة هوية بصرية مطبوعة تشمل أوراق وأظرف وكروت",
  },
  "facebook-design": {
    image: "facebook-design",
    imageAlt: "تصميمات سوشيال ميديا ملونة بجانب موبايل",
  },
  "instagram-design": {
    image: "instagram-design",
    imageAlt: "تصميمات إنستجرام ملونة حول موبايل",
  },
  "catalogue-design": {
    image: "catalogue-design",
    imageAlt: "كتالوج مطبوع مفتوح يعرض منتجات ملونة",
  },
  "bag-design": {
    image: "bag-design",
    imageAlt: "أكياس ورقية مطبوعة بتصميمات ملونة",
  },
  "thank-you-cards": {
    image: "thank-you-cards",
    imageAlt: "كروت شكر مطبوعة مع رسالة قصيرة للعملاء",
  },
  "appointment-cards": {
    image: "appointment-cards",
    imageAlt: "كروت مواعيد مطبوعة لتذكير العملاء بميعاد الزيارة",
  },
  "business-cards": { image: "printing-business-cards", imageAlt: "كروت شخصية مطبوعة مرتبة على سطح مكتب" },
  flyers: { image: "printing-flyers", imageAlt: "فلايرات مطبوعة ملونة مرتبة فوق بعضها" },
  "thank-you": { image: "thank-you-cards", imageAlt: "كروت شكر مطبوعة مع رسالة قصيرة للعملاء" },
  appointment: { image: "appointment-cards", imageAlt: "كروت مواعيد مطبوعة لتذكير العملاء بميعاد الزيارة" },
};

/**
 * Maps seeded choice values to master data only on an exact match, and only
 * where the mapping is still blank (an owner mapping is never overwritten):
 * - "80 جرام" / "100 جرام" -> طبع سليم 80 / 100 (exact name + gsm in the
 *   master seed). "130 جرام" and "كوشيه" have several equally exact master
 *   rows (coated/bristol, many coated weights), so they stay blank for the
 *   owner to map in the dashboard instead of guessing a stock.
 * - سيلوفان مطفي / لامع -> the finishing rows with exactly those names.
 * Price deltas are never touched: unpriced choices stay blank.
 */
export function enrichSeededChoiceMappings(
  config: Pick<ShopConfig, "choiceGroups" | "papers" | "finishing">,
): void {
  const paperById = new Map(config.papers.map((paper) => [paper.id, paper]));
  const finishingByName = new Map(
    config.finishing.map((item) => [item.name.trim(), item.id]),
  );
  const paperMapping: Record<string, string> = {
    "paper-80": "tba-slym-80",
    "paper-100": "tba-slym-100",
  };
  const finishingMapping: Record<string, string[]> = {
    "matte-lamination": ["سلوفان مطفي", "سيلوفان مطفي"],
    "gloss-lamination": ["سلوفان لامع", "سيلوفان لامع"],
  };
  for (const group of config.choiceGroups) {
    for (const value of group.values) {
      const paperId = paperMapping[value.id];
      if (paperId && !value.paperId && paperById.has(paperId))
        value.paperId = paperId;
      const names = finishingMapping[value.id];
      if (names && !value.finishingIds.length) {
        const finishingId = names
          .map((name) => finishingByName.get(name))
          .find(Boolean);
        if (finishingId) value.finishingIds = [finishingId];
      }
    }
  }
}

/** The seeded library as it ships in the clean catalog (defaults plus the
 * exact-match master mappings). */
export function seededChoiceGroups(): CustomerChoiceGroup[] {
  const groups = defaultChoiceGroups();
  enrichSeededChoiceMappings({
    choiceGroups: groups,
    papers: masterPapers as unknown as ShopConfig["papers"],
    finishing: masterFinishing as unknown as ShopConfig["finishing"],
  });
  return groups;
}

/**
 * One-time default catalog seeding. A config whose
 * defaultCatalogInitialized marker is already set is returned untouched, so
 * owner deletions, toggles and empty assignment lists are respected.
 */
export function applyDefaultCatalogSeeding(config: ShopConfig): ShopConfig {
  if (config.defaultCatalogInitialized) return config;
  const seeded = structuredClone(config);

  // Add missing competitor products (by id and slug, so an owner product
  // that already uses one of these identities is never duplicated).
  const categoryId = seeded.categories.some((item) => item.id === "original-catalog")
    ? "original-catalog"
    : seeded.categories[0]?.id;
  if (categoryId) {
    const ids = new Set(seeded.products.map((product) => product.id));
    const slugs = new Set(seeded.products.map((product) => product.slug));
    for (const seed of competitorProductSeeds) {
      if (ids.has(seed.id) || slugs.has(seed.id)) continue;
      seeded.products.push(competitorProduct(seed, categoryId));
      ids.add(seed.id);
      slugs.add(seed.id);
    }
  }

  enrichSeededChoiceMappings(seeded);

  const groupIds = new Set(seeded.choiceGroups.map((group) => group.id));
  for (const product of seeded.products) {
    const knownImage = knownProductImages[product.id];
    if (knownImage) {
      if (!product.image) product.image = knownImage.image;
      // Replace a missing alt, or the seeded alt that merely repeats the
      // product name, with a description of the actual cover image.
      if (!product.imageAlt?.trim() || product.imageAlt.trim() === product.name.trim())
        product.imageAlt = knownImage.imageAlt;
    }
    // Assign only known products that were never initialized and still have
    // no assignments; existing assignments are the owner's and stay as-is.
    if (!product.customerChoicesInitialized && !product.customerChoices.length) {
      const wanted = defaultChoiceGroupIdsByProduct[product.id] ?? [];
      product.customerChoices = wanted
        .filter((groupId) => groupIds.has(groupId))
        .map((groupId) => ({ groupId, valueOverrides: [] }));
    }
    if (!product.customerChoicesInitialized) {
      // First seeding only: standard products start detailed-price,
      // large-format/custom/design start quote-request. Afterwards the
      // owner's own mode switch is respected.
      const mode = defaultSaleModeByProduct[product.id];
      if (mode) {
        product.saleMode = mode;
        if (!product.active) product.inquiries = true;
      }
      if (!product.priceMatrixGroupIds.length) {
        const assigned = new Set(product.customerChoices.map((a) => a.groupId));
        product.priceMatrixGroupIds = ["sides", "quantity"].filter((groupId) =>
          assigned.has(groupId),
        );
      }
    }
    product.customerChoicesInitialized = true;
  }
  seeded.defaultCatalogInitialized = true;
  return seeded;
}

export function cleanProductionState(): State {
  // Preserve source product identities and copy, but never publish demo-era
  // pricing inputs, materials, machinery, finishing, shipping or minimums.
  // Until the owner verifies these commercial/production facts, every product
  // is an inquiry and every specification/rate stays unavailable.
  const source = structuredClone(demoConfig);
  const imported = importedConfig();
  const config = applyDefaultCatalogSeeding(configSchema.parse({
    ...source,
    categories: [{
      id: "original-catalog",
      name: "القائمة الأصلية",
      description: "أسماء من القائمة الأصلية؛ نطاق الخدمات والتوافر غير مؤكد.",
    }],
    papers: masterPapers, sizes: [], machines: [], finishing: masterFinishing,
    products: [
      ...source.products,
      ...imported.products.filter(
        product => !["printing-business-cards", "printing-flyers"].includes(product.id),
      ),
    ].map(product => ({
      ...product,
      categoryId: "original-catalog",
      otherCategories: [],
      description: "اسم من القائمة الأصلية؛ التوافر والمواصفات غير مؤكدة حالياً.",
      shortDescription: "",
      englishDescription: product.englishName
        ? "Original catalog label; availability and specifications are not currently confirmed."
        : undefined,
      seoTitle: undefined,
      seoDescription: undefined,
      seoTitleEn: undefined,
      seoDescriptionEn: undefined,
      socialTitle: undefined,
      socialDescription: undefined,
      imageAlt: product.name,
      active: false,
      inquiries: true,
      saleMode: defaultSaleModeByProduct[product.id] ?? ("quote" as const),
      customerChoices: [],
      customerChoicesInitialized: false,
      priceMatrixGroupIds: [],
      combinationPrices: [],
      listed: false,
      packs: [],
      sizeIds: [],
      paperIds: [],
      finishingIds: [],
      machineId: "",
      colors: [],
      turnaround: [],
      sides: [1],
      quantities: [1],
      pricing: { method: "markup" as const, markupPct: 0 },
      overheadPct: 0,
      priceBreaks: [],
    })),
    // Seeded, editable choice library. Default assignments, competitor
    // quote products and exact-match master mappings are applied by
    // applyDefaultCatalogSeeding below; prices stay blank for the owner.
    choiceGroups: defaultChoiceGroups(),
    choiceLibraryInitialized: true,
    defaultCatalogInitialized: false,
    discounts: [],
    shipping: [{ id: "delivery-confirmation", name: "تأكيد التوصيل بعد المراجعة", fee: "0", enabled: false }],
    settings: {
      ...source.settings,
      home: undefined,
      about: "",
      policyNote: "",
      artworkNote: "",
      headline: "اطبع كل حاجة من مكان واحد",
      description: "كروت وفلايرات واستيكرز وتغليف وكل مطبوعات شغلك من مكان واحد. اختار منتجك واطلب عرض سعر على واتساب.",
      banner: "",
      pricesVerified: false,
      transferEnabled: false,
      transferInstructions: "",
      quoteRequestsEnabled: false,
      minimumOrder: "0",
      minJobPrice: "0",
      whatsapp: "201515775759",
      email: "",
      address: "",
    },
  }));
  if (config.products.length !== 34 || !config.defaultCatalogInitialized || config.products.some(product => product.active || !product.inquiries ||
      product.packs.length || product.quantities.length !== 1 || product.quantities[0] !== 1 ||
      product.sides.length !== 1 || product.sides[0] !== 1 || product.pricing.method !== "markup" ||
      product.pricing.markupPct !== 0 ||
      product.overheadPct !== 0 || product.priceBreaks.length) ||
      competitorProductSeeds.some(seed => {
        const product = config.products.find(item => item.id === seed.id);
        return !product || product.saleMode !== (defaultSaleModeByProduct[seed.id] ?? "quote") || product.active ||
          !product.inquiries || product.listed || product.packs.length ||
          product.image !== seed.id || !product.customerChoices.length;
      }) ||
      config.products.some(product => !product.customerChoicesInitialized) ||
      config.sizes.length || config.machines.length ||
      config.shipping.some(option => option.enabled) || config.settings.pricesVerified || config.settings.transferEnabled) {
    throw new Error("Review the source production catalog before initialization.");
  }
  return {
    stagingProject: productionProject,
    config, staff: [], orders: [], quotations: [], uploads: [], audit: [], priceHistory: [],
  };
}

// The empty production placeholder may carry extra empty collections or keys
// (quotations, media, shipping, discounts, an empty settings object, ...) left
// by earlier writers. Those still count as the untouched baseline; any real
// record, non-empty collection or meaningful setting denies it, so a state
// with real data is never replaced by the clean catalog.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null || value === "" || value === false ||
      value === 0 || value === "0") return true;
  if (Array.isArray(value)) return value.length === 0;
  if (isRecord(value)) return Object.values(value).every(isEmptyValue);
  return false;
}

const baselineCollections = [
  "staff", "orders", "uploads", "audit", "priceHistory",
  "quotations", "media", "reorderOperations", "authChanges",
] as const;
const baselineConfigCollections = [
  "categories", "papers", "sizes", "machines", "finishing", "products",
  "shipping", "discounts",
] as const;

export function isEmptyProductionBaseline(value: unknown): boolean {
  if (!isRecord(value) || value.stagingProject !== productionProject) return false;
  if (value.ownerBootstrap != null || value.ownerReady === true ||
      value.homeDraft != null || value.previousHome != null) return false;
  for (const key of baselineCollections) {
    const collection = value[key];
    if (collection !== undefined && !(Array.isArray(collection) && collection.length === 0))
      return false;
  }
  const knownStateKeys = new Set<string>([
    "stagingProject", "config", "ownerBootstrap", "ownerReady",
    "homeDraft", "previousHome", ...baselineCollections,
  ]);
  for (const [key, entry] of Object.entries(value))
    if (!knownStateKeys.has(key) && !isEmptyValue(entry)) return false;
  const config = value.config;
  if (config === undefined) return true;
  if (!isRecord(config)) return false;
  for (const key of baselineConfigCollections) {
    const collection = config[key];
    if (collection !== undefined && !(Array.isArray(collection) && collection.length === 0))
      return false;
  }
  if (config.settings !== undefined &&
      !(isRecord(config.settings) && Object.values(config.settings).every(isEmptyValue)))
    return false;
  // The seeded choice library alone is not real data: an untouched baseline
  // may already carry the defaults (and the initialized flag). Owner-edited
  // groups differ from the seed and deny the baseline.
  if (config.choiceLibraryInitialized !== undefined &&
      typeof config.choiceLibraryInitialized !== "boolean")
    return false;
  if (config.defaultCatalogInitialized !== undefined &&
      typeof config.defaultCatalogInitialized !== "boolean")
    return false;
  if (config.choiceGroups !== undefined &&
      !(Array.isArray(config.choiceGroups) &&
        (config.choiceGroups.length === 0 || isSeededChoiceLibrary(config.choiceGroups))))
    return false;
  const knownConfigKeys = new Set<string>([
    ...baselineConfigCollections, "settings",
    "choiceGroups", "choiceLibraryInitialized", "defaultCatalogInitialized",
  ]);
  for (const [key, entry] of Object.entries(config))
    if (!knownConfigKeys.has(key) && !isEmptyValue(entry)) return false;
  return true;
}

// Stored state written by older versions may miss whole config sections
// (shipping, discounts, settings, ...) or carry partial settings. Reading
// must never throw on such a shape: merge the stored config over the safe
// clean-production defaults, keep every real stored record, and only fall
// back per-section when a stored section is missing, empty or invalid.
function validItems<T>(value: unknown, schema: z.ZodType<T>): T[] {
  if (!Array.isArray(value)) return [];
  const items: T[] = [];
  for (const entry of value) {
    const parsed = schema.safeParse(entry);
    if (parsed.success) items.push(parsed.data);
  }
  return items;
}

function dedupeBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter(item => {
    const value = key(item);
    if (seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}

function isSeededChoiceLibrary(value: unknown[]): boolean {
  const parsed = value.map(entry => choiceGroupSchema.safeParse(entry));
  if (parsed.some(entry => !entry.success)) return false;
  const groups = parsed.map(entry => (entry as { data: CustomerChoiceGroup }).data);
  // Both the blank-mapping seed and the shipped seed with exact-match
  // master mappings count as untouched; any owner edit differs.
  return JSON.stringify(groups) === JSON.stringify(defaultChoiceGroups()) ||
    JSON.stringify(groups) === JSON.stringify(seededChoiceGroups());
}

// Repairs the customer-choice layer in raw stored data without ever deleting
// a product or record: malformed groups/values/assignments/overrides and
// mappings to missing master rows are dropped, defaults are re-pointed at a
// surviving value, and a legacy product without a valid saleMode derives it
// from its inquiries/active flags (inactive legacy products start as quote).
function sanitizeChoiceGroups(
  value: unknown,
  paperIds: Set<string>,
  finishingIds: Set<string>,
): CustomerChoiceGroup[] {
  if (!Array.isArray(value)) return [];
  const groups: CustomerChoiceGroup[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || !Array.isArray(entry.values)) continue;
    const values = dedupeBy(
      validItems(entry.values, choiceGroupSchema.shape.values.element),
      item => item.id,
    ).map(item => ({
      ...item,
      paperId: item.paperId && paperIds.has(item.paperId) ? item.paperId : "",
      finishingIds: item.finishingIds.filter(id => finishingIds.has(id)),
    }));
    if (!values.length) continue;
    const parsed = choiceGroupSchema.safeParse({ ...entry, values });
    if (!parsed.success) continue;
    const group = parsed.data;
    if (group.defaultValueId &&
        !group.values.some(item => item.id === group.defaultValueId))
      group.defaultValueId = "";
    groups.push(group);
  }
  return dedupeBy(groups, item => item.id);
}

function sanitizeStoredProducts(
  value: unknown,
  groups: CustomerChoiceGroup[],
): unknown {
  if (!Array.isArray(value)) return value;
  const byId = new Map(groups.map(group => [group.id, group]));
  return value.map(entry => {
    if (!isRecord(entry)) return entry;
    const product: Record<string, unknown> = { ...entry };
    if (product.saleMode !== "quote" && product.saleMode !== "detailed")
      product.saleMode =
        (typeof product.id === "string" && defaultSaleModeByProduct[product.id]) ||
        (product.inquiries === true || product.active !== true ? "quote" : "detailed");
    if (typeof product.customerChoicesInitialized !== "boolean")
      product.customerChoicesInitialized = false;
    if (!Array.isArray(product.priceMatrixGroupIds))
      product.priceMatrixGroupIds = [];
    if (!Array.isArray(product.combinationPrices))
      product.combinationPrices = [];
    const assignments: Record<string, unknown>[] = [];
    const seen = new Set<string>();
    if (Array.isArray(product.customerChoices)) {
      for (const raw of product.customerChoices) {
        if (!isRecord(raw) || typeof raw.groupId !== "string" ||
            seen.has(raw.groupId)) continue;
        const group = byId.get(raw.groupId);
        if (!group) continue;
        seen.add(raw.groupId);
        const valueIds = new Set(group.values.map(item => item.id));
        const overrides: Record<string, unknown>[] = [];
        const seenOverrides = new Set<string>();
        if (Array.isArray(raw.valueOverrides)) {
          for (const override of raw.valueOverrides) {
            if (!isRecord(override) || typeof override.valueId !== "string" ||
                !valueIds.has(override.valueId) ||
                seenOverrides.has(override.valueId)) continue;
            seenOverrides.add(override.valueId);
            const clean: Record<string, unknown> = { valueId: override.valueId };
            if (typeof override.enabled === "boolean") clean.enabled = override.enabled;
            if (typeof override.label === "string" && override.label.trim())
              clean.label = override.label;
            if (typeof override.hint === "string") clean.hint = override.hint;
            if (typeof override.priceDelta === "string" &&
                (override.priceDelta === "" || /^\d{1,8}(\.\d{1,4})?$/.test(override.priceDelta)))
              clean.priceDelta = override.priceDelta;
            overrides.push(clean);
          }
        }
        assignments.push({
          groupId: raw.groupId,
          ...(typeof raw.defaultValueId === "string" &&
              valueIds.has(raw.defaultValueId)
            ? { defaultValueId: raw.defaultValueId }
            : {}),
          valueOverrides: overrides,
        });
      }
    }
    product.customerChoices = assignments;
    const assignedIds = new Set(assignments.map(a => a.groupId));
    const matrixIds = Array.isArray(product.priceMatrixGroupIds)
      ? [...new Set(product.priceMatrixGroupIds.filter(
          (groupId): groupId is string =>
            typeof groupId === "string" && assignedIds.has(groupId)))]
      : [];
    product.priceMatrixGroupIds = matrixIds;
    const matrixKey = [...matrixIds].sort().join("|");
    product.combinationPrices = Array.isArray(product.combinationPrices)
      ? product.combinationPrices.filter((entry) => {
          if (!isRecord(entry) || !Array.isArray(entry.selections)) return false;
          const selections = entry.selections;
          return (
            selections.map(sel => isRecord(sel) ? sel.groupId : "").sort().join("|") === matrixKey &&
            selections.every(sel =>
              isRecord(sel) &&
              typeof sel.groupId === "string" &&
              typeof sel.valueId === "string" &&
              byId.get(sel.groupId)?.values.some(value => value.id === sel.valueId)) &&
            (entry.price === "" || (typeof entry.price === "string" && /^\d{1,8}(\.\d{1,4})?$/.test(entry.price))) &&
            (entry.cost === "" || entry.cost === undefined || (typeof entry.cost === "string" && /^\d{1,8}(\.\d{1,4})?$/.test(entry.cost)))
          );
        })
      : [];
    return product;
  });
}

export function normalizeStoredConfig(value: unknown): ShopConfig {
  const defaults = cleanProductionState().config;
  const stored = isRecord(value) ? value : {};
  const storedSettings = isRecord(stored.settings) ? { ...stored.settings } : {};
  // An empty stored WhatsApp means "not set yet", not "hide the number":
  // fall back to the shop's real default number.
  if (storedSettings.whatsapp === "") delete storedSettings.whatsapp;
  // Retired launch copy the owner asked to replace everywhere; only the
  // exact old defaults are mapped, owner-edited text is never touched.
  if (storedSettings.headline === "دليل المطبوعات") delete storedSettings.headline;
  if (storedSettings.description === "تصفّح دليل المطبوعات. مواصفات التنفيذ والتكلفة والتسليم غير مؤكدة حالياً.")
    delete storedSettings.description;
  const pick = <T>(key: string, fallback: T[]): unknown =>
    Array.isArray(stored[key]) && stored[key].length > 0 ? stored[key] : fallback;
  // Choice mappings are repaired against the master rows that will actually
  // be used: stored rows when present, otherwise the seeded defaults.
  const masterIds = (key: "papers" | "finishing", fallback: { id: string }[]) => {
    if (!Array.isArray(stored[key]) || stored[key].length === 0)
      return new Set(fallback.map(item => item.id));
    const items = key === "papers"
      ? validItems(stored[key], paperSchema)
      : validItems(stored[key], finishingSchema);
    return new Set(items.map(item => item.id));
  };
  const storedGroups = sanitizeChoiceGroups(
    stored.choiceGroups,
    masterIds("papers", defaults.papers),
    masterIds("finishing", defaults.finishing),
  );
  // Uninitialized library with no valid groups gets the editable seed;
  // existing groups are preserved; an initialized-but-empty library is the
  // owner's deletion and is respected.
  const choiceLibraryInitialized = true;
  const choiceGroups = storedGroups.length
    ? storedGroups
    : stored.choiceLibraryInitialized === true
      ? []
      : defaultChoiceGroups();
  const storedProducts = Array.isArray(stored.products) && stored.products.length > 0
    ? sanitizeStoredProducts(stored.products, choiceGroups)
    : defaults.products;
  const candidate = {
    categories: pick("categories", defaults.categories),
    papers: pick("papers", defaults.papers),
    sizes: pick("sizes", defaults.sizes),
    machines: pick("machines", defaults.machines),
    finishing: pick("finishing", defaults.finishing),
    products: storedProducts,
    choiceGroups,
    choiceLibraryInitialized,
    defaultCatalogInitialized: stored.defaultCatalogInitialized === true,
    shipping: pick("shipping", defaults.shipping),
    discounts: Array.isArray(stored.discounts) ? stored.discounts : defaults.discounts,
    settings: { ...defaults.settings, ...storedSettings },
  };
  const parsed = configSchema.safeParse(candidate);
  if (parsed.success) {
    // One-time default catalog seeding for legacy stored configs; a config
    // that already carries the marker is returned exactly as stored.
    const seeded = applyDefaultCatalogSeeding(parsed.data);
    const reseeded = configSchema.safeParse(seeded);
    return reseeded.success ? reseeded.data : parsed.data;
  }

  // A stored section is malformed: keep the valid records, repair broken
  // references by deactivating (never deleting or repricing) products, and
  // fill anything still missing from the safe defaults.
  const categories = dedupeBy(validItems(stored.categories, categorySchema), item => item.id);
  const papers = dedupeBy(validItems(stored.papers, paperSchema), item => item.id);
  const sizes = dedupeBy(validItems(stored.sizes, sizeSchema), item => item.id);
  const machines = dedupeBy(validItems(stored.machines, machineSchema), item => item.id);
  const finishing = dedupeBy(validItems(stored.finishing, finishingSchema), item => item.id);
  const shipping = dedupeBy(validItems(stored.shipping, shippingSchema), item => item.id);
  const discounts = dedupeBy(validItems(stored.discounts, discountSchema), item => item.code);
  let products = dedupeBy(
    dedupeBy(validItems(storedProducts, productSchema), item => item.id),
    item => item.slug,
  );
  const repaired: ShopConfig = {
    categories: categories.length ? categories : structuredClone(defaults.categories),
    papers: papers.length || Array.isArray(stored.papers) && stored.papers.length ? papers : structuredClone(defaults.papers),
    sizes,
    machines,
    finishing: finishing.length || Array.isArray(stored.finishing) && stored.finishing.length ? finishing : structuredClone(defaults.finishing),
    products: products.length ? products : structuredClone(defaults.products),
    choiceGroups: structuredClone(choiceGroups),
    choiceLibraryInitialized,
    defaultCatalogInitialized: stored.defaultCatalogInitialized === true,
    shipping: shipping.length ? shipping : structuredClone(defaults.shipping),
    discounts,
    settings: { ...defaults.settings },
  };
  for (const [key, schema] of Object.entries(settingsSchema.shape)) {
    if (!(key in storedSettings)) continue;
    const field = schema.safeParse(storedSettings[key]);
    if (field.success)
      (repaired.settings as Record<string, unknown>)[key] = field.data;
  }
  const categoryIds = new Set(repaired.categories.map(item => item.id));
  const paperIds = new Set(repaired.papers.map(item => item.id));
  const sizeIds = new Set(repaired.sizes.map(item => item.id));
  const machineIds = new Set(repaired.machines.map(item => item.id));
  const finishingIds = new Set(repaired.finishing.map(item => item.id));
  const unpricedPapers = new Set(
    repaired.papers.filter(item => Number(item.pricePerUnit) <= 0).map(item => item.id));
  const unpricedFinishing = new Set(
    repaired.finishing.filter(item => Number(item.price) <= 0).map(item => item.id));
  // Drop choice mappings whose master row did not survive repair; the
  // groups, assignments and products themselves stay.
  for (const group of repaired.choiceGroups)
    for (const value of group.values) {
      if (value.paperId && !paperIds.has(value.paperId)) value.paperId = "";
      value.finishingIds = value.finishingIds.filter(id => finishingIds.has(id));
    }
  products = repaired.products;
  // Assignments pointing at groups/values that did not survive repair (or
  // at a library the owner emptied) are dropped; the product itself stays.
  const survivingGroups = new Map(
    repaired.choiceGroups.map(group => [group.id, group]));
  for (const product of products) {
    product.customerChoices = product.customerChoices
      .filter(assignment => survivingGroups.has(assignment.groupId))
      .map(assignment => {
        const valueIds = new Set(
          survivingGroups.get(assignment.groupId)!.values.map(value => value.id));
        return {
          ...assignment,
          defaultValueId: assignment.defaultValueId &&
              valueIds.has(assignment.defaultValueId)
            ? assignment.defaultValueId
            : undefined,
          valueOverrides: assignment.valueOverrides.filter(
            override => valueIds.has(override.valueId)),
        };
      });
  }
  for (const product of products) {
    for (const categoryId of [product.categoryId, ...product.otherCategories])
      if (!categoryIds.has(categoryId)) {
        repaired.categories.push({ id: categoryId, name: categoryId, description: "" });
        categoryIds.add(categoryId);
      }
    product.paperIds = product.paperIds.filter(id => paperIds.has(id));
    product.sizeIds = product.sizeIds.filter(id => sizeIds.has(id));
    product.finishingIds = product.finishingIds.filter(id => finishingIds.has(id));
    if (!machineIds.has(product.machineId)) product.machineId = "";
    if (product.listed && ((product.active && !product.packs.length) ||
        new Set(product.packs.map(pack => pack.id)).size !== product.packs.length ||
        product.packs.some(pack => Number(pack.price) <= 0 || (product.active && !pack.cost))))
      product.listed = false;
    if (product.active && !product.listed &&
        (!product.sizeIds.length || !product.paperIds.length || !product.machineId ||
         product.paperIds.some(id => unpricedPapers.has(id)) ||
         product.finishingIds.some(id => unpricedFinishing.has(id)))) {
      product.active = false;
      product.inquiries = true;
    }
  }
  const seededRepaired = applyDefaultCatalogSeeding(repaired);
  const reparsed = configSchema.safeParse(seededRepaired);
  return reparsed.success ? reparsed.data : defaults;
}
