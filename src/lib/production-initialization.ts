import { z } from "zod";
import { importedConfig } from "./catalog-import";
import {
  categorySchema, choiceGroupSchema, configSchema, discountSchema, finishingSchema, machineSchema,
  paperSchema, productSchema, reviewSchema, settingsSchema, shippingSchema, sizeSchema, starterSchema, workSchema, offerSchema,
  type ShopConfig,
} from "./schema";
import { defaultChoiceGroups, type CustomerChoiceGroup } from "./customer-choices";
import { demoConfig } from "./seed";
import {
  defaultCategories, defaultCategoryIdByProduct, placeholderCategoryIds,
} from "./categories";
import { bundledGalleries, derivedGalleryImages, isBundledImage } from "./product-image";
import {
  seededAutoPricing, seededChoiceDeltas, seededCombinationPrices,
  seededQuantities, seededStartingPrices,
} from "./launch-prices";
import { defaultAutoPricing } from "./schema";
import { defaultStarters } from "./starters";
import { defaultProductDetails } from "./product-details";
import { masterFinishing, masterPapers } from "./master-data-seed";
import { applyChoiceFit20261229 } from "./choice-fit";
import { applyOffersCategory } from "./categories";
import { NO_ZONE } from "./shipping-zones";
import { applyWorkbook20261224 } from "./workbook-20261224";
import {
  vistaprintChoiceGroups, vistaprintProductSeeds, vistaprintQuantityLadders,
} from "./vistaprint-catalog";
import type { State } from "./storage";
import { fixSalesClaim } from "./display-text";
import { pricedExcelNewChoiceGroups, pricedExcelUpdate } from "./priced-excel-20261222-data";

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
  "printing-roll-up": ["roll-up-size", "quantity-small"],
  "printing-paper-bags": ["protection", "sides", "quantity"],
  "printing-boxes": PROTECTION_QTY,
  "printing-menus": ALL_GROUPS,
  "printing-calendars": ALL_GROUPS,
  "printing-notebooks": ALL_GROUPS,
  "printing-invitations": ALL_GROUPS,
  "printing-brochures": ALL_GROUPS,
  "printing-posters": ALL_GROUPS,
  // Additional products added 2026-12-18.
  "printing-envelopes": ["paper-type", "quantity"],
  "invoice-books": PAPER_SIDES_QTY,
  "id-cards": ALL_GROUPS,
  "printing-lanyards": ["sides", "quantity"],
  "tote-bags": ["quantity-small"],
  "x-banner": ["quantity-small"],
  "light-box": ["quantity-small"],
  "pop-up-stand": ["quantity-small"],
  "pizza-boxes": PROTECTION_QTY,
  "mouse-pads": PROTECTION_QTY,
  "event-wristbands": ["quantity"],
  uniforms: ["quantity-small"],
};
// Vistaprint-catalog expansion assignments.
for (const seed of vistaprintProductSeeds)
  defaultChoiceGroupIdsByProduct[seed.id] = seed.choiceGroupIds;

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
  "printing-envelopes": "detailed",
  "invoice-books": "detailed",
  "id-cards": "detailed",
  // Lanyards are a standard quantity-tier product, so detailed-price.
  "printing-lanyards": "detailed",
  "tote-bags": "quote",
  "x-banner": "quote",
  "light-box": "quote",
  "pop-up-stand": "quote",
  "pizza-boxes": "quote",
  "mouse-pads": "detailed",
  "event-wristbands": "detailed",
  uniforms: "quote",
};
for (const seed of vistaprintProductSeeds)
  defaultSaleModeByProduct[seed.id] = seed.saleMode;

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
    description: "تقويم ونتيجة مطبوعة باسم شركتك تتوزع على العملاء وتفضل قدامهم طول السنة. اختار نوع الورق والكمية وهيظهر السعر حسب اختيارك.",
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
    description: "نوت بوك وأجندة مطبوعة للشركات والهدايا والتدريب. اختار نوع الورق والكمية وهيظهر السعر حسب اختيارك.",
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

/** Additional products the owner asked to add on 2026-12-18 for catalog
 * breadth (patterns studied from a competitor; no images, prices or text
 * copied). No prices are invented, and the owner can delete or archive
 * any product he does not actually offer. */
export const additionalProductSeeds: CompetitorProductSeed[] = [
  { id: "printing-envelopes", name: "أظرف", englishName: "Envelopes",
    description: "أظرف مطبوعة باسم ولوجو شركتك لمراسلات تليق بشغلك. اختار نوع الورق والكمية وهيظهر السعر حسب اختيارك.",
    englishDescription: "Printed envelopes with your company name and logo. Pick paper and quantity to see the price.",
    shortDescription: "أظرف باسم شركتك بسعر حسب اختيارك.", imageAlt: "أظرف مطبوعة من مطبعتي", color: "#ccd0e7", artwork: "stationery" },
  { id: "invoice-books", name: "دفتر فواتير", englishName: "Invoice Books",
    description: "دفتر فواتير مطبوع ببيانات محلك أو شركتك. اختار نوع الورق والكمية وهيظهر السعر حسب اختيارك.",
    englishDescription: "Printed invoice books with your business details. Pick your options to see the price.",
    shortDescription: "دفتر فواتير ببياناتك بسعر حسب اختيارك.", imageAlt: "دفتر فواتير مطبوع من مطبعتي", color: "#cfe3c0", artwork: "stationery" },
  { id: "id-cards", name: "كارنيهات وبطاقة هوية", englishName: "ID Cards",
    description: "كارنيهات وبطاقات هوية للموظفين والطلاب والأعضاء. اختار الحماية والكمية وهيظهر السعر حسب اختيارك.",
    englishDescription: "ID cards for staff, students and members. Pick your options to see the price.",
    shortDescription: "كارنيهات للموظفين والأعضاء بسعر حسب اختيارك.", imageAlt: "كارنيه مطبوع من مطبعتي", color: "#b9d9df", artwork: "cards" },
  { id: "printing-lanyards", name: "لانيارد", englishName: "Lanyards",
    description: "لانيارد مطبوع باسم شركتك أو فعاليتك لحمل الكارنيهات. اختار الكمية وهيظهر السعر حسب اختيارك.",
    englishDescription: "Printed lanyards with your company or event name. Pick a quantity to see the price.",
    shortDescription: "لانيارد باسم شركتك بسعر حسب اختيارك.", imageAlt: "لانيارد مطبوع من مطبعتي", color: "#d9c7e7", artwork: "packaging" },
  { id: "tote-bags", name: "حقائب قماش", englishName: "Tote Bags",
    description: "حقائب قماش مطبوعة بلوجو علامتك للهدايا والفعاليات. اختار الكمية، والسعر النهائي يُأكد على واتساب حسب الخامة والمقاس.",
    englishDescription: "Printed tote bags with your logo for gifts and events. The final price is confirmed on WhatsApp.",
    shortDescription: "حقائب قماش بلوجو علامتك، والسعر يُأكد على واتساب.", imageAlt: "حقيبة قماش مطبوعة من مطبعتي", color: "#e2dcba", artwork: "packaging" },
  { id: "x-banner", name: "إكس بانر", englishName: "X Banner Stand",
    description: "إكس بانر خفيف للمعارض والمحلات والفعاليات. اختار الكمية، والسعر النهائي يُأكد على واتساب حسب المقاس.",
    englishDescription: "Lightweight X banner stand for exhibitions and shops. The final price is confirmed on WhatsApp by size.",
    shortDescription: "ستاند عرض خفيف، والسعر يُأكد على واتساب.", imageAlt: "إكس بانر مطبوع من مطبعتي", color: "#bfe0d8", artwork: "flyers" },
  { id: "light-box", name: "لايت بوكس", englishName: "Light Box",
    description: "لايت بوكس مضيء لواجهة محلك أو معرضك. اختار الكمية، والسعر النهائي يُأكد على واتساب حسب المقاس والتنفيذ.",
    englishDescription: "Illuminated light box for your shop front or exhibition. The final price is confirmed on WhatsApp.",
    shortDescription: "لافتة مضيئة لواجهتك، والسعر يُأكد على واتساب.", imageAlt: "لايت بوكس مضيء من مطبعتي", color: "#f6d8a8", artwork: "flyers" },
  { id: "pop-up-stand", name: "بوب أب", englishName: "Pop-up Stand",
    description: "بوب أب لخلفيات المعارض والمؤتمرات والتصوير. اختار الكمية، والسعر النهائي يُأكد على واتساب حسب المقاس.",
    englishDescription: "Pop-up backdrop stand for exhibitions, conferences and photos. The final price is confirmed on WhatsApp by size.",
    shortDescription: "خلفية عرض للمعارض، والسعر يُأكد على واتساب.", imageAlt: "بوب أب مطبوع من مطبعتي", color: "#f2d5c4", artwork: "flyers" },
  { id: "pizza-boxes", name: "علب بيتزا", englishName: "Pizza Boxes",
    description: "علب بيتزا مطبوعة باسم ولوجو محلك. اختار الكمية، والسعر النهائي يُأكد على واتساب حسب المقاس والخامة.",
    englishDescription: "Printed pizza boxes with your shop name and logo. The final price is confirmed on WhatsApp.",
    shortDescription: "علب بيتزا باسم محلك، والسعر يُأكد على واتساب.", imageAlt: "علبة بيتزا مطبوعة من مطبعتي", color: "#eacbde", artwork: "packaging" },
  { id: "mouse-pads", name: "ماوس باد", englishName: "Mouse Pads",
    description: "ماوس باد مطبوع بلوجو شركتك لمكاتب الموظفين والهدايا. اختار الكمية وهيظهر السعر حسب اختيارك.",
    englishDescription: "Printed mouse pads with your company logo. Pick a quantity to see the price.",
    shortDescription: "ماوس باد بلوجو شركتك بسعر حسب اختيارك.", imageAlt: "ماوس باد مطبوع من مطبعتي", color: "#ccd0e7", artwork: "stationery" },
  { id: "event-wristbands", name: "أساور فعاليات", englishName: "Event Wristbands",
    description: "أساور فعاليات مطبوعة للمؤتمرات والحفلات وتنظيم الدخول. اختار الكمية وهيظهر السعر حسب اختيارك.",
    englishDescription: "Printed event wristbands for conferences, parties and entry control. Pick a quantity to see the price.",
    shortDescription: "أساور لتنظيم الفعاليات بسعر حسب اختيارك.", imageAlt: "أساور فعاليات مطبوعة من مطبعتي", color: "#cfe3c0", artwork: "packaging" },
  { id: "uniforms", name: "يونيفورم", englishName: "Uniforms",
    description: "يونيفورم مطبوع أو مطرز بلوجو شركتك لفريق العمل. اختار الكمية، والسعر النهائي يُأكد على واتساب حسب الخامة والمقاسات.",
    englishDescription: "Uniforms printed or embroidered with your company logo. The final price is confirmed on WhatsApp.",
    shortDescription: "يونيفورم لفريقك، والسعر يُأكد على واتساب.", imageAlt: "يونيفورم مطبوع من مطبعتي", color: "#b9d9df", artwork: "packaging" },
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
    imageAlt: `${seed.name} على خلفية كحلي بسيطة`,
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
    pricingMode: "fixed",
    autoPricing: defaultAutoPricing(),
    startingPrice: "",
    startingPriceUnit: "",
    turnaroundText: "",
    seededPrice: false,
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
    // Internal defaults so automatic pricing understands the choice out of
    // the box; the owner can remap in the advanced internal area anytime.
    "paper-130": "kwshyh-slym-130",
    "paper-coated": "kwshyh-slym-150",
    "card-paper-300": "kwshyh-slym-300",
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
  for (const category of defaultCategories)
    if (!seeded.categories.some((item) => item.id === category.id))
      seeded.categories.push(structuredClone(category));
  if (seeded.categories.length) {
    const ids = new Set(seeded.products.map((product) => product.id));
    const slugs = new Set(seeded.products.map((product) => product.slug));
    for (const seed of competitorProductSeeds) {
      if (ids.has(seed.id) || slugs.has(seed.id)) continue;
      seeded.products.push(competitorProduct(seed, defaultCategoryIdByProduct[seed.id] ?? seeded.categories[0].id));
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
      if (!product.imageAlt?.trim() || product.imageAlt.trim() === product.name.trim() ||
          legacyImageAlts.has(product.imageAlt.trim()))
        product.imageAlt = `${product.name} من مطبعتي`;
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

const legacyImageAlts = new Set([
  "أختام مطبوعة بجانب ورقة عليها طبعات دائرية ملونة",
  "أغلفة مذكرات مطبوعة ملونة مرتبة فوق بعضها",
  "أكياس ورقية مطبوعة بتصميمات ملونة",
  "أكياس ورقية مطبوعة بلوجو محل",
  "أوراق اسكتش تصميم لوجو بأشكال هندسية ملونة",
  "أوراق رسمية ليترهيد مطبوعة بهوية شركة على مكتب",
  "بانر مطبوع كبير بألوان زاهية وحلقات تعليق",
  "بروشور مطوي مفتوح يعرض خدمات شركة",
  "بوستر مطبوع معلق على حائط",
  "تصميمات إنستجرام ملونة حول موبايل",
  "تصميمات سوشيال ميديا ملونة بجانب موبايل",
  "تقويم مكتب مطبوع بشهور السنة",
  "دعوة مطبوعة أنيقة بزخارف بسيطة",
  "دفاتر روشتات طبية مطبوعة مرتبة",
  "رول أب مطبوع معروض على حامل قابل للطي",
  "رول فينيل مطبوع ملون مفتوح على سطح داكن",
  "شهادات مطبوعة أنيقة بختم ذهبي",
  "شيت استيكرات وملصقات ملونة بأشكال مختلفة",
  "علب مطبوعة مغلقة بتصميم علامة تجارية",
  "علب وكراتين مطبوعة بتصميمات ملونة",
  "فلايرات مطبوعة ملونة مرتبة فوق بعضها",
  "فولدرات تقديم مطبوعة بجيب داخلي",
  "فيلم سي ثرو مطبوع على زجاج واجهة",
  "كتالوج مطبوع مفتوح يعرض منتجات ملونة",
  "كروت شخصية مطبوعة مرتبة على سطح مكتب",
  "كروت شكر مطبوعة مع رسالة قصيرة للعملاء",
  "كروت مواعيد مطبوعة لتذكير العملاء بميعاد الزيارة",
  "لافتة فيليكس مضيئة بتصميم ملون",
  "لوحة كانفاس مطبوعة على حامل خشبي",
  "مجموعة مطبوعات ورقية مصممة بألوان زاهية",
  "مجموعة هوية بصرية مطبوعة تشمل أوراق وأظرف وكروت",
  "مذكرات تعليمية مطبوعة ومجلدة بسلك",
  "منيو مطبوع مفتوح على طاولة مطعم",
  "نوت بوك وأجندة بغلاف مطبوع",
]);


/** Simple factual customer descriptions for the original catalog products.
 * They replace the internal placeholder that used to leak to customers;
 * every one stays editable in the dashboard, and an owner-written
 * description is never overwritten (only the exact placeholder or an
 * empty description is repaired). No specs, prices or claims invented. */
export const placeholderDescription =
  "اسم من القائمة الأصلية؛ التوافر والمواصفات غير مؤكدة حالياً.";
export const defaultProductDescriptions: Record<string, string> = {
  "business-cards": "كروت شخصية مطبوعة ببياناتك وبيانات التواصل، تسيبها مع العميل بعد كل مقابلة.",
  "printing-business-cards": "كروت شخصية مطبوعة ببياناتك وبيانات التواصل، تسيبها مع العميل بعد كل مقابلة.",
  flyers: "فلايرات مطبوعة لتوزيع عروضك والتعريف بخدماتك.",
  "printing-flyers": "فلايرات مطبوعة لتوزيع عروضك والتعريف بخدماتك.",
  "thank-you": "كروت شكر مطبوعة تضيف رسالة قصيرة مع كل شحنة أو هدية لعملائك.",
  "thank-you-cards": "كروت شكر مطبوعة تضيف رسالة قصيرة مع كل شحنة أو هدية لعملائك.",
  appointment: "كروت مواعيد مطبوعة تذكّر زوار العيادة أو المكتب بميعاد الزيارة الجاية.",
  "appointment-cards": "كروت مواعيد مطبوعة تذكّر زوار العيادة أو المكتب بميعاد الزيارة الجاية.",
  "printing-letterheads": "أوراق رسمية ليترهيد مطبوعة بهوية شركتك لمراسلاتك وخطاباتك.",
  "rubber-stamps": "أختام مطبوعة باسم نشاطك أو بياناته لتكرارها على المستندات.",
  "printing-stickers": "استيكرات وملصقات مطبوعة لتمييز عبواتك ومنتجاتك بعلامتك.",
  "notebook-covers-printing": "أغلفة مذكرات مطبوعة بتصميمك لتمييز الكراسات والدفاتر.",
  "educational-notes-printing": "طباعة مذكرات تعليمية وملفات تدريب بشكل مرتب وواضح.",
  "printing-presentation-folders": "فولدرات تقديم مطبوعة لتجميع عروض الأسعار ومستندات شركتك.",
  "logo-design": "خدمة تصميم لوجو يعرّف نشاطك ويليق بعلامتك.",
  "print-design": "خدمة تصميم مطبوعات ورقية جاهزة للطباعة على ذوق علامتك.",
  "custom-boxes-design": "خدمة تصميم علب وكراتين وتوزيع بيانات المنتج عليها.",
  "printing-canvas": "طباعة كانفاس لعرض صورك وأعمالك الفنية على الحائط.",
  "printing-seethrough": "طباعة سي ثرو للإعلانات على الواجهات الزجاجية.",
  "printing-banners": "بانر مطبوع يعرض رسالتك في الفعاليات أو أمام المحل.",
  "printing-flex": "فيليكس مضيء لعرض اسم نشاطك أو إعلانك على مساحة كبيرة.",
  "printing-vinyl": "فينيل مطبوع لتغطية الأسطح برسومات أو إعلانات مخصصة.",
  "certificates-printing": "شهادات مطبوعة لتكريم المشاركين في الدورات والمناسبات.",
  "printing-prescriptions": "دفاتر روشتات مطبوعة ببيانات العيادة لوصفات ومتابعة المرضى.",
  "visual-identity": "خدمة تصميم هوية بصرية توحّد شكل علامتك على المطبوعات والمنصات.",
  "facebook-design": "خدمة تصميم محتوى بصري لصفحتك على فيسبوك.",
  "instagram-design": "خدمة تصميم محتوى بصري لحسابك على إنستجرام.",
  "catalogue-design": "خدمة تصميم كتالوج يرتب صور منتجاتك وبياناتها بشكل واضح.",
  "bag-design": "خدمة تصميم أكياس وتوزيع عناصر علامتك عليها.",
};

/** Repairs customer-visible descriptions: the internal placeholder and
 * empty descriptions become the simple factual default above. Runs on
 * every read because it only ever touches those two exact states. */
export function repairCustomerDescriptions(config: ShopConfig): ShopConfig {
  let changed = false;
  const products = config.products.map((product) => {
    const fallback = defaultProductDescriptions[product.id] ??
      [...competitorProductSeeds, ...additionalProductSeeds, ...vistaprintProductSeeds]
        .find((seed) => seed.id === product.id)?.description;
    if (fallback && (!product.description?.trim() ||
        product.description.trim() === placeholderDescription)) {
      changed = true;
      return { ...product, description: fallback };
    }
    return product;
  });
  return changed ? { ...config, products } : config;
}

/**
 * One-time category + gallery seeding (owner-directed 2026-12-18).
 * Adds the seven customer categories, moves known products that still sit
 * in a placeholder category (or a missing one) into their real category,
 * drops empty placeholder categories, and fills each bundled-image
 * product's gallery with its derived detail + size-guide images.
 * Gated by categorySystemInitialized / productGalleryInitialized: once set,
 * owner category edits, hidden categories, reassignments and cleared
 * galleries are respected exactly as stored. Unknown owner products and
 * deliberately chosen categories are never moved, and no price, dimension
 * or product record is created or deleted here.
 */
export function applyCategoryAndGallerySeeding(config: ShopConfig): ShopConfig {
  if (config.categorySystemInitialized && config.productGalleryInitialized &&
      config.additionalProductsInitialized)
    return config;
  const seeded = structuredClone(config);
  if (!seeded.additionalProductsInitialized) {
    for (const category of defaultCategories)
      if (!seeded.categories.some((item) => item.id === category.id))
        seeded.categories.push(structuredClone(category));
    const ids = new Set(seeded.products.map((product) => product.id));
    const slugs = new Set(seeded.products.map((product) => product.slug));
    const groupIds = new Set(seeded.choiceGroups.map((group) => group.id));
    for (const seed of additionalProductSeeds) {
      if (ids.has(seed.id) || slugs.has(seed.id)) continue;
      const product = competitorProduct(
        seed, defaultCategoryIdByProduct[seed.id] ?? seeded.categories[0].id);
      product.customerChoices = (defaultChoiceGroupIdsByProduct[seed.id] ?? [])
        .filter((groupId) => groupIds.has(groupId))
        .map((groupId) => ({ groupId, valueOverrides: [] }));
      product.customerChoicesInitialized = true;
      product.gallery = derivedGalleryImages(bundledGalleries[seed.id]?.main ?? seed.id);
      const assigned = new Set(product.customerChoices.map((a) => a.groupId));
      product.priceMatrixGroupIds = ["sides", "quantity"].filter((groupId) =>
        assigned.has(groupId));
      seeded.products.push(product);
      ids.add(seed.id);
      slugs.add(seed.id);
    }
    // Roll-up needs a size choice (its price depends on size) and large
    // items need realistic small quantities instead of 100-1000.
    for (const group of defaultChoiceGroups())
      if (["roll-up-size", "quantity-small"].includes(group.id) &&
          !seeded.choiceGroups.some((item) => item.id === group.id))
        seeded.choiceGroups.push(group);
    const rollUp = seeded.products.find((product) => product.id === "printing-roll-up");
    if (rollUp) {
      rollUp.customerChoices = [
        { groupId: "roll-up-size", valueOverrides: [] },
        { groupId: "quantity-small", valueOverrides: [] },
      ].filter((assignment) =>
        seeded.choiceGroups.some((group) => group.id === assignment.groupId));
    }
    seeded.additionalProductsInitialized = true;
  }
  if (!seeded.categorySystemInitialized) {
    for (const category of defaultCategories)
      if (!seeded.categories.some((item) => item.id === category.id))
        seeded.categories.push(structuredClone(category));
    const categoryIds = new Set(seeded.categories.map((item) => item.id));
    for (const product of seeded.products) {
      const mapped = defaultCategoryIdByProduct[product.id];
      if (mapped && (placeholderCategoryIds.has(product.categoryId) ||
          !categoryIds.has(product.categoryId)))
        product.categoryId = mapped;
      product.otherCategories = product.otherCategories.filter(
        (id) => id !== product.categoryId && !placeholderCategoryIds.has(id) &&
          categoryIds.has(id));
    }
    seeded.categories = seeded.categories.filter((category) =>
      !placeholderCategoryIds.has(category.id) ||
      seeded.products.some((product) =>
        product.categoryId === category.id ||
        product.otherCategories.includes(category.id)));
    const home = seeded.settings.home;
    if (home && (!home.categories.length ||
        home.categories.every((id) => placeholderCategoryIds.has(id))))
      home.categories = defaultCategories
        .map((category) => category.id)
        .filter((id) => seeded.categories.some((item) => item.id === id));
    seeded.categorySystemInitialized = true;
  }
  if (!seeded.productGalleryInitialized) {
    for (const product of seeded.products) {
      const image = product.image || knownProductImages[product.id]?.image || "";
      const derived = derivedGalleryImages(image);
      if (derived.length && !product.gallery?.length)
        product.gallery = derived;
      if (derived.length && (!product.imageAlt?.trim() ||
          product.imageAlt.trim() === product.name.trim() ||
          legacyImageAlts.has(product.imageAlt.trim())))
        product.imageAlt = `${product.name} من مطبعتي`;
    }
    seeded.productGalleryInitialized = true;
  }
  return seeded;
}

/**
 * One-time per-product detail seeding (owner-directed 2026-12-18): fills
 * the rich detail sections (about / included / design requirements /
 * FAQs) for known products that have none yet, and repairs the seeded
 * cover alt that described the old navy-backdrop photos. Gated by
 * productDetailsInitialized: once set, owner edits and deletions of
 * these sections are respected exactly as stored.
 */
export function applyProductDetailsSeeding(config: ShopConfig): ShopConfig {
  if (config.productDetailsInitialized) return config;
  const seeded = structuredClone(config);
  for (const product of seeded.products) {
    if (!product.details) {
      const details = defaultProductDetails(product.id);
      if (details) product.details = details;
    }
    if (product.imageAlt?.includes("على خلفية كحلي بسيطة"))
      product.imageAlt = product.imageAlt.replace(
        " على خلفية كحلي بسيطة", " من مطبعتي");
  }
  seeded.productDetailsInitialized = true;
  return seeded;
}


/**
 * One-time launch seeding (owner-directed 2026-12-18): prices for every
 * product + v4 photography. Detailed products get the seeded combination
 * table (sides x 100/200/500/1000) marked seeded; quote products get a
 * seeded "يبدأ من" starting price. Choices outside the matrix (paper /
 * cellophane) get flat seeded additions so a price always displays, and
 * a two-sides value that does not apply to the product is disabled.
 * Gated by launchPricesSeeded / productImagesV4Seeded: once set, owner
 * edits, deletions and re-pricing are respected exactly, and re-seeding
 * never overwrites an owner price. A product that already carries any
 * owner-entered combination price is left completely alone.
 */
export function applyLaunchSeeding(config: ShopConfig): ShopConfig {
  if (config.launchPricesSeeded && config.productImagesV4Seeded) return config;
  const seeded = structuredClone(config);
  const groupById = new Map(seeded.choiceGroups.map((group) => [group.id, group]));

  if (!seeded.productImagesV4Seeded) {
    for (const product of seeded.products) {
      const gallery = bundledGalleries[product.id];
      if (!gallery) continue;
      // Upgrade only bundled/empty imagery; an owner upload stays.
      if (!product.image || isBundledImage(product.image)) {
        product.image = gallery.main;
        const storedGallery = product.gallery ?? [];
        if (!storedGallery.length || storedGallery.every((image) => isBundledImage(image)))
          product.gallery = [gallery.detail, gallery.size];
        if (!product.imageAlt?.trim() || product.imageAlt.trim() === product.name.trim() ||
            product.imageAlt.includes("من مطبعتي") || legacyImageAlts.has(product.imageAlt.trim()))
          product.imageAlt = gallery.alt;
      }
    }
    seeded.productImagesV4Seeded = true;
  }

  if (!seeded.launchPricesSeeded) {
    for (const product of seeded.products) {
      const autoSeed = seededAutoPricing[product.id];
      if (autoSeed) {
        product.autoPricing = {
          ...defaultAutoPricing(),
          ...autoSeed,
          paperId: autoSeed.paperId && seeded.papers.some((paper) => paper.id === autoSeed.paperId)
            ? autoSeed.paperId : "",
        };
      }
      const starting = seededStartingPrices[product.id];
      if (starting && product.saleMode === "quote" && !product.startingPrice) {
        product.startingPrice = String(starting.price);
        if (!product.startingPriceUnit) product.startingPriceUnit = starting.unit;
        product.seededPrice = true;
      }
      const table = seededCombinationPrices[product.id];
      if (!table || product.saleMode !== "detailed") continue;
      if (product.combinationPrices.some((entry) => entry.price && !entry.seeded)) continue;
      // Matrix = sides x quantity where assigned; otherwise quantity only.
      const assigned = new Set(product.customerChoices.map((a) => a.groupId));
      const matrix = ["sides", "quantity"].filter((groupId) => assigned.has(groupId));
      if (!matrix.includes("quantity")) continue;
      product.priceMatrixGroupIds = matrix;
      const entries: Product["combinationPrices"] = [];
      seededQuantities.forEach((quantity, index) => {
        const quantitySelection = { groupId: "quantity", valueId: `qty-${quantity}` };
        if (matrix.includes("sides")) {
          entries.push({
            selections: [{ groupId: "sides", valueId: "one-side" }, quantitySelection],
            price: String(table.oneSide[index]), cost: "", seeded: true,
          });
          if (table.twoSides)
            entries.push({
              selections: [{ groupId: "sides", valueId: "two-sides" }, quantitySelection],
              price: String(table.twoSides[index]), cost: "", seeded: true,
            });
        } else {
          entries.push({
            selections: [quantitySelection],
            price: String(table.oneSide[index]), cost: "", seeded: true,
          });
        }
      });
      // Keep only combinations whose values exist in the library.
      product.combinationPrices = entries.filter((entry) =>
        entry.selections.every((sel) =>
          groupById.get(sel.groupId)?.values.some((value) => value.id === sel.valueId)));
      if (!product.combinationPrices.length) continue;
      product.seededPrice = true;
      // Two sides does not apply to this product: hide that value.
      if (matrix.includes("sides") && !table.twoSides) {
        const assignment = product.customerChoices.find((a) => a.groupId === "sides");
        if (assignment && !assignment.valueOverrides.some((o) => o.valueId === "two-sides"))
          assignment.valueOverrides.push({ valueId: "two-sides", enabled: false });
        if (assignment?.defaultValueId === "two-sides") assignment.defaultValueId = "one-side";
      }
      // Flat seeded additions for paper / cellophane choices, only where
      // the owner has not priced the value themselves.
      for (const assignment of product.customerChoices) {
        const deltas = seededChoiceDeltas[assignment.groupId];
        if (!deltas) continue;
        for (const [valueId, priceDelta] of Object.entries(deltas)) {
          const existing = assignment.valueOverrides.find((o) => o.valueId === valueId);
          if (existing) {
            if (existing.priceDelta === undefined) existing.priceDelta = priceDelta;
          } else {
            assignment.valueOverrides.push({ valueId, enabled: true, priceDelta });
          }
        }
      }
    }
    seeded.launchPricesSeeded = true;
  }
  return seeded;
}


/**
 * One-time Vistaprint-catalog seeding (owner-directed 2026-12-20). Adds
 * every Egypt-feasible Vistaprint product that is missing, with choices,
 * gallery, details and preliminary seeded prices attached. Add-missing-only
 * by id and slug: an owner product already using that identity wins and is
 * left completely alone, existing products/categories/groups are never
 * modified, and once vistaprintCatalogInitialized is set, owner deletions
 * and edits are respected forever.
 */
export function applyVistaprintCatalogSeeding(config: ShopConfig): ShopConfig {
  if (config.vistaprintCatalogInitialized) return config;
  const seeded = structuredClone(config);
  for (const category of defaultCategories)
    if (!seeded.categories.some((item) => item.id === category.id))
      seeded.categories.push(structuredClone(category));
  // Only this round's new groups are added, and only into a live library:
  // an initialized-but-empty library is an owner deletion and stays empty,
  // and a group the owner deleted is never resurrected.
  if (seeded.choiceGroups.length)
    for (const group of vistaprintChoiceGroups)
      if (!seeded.choiceGroups.some((item) => item.id === group.id))
        seeded.choiceGroups.push(structuredClone(group) as CustomerChoiceGroup);
  enrichSeededChoiceMappings(seeded);
  const groupById = new Map(seeded.choiceGroups.map((group) => [group.id, group]));
  const ids = new Set(seeded.products.map((product) => product.id));
  const slugs = new Set(seeded.products.map((product) => product.slug));
  for (const seed of vistaprintProductSeeds) {
    if (ids.has(seed.id) || slugs.has(seed.id)) continue;
    const product = competitorProduct(
      seed,
      seeded.categories.some((item) => item.id === seed.categoryId)
        ? seed.categoryId
        : seeded.categories[0].id,
    );
    const gallery = bundledGalleries[seed.id];
    if (gallery) {
      product.image = gallery.main;
      product.gallery = [gallery.detail, gallery.size];
      product.imageAlt = gallery.alt;
    }
    product.saleMode = seed.saleMode;
    product.customerChoices = seed.choiceGroupIds
      .filter((groupId) => groupById.has(groupId))
      .map((groupId) => ({ groupId, valueOverrides: [] as Product["customerChoices"][number]["valueOverrides"] }));
    product.customerChoicesInitialized = true;
    product.details = structuredClone(seed.details) as Product["details"];
    if (seed.saleMode === "quote" && seed.starting) {
      product.startingPrice = String(seed.starting.price);
      product.startingPriceUnit = seed.starting.unit;
      product.seededPrice = true;
    }
    if (seed.saleMode === "detailed" && seed.combination) {
      const assigned = new Set(product.customerChoices.map((a) => a.groupId));
      const matrix = seed.priceMatrixGroupIds.filter((groupId) => assigned.has(groupId));
      const ladderGroupId = matrix.find((groupId) => vistaprintQuantityLadders[groupId]);
      const ladder = ladderGroupId ? vistaprintQuantityLadders[ladderGroupId] : [];
      const entries: Product["combinationPrices"] = [];
      ladder.forEach((step, index) => {
        const quantitySelection = { groupId: ladderGroupId!, valueId: step.valueId };
        if (matrix.includes("sides")) {
          entries.push({
            selections: [{ groupId: "sides", valueId: "one-side" }, quantitySelection],
            price: String(seed.combination!.oneSide[index]), cost: "", seeded: true,
          });
          if (seed.combination!.twoSides)
            entries.push({
              selections: [{ groupId: "sides", valueId: "two-sides" }, quantitySelection],
              price: String(seed.combination!.twoSides[index]), cost: "", seeded: true,
            });
        } else {
          entries.push({
            selections: [quantitySelection],
            price: String(seed.combination!.oneSide[index]), cost: "", seeded: true,
          });
        }
      });
      product.combinationPrices = entries.filter((entry) =>
        entry.selections.every((sel) =>
          groupById.get(sel.groupId)?.values.some((value) => value.id === sel.valueId)));
      if (product.combinationPrices.length) {
        product.priceMatrixGroupIds = matrix;
        product.seededPrice = true;
      }
      // Flat seeded additions for paper / cellophane choices outside the
      // matrix, so a detailed price can always display.
      for (const assignment of product.customerChoices) {
        const deltas = seededChoiceDeltas[assignment.groupId];
        if (!deltas) continue;
        for (const [valueId, priceDelta] of Object.entries(deltas))
          assignment.valueOverrides.push({ valueId, enabled: true, priceDelta });
      }
      product.autoPricing = {
        ...defaultAutoPricing(),
        ...seed.autoPricing,
        paperId: "",
      };
    }
    seeded.products.push(product);
    ids.add(seed.id);
    slugs.add(seed.id);
  }
  seeded.vistaprintCatalogInitialized = true;
  return seeded;
}

/**
 * One-time owner-approved market re-pricing (2026-12-22): business cards
 * and flyers move to the Egyptian market average the owner approved
 * ("اعتمد الكروت والفلاير الاتنين"). Only entries still carrying the old
 * seeded price are updated; a product with any owner-entered price is
 * left completely alone, and the flag makes it run exactly once.
 */
const marketPriceUpdate20261222: Record<string, {
  old: { oneSide: number[]; twoSides: number[] };
  next: { oneSide: number[]; twoSides: number[] };
}> = {
  "business-cards": {
    old: { oneSide: [150, 200, 300, 400], twoSides: [180, 240, 360, 480] },
    next: { oneSide: [200, 280, 450, 630], twoSides: [240, 336, 540, 756] },
  },
  "printing-business-cards": {
    old: { oneSide: [150, 200, 300, 400], twoSides: [180, 240, 360, 480] },
    next: { oneSide: [200, 280, 450, 630], twoSides: [240, 336, 540, 756] },
  },
  flyers: {
    old: { oneSide: [400, 600, 1100, 1700], twoSides: [500, 750, 1400, 2100] },
    next: { oneSide: [250, 380, 700, 1080], twoSides: [300, 456, 840, 1296] },
  },
  "printing-flyers": {
    old: { oneSide: [400, 600, 1100, 1700], twoSides: [500, 750, 1400, 2100] },
    next: { oneSide: [250, 380, 700, 1080], twoSides: [300, 456, 840, 1296] },
  },
};

export function applyMarketPriceUpdate20261222(config: ShopConfig): ShopConfig {
  if (config.marketPrices20261222Applied) return config;
  const updated = structuredClone(config);
  for (const product of updated.products) {
    const table = marketPriceUpdate20261222[product.id];
    if (!table || product.saleMode !== "detailed") continue;
    if (product.combinationPrices.some((entry) => entry.price && !entry.seeded)) continue;
    for (const entry of product.combinationPrices) {
      if (!entry.seeded) continue;
      const sides = entry.selections.find((sel) => sel.groupId === "sides")?.valueId;
      const quantity = entry.selections.find((sel) => sel.groupId === "quantity")?.valueId;
      const index = seededQuantities.findIndex((qty) => `qty-${qty}` === quantity);
      if (index < 0 || (sides !== "one-side" && sides !== "two-sides")) continue;
      const key = sides === "one-side" ? "oneSide" : "twoSides";
      if (Number(entry.price) === table.old[key][index])
        entry.price = String(table.next[key][index]);
    }
  }
  updated.marketPrices20261222Applied = true;
  return updated;
}

/**
 * One-time owner-supplied priced workbook (2026-12-22, «ظبط ده بقا وارفعه»):
 * market-reviewed combination/starting prices and customer choices for
 * 140 products. Business cards and flyers are excluded on purpose — the
 * workbook carried older tables that would revert the market prices the
 * owner approved earlier that day. A product is only touched while it
 * still carries the exact seeded prices/choices; any owner-entered price
 * or edited choice assignment leaves that part completely alone.
 */
export function applyPricedExcel20261222(config: ShopConfig): ShopConfig {
  if (config.pricedExcel20261222Applied) return applyCardPaper20261223(config);
  const updated = structuredClone(config);
  // An owner-emptied choice library stays empty; never resurrect it.
  for (const group of pricedExcelNewChoiceGroups)
    if (updated.choiceGroups.length &&
        !updated.choiceGroups.some((item) => item.id === group.id))
      updated.choiceGroups.push(structuredClone(group) as unknown as ShopConfig["choiceGroups"][number]);
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const groupIds = new Set(updated.choiceGroups.map((group) => group.id));
  for (const product of updated.products) {
    const update = pricedExcelUpdate[product.id];
    if (!update) continue;
    const newChoiceGroups = (update.newChoices as { groupId: string }[] | undefined) ?? [];
    if (update.newChoices && newChoiceGroups.every((a) => groupIds.has(a.groupId)) &&
        same(product.customerChoices, update.oldChoices) &&
        same(product.priceMatrixGroupIds, update.oldMatrix)) {
      product.customerChoices = structuredClone(update.newChoices) as ShopConfig["products"][number]["customerChoices"];
      product.priceMatrixGroupIds = [...(update.newMatrix ?? [])];
    }
    const ownerPriced = product.combinationPrices.some((entry) => entry.price && !entry.seeded);
    // Only replace combinations whose selection groups are all in the
    // product's (possibly just updated) price matrix, so a damaged or
    // customised choice library can never make the config invalid.
    const matrix = new Set(product.priceMatrixGroupIds);
    if (update.newCombos && update.oldCombos && !ownerPriced &&
        update.newCombos.every((entry) =>
          entry.selections.length === matrix.size &&
          entry.selections.every((sel) => matrix.has(sel.groupId)))) {
      const current = product.combinationPrices.map((entry) => ({
        selections: entry.selections, price: String(entry.price),
      }));
      if (same(current, update.oldCombos))
        product.combinationPrices = update.newCombos.map((entry) => ({
          selections: entry.selections, price: entry.price, cost: "", seeded: true,
        }));
    }
    if (update.starting && String(product.startingPrice) === update.starting.old &&
        product.startingPriceUnit === update.starting.oldUnit) {
      product.startingPrice = update.starting.next;
      product.startingPriceUnit = update.starting.nextUnit;
    }
  }
  updated.pricedExcel20261222Applied = true;
  return applyCardPaper20261223(updated);
}

/**
 * One-time owner-directed card paper (2026-12-23, «اعمل مجموعة ورق كروت
 * 300 و350 جرام»): business-card products get the dedicated card-paper
 * group (كوشيه 300 جرام recommended at the approved base price, 350 جرام
 * honestly unpriced until the owner sets its delta in the dashboard)
 * instead of the generic 80/100/130g paper-type group. Runs once; an
 * assignment the owner edited beyond the seeded deltas is left alone.
 */
const cardPaperProductIds = new Set([
  "business-cards", "printing-business-cards", "square-business-cards",
  "folded-business-cards", "qr-code-cards",
]);
export function applyCardPaper20261223(config: ShopConfig): ShopConfig {
  if (config.cardPaper20261223Applied) return config;
  const updated = structuredClone(config);
  if (updated.choiceGroups.length &&
      !updated.choiceGroups.some((group) => group.id === "card-paper")) {
    const group = defaultChoiceGroups().find((item) => item.id === "card-paper");
    if (group) updated.choiceGroups.push(group);
  }
  enrichSeededChoiceMappings(updated);
  if (updated.choiceGroups.some((group) => group.id === "card-paper")) {
    for (const product of updated.products) {
      if (!cardPaperProductIds.has(product.id)) continue;
      if (product.customerChoices.some((a) => a.groupId === "card-paper")) continue;
      const index = product.customerChoices.findIndex((a) => a.groupId === "paper-type");
      if (index >= 0) {
        const assignment = product.customerChoices[index];
        // Workbook-seeded deltas are superseded by the owner's new card
        // paper decision; only a custom label/hint or a disabled value
        // counts as a manual edit worth preserving.
        const ownerEdited = assignment.valueOverrides.some((o) =>
          o.label || o.hint || o.enabled === false);
        if (ownerEdited) continue;
        product.customerChoices[index] = {
          groupId: "card-paper", valueOverrides: [], defaultValueId: "card-paper-300",
        };
      }
    }
  }
  updated.cardPaper20261223Applied = true;
  return updated;
}

export function cleanProductionState(): State {
  // Preserve source product identities and copy, but never publish demo-era
  // pricing inputs, materials, machinery, finishing, shipping or minimums.
  // Until the owner verifies these commercial/production facts, every product
  // is an inquiry and every specification/rate stays unavailable.
  const source = structuredClone(demoConfig);
  const imported = importedConfig();
  const config = applyOffersCategory(applyChoiceFit20261229(applyWorkbook20261224(applyPricedExcel20261222(applyMarketPriceUpdate20261222(applyVistaprintCatalogSeeding(applyLaunchSeeding(applyProductDetailsSeeding(applyCategoryAndGallerySeeding(applyDefaultCatalogSeeding(configSchema.parse({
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
      description: defaultProductDescriptions[product.id] ?? product.description ?? "",
      shortDescription: "",
      englishDescription: product.englishName
        ? "Printed product from Matba3ty; pick your options to see the details."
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
    categorySystemInitialized: false,
    productGalleryInitialized: false,
    additionalProductsInitialized: false,
    productDetailsInitialized: false,
    launchPricesSeeded: false,
    productImagesV4Seeded: false,
    vistaprintCatalogInitialized: false,
    marketPrices20261222Applied: false,
    pricedExcel20261222Applied: false,
    cardPaper20261223Applied: false,
    priceTables: [],
    workbook20261224Applied: false,
    choiceFit20261229Applied: false,
    choiceSetup20261231: [],
    offersCategoryAdded: false,
    discounts: [],
    shipping: [{ ...NO_ZONE }],
    settings: {
      ...source.settings,
      home: undefined,
      about: "",
      policyNote: "",
      artworkNote: "",
      headline: "اطبع كل حاجة من مكان واحد",
      description: "كروت وفلايرات واستيكرز وتغليف وكل مطبوعات شغلك من مكان واحد. اختار منتجك واطلب على واتساب.",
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
  })))))))))));
  if (config.products.length !== 46 + vistaprintProductSeeds.length ||
      !config.vistaprintCatalogInitialized || !config.defaultCatalogInitialized ||
      !config.categorySystemInitialized || !config.productGalleryInitialized ||
      // The shop's own categories and the offers one.
      config.categories.length !== defaultCategories.length + 1 ||
      config.products.some(product =>
        product.categoryId !== defaultCategoryIdByProduct[product.id] ||
        product.gallery?.length !== 2 ||
        product.image !== bundledGalleries[product.id]?.main) ||
      !config.launchPricesSeeded || !config.productImagesV4Seeded ||
      config.products.some(product => product.saleMode === "detailed"
        ? !product.combinationPrices.length ||
          product.combinationPrices.some(entry => !entry.price || !entry.seeded)
        : !product.startingPrice) || config.products.some(product => product.active || !product.inquiries ||
      product.packs.length || product.quantities.length !== 1 || product.quantities[0] !== 1 ||
      product.sides.length !== 1 || product.sides[0] !== 1 || product.pricing.method !== "markup" ||
      product.pricing.markupPct !== 0 ||
      product.overheadPct !== 0 || product.priceBreaks.length) ||
      additionalProductSeeds.some(seed => {
        const product = config.products.find(item => item.id === seed.id);
        return !product || product.saleMode !== (defaultSaleModeByProduct[seed.id] ?? "quote") ||
          product.active || !product.inquiries || product.listed || product.packs.length ||
          product.image !== bundledGalleries[seed.id]?.main || !product.customerChoices.length;
      }) ||
      competitorProductSeeds.some(seed => {
        const product = config.products.find(item => item.id === seed.id);
        return !product || product.saleMode !== (defaultSaleModeByProduct[seed.id] ?? "quote") || product.active ||
          !product.inquiries || product.listed || product.packs.length ||
          product.image !== bundledGalleries[seed.id]?.main || !product.customerChoices.length;
      }) ||
      vistaprintProductSeeds.some(seed => {
        const product = config.products.find(item => item.id === seed.id);
        return !product || product.saleMode !== seed.saleMode || product.active ||
          !product.inquiries || product.listed || product.packs.length ||
          product.image !== bundledGalleries[seed.id]?.main || !product.customerChoices.length ||
          !product.seededPrice;
      }) ||
      config.products.some(product => !product.customerChoicesInitialized) ||
      !config.productDetailsInitialized ||
      config.products.some(product => !product.details?.about || !product.details.faqs.length) ||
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
  for (const key of ["categorySystemInitialized", "productGalleryInitialized", "additionalProductsInitialized", "vistaprintCatalogInitialized"] as const)
    if (config[key] !== undefined && typeof config[key] !== "boolean")
      return false;
  if (config.choiceGroups !== undefined &&
      !(Array.isArray(config.choiceGroups) &&
        (config.choiceGroups.length === 0 || isSeededChoiceLibrary(config.choiceGroups))))
    return false;
  const knownConfigKeys = new Set<string>([
    ...baselineConfigCollections, "settings",
    "choiceGroups", "choiceLibraryInitialized", "defaultCatalogInitialized",
    "categorySystemInitialized", "productGalleryInitialized", "additionalProductsInitialized",
    "vistaprintCatalogInitialized",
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
            if (typeof override.image === "string" && /^[a-z0-9-]{1,70}$/.test(override.image)) clean.image = override.image;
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

/** Replace only the exact unbacked sales claim in stored copy, wherever it
 * sits (choice hints, overrides, product text, settings). Every other
 * owner edit is preserved character for character. */
function fixStoredSalesClaim(value: unknown): unknown {
  if (typeof value === "string") return fixSalesClaim(value);
  if (Array.isArray(value)) return value.map(fixStoredSalesClaim);
  if (isRecord(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, fixStoredSalesClaim(entry)]),
    );
  return value;
}

export function normalizeStoredConfig(value: unknown): ShopConfig {
  const defaults = cleanProductionState().config;
  const stored = isRecord(value)
    ? (fixStoredSalesClaim(value) as Record<string, unknown>)
    : {};
  const storedSettings = isRecord(stored.settings) ? { ...stored.settings } : {};
  // An empty stored WhatsApp means "not set yet", not "hide the number":
  // fall back to the shop's real default number.
  if (storedSettings.whatsapp === "") delete storedSettings.whatsapp;
  // Retired launch copy the owner asked to replace everywhere; only the
  // exact old defaults are mapped, owner-edited text is never touched.
  if (storedSettings.headline === "دليل المطبوعات") delete storedSettings.headline;
  if (storedSettings.description === "تصفّح دليل المطبوعات. مواصفات التنفيذ والتكلفة والتسليم غير مؤكدة حالياً.")
    delete storedSettings.description;
  if (typeof storedSettings.description === "string")
    storedSettings.description = storedSettings.description.replace(
      "واطلب عرض سعر على واتساب", "واطلب على واتساب");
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
      : structuredClone(defaults.choiceGroups);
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
    categorySystemInitialized: stored.categorySystemInitialized === true,
    productGalleryInitialized: stored.productGalleryInitialized === true,
    additionalProductsInitialized: stored.additionalProductsInitialized === true,
    productDetailsInitialized: stored.productDetailsInitialized === true,
    launchPricesSeeded: stored.launchPricesSeeded === true,
    productImagesV4Seeded: stored.productImagesV4Seeded === true,
    vistaprintCatalogInitialized: stored.vistaprintCatalogInitialized === true,
    marketPrices20261222Applied: stored.marketPrices20261222Applied === true,
    pricedExcel20261222Applied: stored.pricedExcel20261222Applied === true,
    cardPaper20261223Applied: stored.cardPaper20261223Applied === true,
    priceTables: Array.isArray(stored.priceTables) ? stored.priceTables : defaults.priceTables,
    workbook20261224Applied: stored.workbook20261224Applied === true,
    choiceFit20261229Applied: stored.choiceFit20261229Applied === true,
    choiceSetup20261231: Array.isArray(stored.choiceSetup20261231) ? stored.choiceSetup20261231.filter((item): item is string => typeof item === "string") : [],
    offersCategoryAdded: stored.offersCategoryAdded === true,
    shipping: pick("shipping", defaults.shipping),
    discounts: Array.isArray(stored.discounts) ? stored.discounts : defaults.discounts,
    work: Array.isArray(stored.work) ? stored.work : [],
    reviews: Array.isArray(stored.reviews) ? stored.reviews : [],
    ...(Array.isArray(stored.starters) && { starters: stored.starters }),
    offers: Array.isArray(stored.offers) ? stored.offers : [],
    settings: { ...defaults.settings, ...storedSettings },
  };
  const parsed = configSchema.safeParse(candidate);
  if (parsed.success) {
    // Fill blank internal choice mappings (paper/finishing) so automatic
    // pricing understands customer choices; owner mappings are never touched.
    enrichSeededChoiceMappings(parsed.data);
    // One-time default catalog seeding for legacy stored configs; a config
    // that already carries the marker is returned exactly as stored.
    const seeded = applyOffersCategory(applyChoiceFit20261229(applyWorkbook20261224(applyPricedExcel20261222(applyMarketPriceUpdate20261222(applyVistaprintCatalogSeeding(applyLaunchSeeding(applyProductDetailsSeeding(applyCategoryAndGallerySeeding(applyDefaultCatalogSeeding(parsed.data))))))))));
    const reseeded = configSchema.safeParse(seeded);
    const complete = repairCustomerDescriptions(reseeded.success ? reseeded.data : parsed.data);
    // Seeding can add the very papers a blank mapping was waiting for. Fill
    // them now: otherwise the next read differs from this one, and the first
    // dashboard save after any other write is refused as a conflict.
    enrichSeededChoiceMappings(complete);
    return complete;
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
    categorySystemInitialized: stored.categorySystemInitialized === true,
    productGalleryInitialized: stored.productGalleryInitialized === true,
    additionalProductsInitialized: stored.additionalProductsInitialized === true,
    productDetailsInitialized: stored.productDetailsInitialized === true,
    launchPricesSeeded: stored.launchPricesSeeded === true,
    productImagesV4Seeded: stored.productImagesV4Seeded === true,
    vistaprintCatalogInitialized: stored.vistaprintCatalogInitialized === true,
    marketPrices20261222Applied: stored.marketPrices20261222Applied === true,
    pricedExcel20261222Applied: stored.pricedExcel20261222Applied === true,
    cardPaper20261223Applied: stored.cardPaper20261223Applied === true,
    priceTables: Array.isArray(stored.priceTables) ? stored.priceTables : defaults.priceTables,
    workbook20261224Applied: stored.workbook20261224Applied === true,
    choiceFit20261229Applied: stored.choiceFit20261229Applied === true,
    choiceSetup20261231: Array.isArray(stored.choiceSetup20261231) ? stored.choiceSetup20261231.filter((item): item is string => typeof item === "string") : [],
    offersCategoryAdded: stored.offersCategoryAdded === true,
    shipping: shipping.length ? shipping : structuredClone(defaults.shipping),
    discounts,
    work: dedupeBy(validItems(stored.work, workSchema), item => item.id),
    reviews: dedupeBy(validItems(stored.reviews, reviewSchema), item => item.id),
    starters: Array.isArray(stored.starters) ? dedupeBy(validItems(stored.starters, starterSchema), item => item.id) : structuredClone(defaultStarters),
    offers: dedupeBy(validItems(stored.offers, offerSchema), item => item.id),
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
        repaired.categories.push({ id: categoryId, name: categoryId, description: "", visible: true, sortOrder: 0, seoTitle: "", seoDescription: "", turnaroundText: "" });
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
  const seededRepaired = applyOffersCategory(applyChoiceFit20261229(applyWorkbook20261224(applyPricedExcel20261222(applyMarketPriceUpdate20261222(applyVistaprintCatalogSeeding(applyLaunchSeeding(applyProductDetailsSeeding(applyCategoryAndGallerySeeding(applyDefaultCatalogSeeding(repaired))))))))));
  const reparsed = configSchema.safeParse(seededRepaired);
  return repairCustomerDescriptions(reparsed.success ? reparsed.data : defaults);
}
