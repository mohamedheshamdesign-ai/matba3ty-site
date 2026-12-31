import type { ShopConfig } from "./schema";
import { vistaprintProductSeeds } from "./vistaprint-catalog";

export type Category = ShopConfig["categories"][number];

/** The shop's customer-facing categories, in display order. Every product
 * belongs to exactly one of them; the owner can add, rename, reorder or
 * hide categories in the dashboard afterwards. */
export const defaultCategories: Category[] = [
  {
    id: "cards",
    name: "كروت وبطاقات",
    description: "كروت شخصية وكروت شكر ومواعيد ودعوات تليق بشغلك ومناسباتك.",
    visible: true,
    sortOrder: 10,
    seoTitle: "كروت وبطاقات مطبوعة",
    seoDescription:
      "اطبع كروت شخصية وكروت شكر ومواعيد ودعوات من مطبعتي، واختار الورق والحماية والكمية بنفسك.",
    turnaroundText: "",
  },
  {
    id: "flyers-brochures",
    name: "فلايرات وبروشورات",
    description: "فلايرات وبروشورات وبوسترات ومنيو لتوصيل عروضك وخدماتك بوضوح.",
    visible: true,
    sortOrder: 20,
    seoTitle: "فلايرات وبروشورات وبوسترات مطبوعة",
    seoDescription:
      "اطبع فلايرات وبروشورات وبوسترات ومنيو من مطبعتي باختيارات بسيطة للورق والحماية والكمية.",
    turnaroundText: "",
  },
  {
    id: "paper-notebooks",
    name: "أوراق ومذكرات",
    description: "ليترهيد وروشتات وشهادات ومذكرات ونوت بوك وفولدرات لشغل المكتب والدراسة.",
    visible: true,
    sortOrder: 30,
    seoTitle: "أوراق رسمية ومذكرات ونوت بوك مطبوعة",
    seoDescription:
      "اطبع ليترهيد وروشتات وشهادات ومذكرات ونوت بوك وفولدرات من مطبعتي باختيارات واضحة.",
    turnaroundText: "",
  },
  {
    id: "stickers-vinyl",
    name: "استيكرات وملصقات",
    description: "استيكرات وملصقات وفينيل وسي ثرو للمنتجات والواجهات والتغليف.",
    visible: true,
    sortOrder: 40,
    seoTitle: "استيكر وملصقات وفينيل مطبوع",
    seoDescription:
      "اطبع استيكرات وملصقات وفينيل وسي ثرو من مطبعتي، والسعر النهائي يُأكد حسب المقاس والخامة.",
    turnaroundText: "",
  },
  {
    id: "packaging",
    name: "تغليف وأكياس وعلب",
    description: "أكياس ورقية وعلب مطبوعة باسم ولوجو محلك لتغليف وتسليم يليق بعلامتك.",
    visible: true,
    sortOrder: 50,
    seoTitle: "أكياس ورقية وعلب مطبوعة",
    seoDescription:
      "اطبع أكياس ورقية وعلب تغليف مطبوعة من مطبعتي، والسعر النهائي يُأكد على واتساب حسب المقاس.",
    turnaroundText: "",
  },
  {
    id: "large-format",
    name: "دعاية ومقاسات كبيرة",
    description: "رول أب وبانر وفيليكس وكانفاس للمعارض والمحلات والفعاليات.",
    visible: true,
    sortOrder: 60,
    seoTitle: "رول أب وبانر ودعاية بمقاسات كبيرة",
    seoDescription:
      "اطبع رول أب وبانر وفيليكس وكانفاس من مطبعتي، والسعر النهائي يُأكد حسب المقاس والخامة.",
    turnaroundText: "",
  },
  {
    id: "promotional",
    name: "منتجات ترويجية وهدايا",
    description: "لانيارد وحقائب قماش وماوس باد وأساور فعاليات ويونيفورم باسم علامتك.",
    visible: true,
    sortOrder: 65,
    seoTitle: "منتجات ترويجية وهدايا مطبوعة",
    seoDescription:
      "اطبع لانيارد وحقائب قماش وماوس باد وأساور فعاليات ويونيفورم من مطبعتي باختيارات بسيطة.",
    turnaroundText: "",
  },
  {
    id: "design-services",
    name: "خدمات تصميم",
    description: "تصميم لوجو وهوية بصرية ومطبوعات وتغليف وسوشيال ميديا على ذوق علامتك.",
    visible: true,
    sortOrder: 70,
    seoTitle: "خدمات تصميم لوجو وهوية بصرية ومطبوعات",
    seoDescription:
      "اطلب تصميم لوجو أو هوية بصرية أو مطبوعات أو تغليف أو سوشيال ميديا من مطبعتي.",
    turnaroundText: "",
  },
];

/** Headings for the English catalog page. Categories the owner adds later
 * have no English name, so their products fall under «More products». */
export const categoryNamesEn: Record<string, string> = {
  offers: "Offers",
  cards: "Cards",
  "flyers-brochures": "Flyers, brochures and menus",
  "paper-notebooks": "Stationery and notebooks",
  "stickers-vinyl": "Stickers and labels",
  packaging: "Bags, boxes and packaging",
  "large-format": "Banners and large format",
  promotional: "Promotional items and gifts",
  "design-services": "Design services",
};

/** The one category each known product belongs to. Covers the whole
 * whole catalog exactly once; unknown owner products are never moved. */
export const defaultCategoryIdByProduct: Record<string, string> = {
  // كروت وبطاقات
  "business-cards": "cards",
  "printing-business-cards": "cards",
  "thank-you": "cards",
  "thank-you-cards": "cards",
  appointment: "cards",
  "appointment-cards": "cards",
  "printing-invitations": "cards",
  // فلايرات وبروشورات
  flyers: "flyers-brochures",
  "printing-flyers": "flyers-brochures",
  "printing-brochures": "flyers-brochures",
  "printing-posters": "flyers-brochures",
  "printing-menus": "flyers-brochures",
  // أوراق ومذكرات
  "printing-letterheads": "paper-notebooks",
  "printing-prescriptions": "paper-notebooks",
  "certificates-printing": "paper-notebooks",
  "notebook-covers-printing": "paper-notebooks",
  "educational-notes-printing": "paper-notebooks",
  "printing-notebooks": "paper-notebooks",
  "printing-calendars": "paper-notebooks",
  "printing-presentation-folders": "paper-notebooks",
  "rubber-stamps": "paper-notebooks",
  // استيكرات وملصقات
  "printing-stickers": "stickers-vinyl",
  "printing-vinyl": "stickers-vinyl",
  "printing-seethrough": "stickers-vinyl",
  // تغليف وأكياس وعلب
  "printing-paper-bags": "packaging",
  "printing-boxes": "packaging",
  // دعاية ومقاسات كبيرة
  "printing-roll-up": "large-format",
  "printing-banners": "large-format",
  "printing-flex": "large-format",
  "printing-canvas": "large-format",
  // خدمات تصميم
  "logo-design": "design-services",
  "print-design": "design-services",
  "custom-boxes-design": "design-services",
  "visual-identity": "design-services",
  "facebook-design": "design-services",
  "instagram-design": "design-services",
  "catalogue-design": "design-services",
  "bag-design": "design-services",
  // Added 2026-12-18 (Wise-inspired breadth; owner can delete any he
  // does not offer).
  "printing-envelopes": "paper-notebooks",
  "invoice-books": "paper-notebooks",
  "id-cards": "cards",
  "printing-lanyards": "promotional",
  "tote-bags": "promotional",
  "mouse-pads": "promotional",
  "event-wristbands": "promotional",
  uniforms: "promotional",
  "x-banner": "large-format",
  "light-box": "large-format",
  "pop-up-stand": "large-format",
  "pizza-boxes": "packaging",
  // Vistaprint-catalog expansion (2026-12-20).
  ...Object.fromEntries(
    vistaprintProductSeeds.map((seed) => [seed.id, seed.categoryId]),
  ),
};

/** Sector/use groupings for the homepage (hybrid with the canonical
 * product-type categories above). A product may appear in more than one
 * sector section; its single canonical category still drives breadcrumbs,
 * category pages and SEO, and the catalog grid never duplicates it. */
export interface Sector {
  id: string;
  name: string;
  description: string;
  productIds: string[];
  /** Shown before the others, in this order. */
  leadIds?: string[];
}

/** The kinds of business the home page shows on its own: enough products to
 * choose from, six at most. */
export const homeSectors = (counts: Record<string, number>) =>
  sectors.filter((sector) => (counts[sector.id] ?? 0) >= 3).slice(0, 6).map((sector) => sector.id);

export const sectors: Sector[] = [
  {
    id: "companies",
    name: "للشركات والمكاتب",
    description: "كل مطبوعات شغلك اليومي من مكان واحد.",
    productIds: [
      "business-cards", "printing-letterheads", "printing-presentation-folders",
      "printing-envelopes", "invoice-books", "id-cards",
      "printing-notebooks", "printing-calendars", "rubber-stamps",
      "printing-brochures", "certificates-printing",
      "educational-notes-printing", "notebook-covers-printing",
    ],
  },
  {
    id: "restaurants",
    name: "للمطاعم والكافيهات",
    description: "منيو وتغليف وتسليم يليق بمحلك.",
    productIds: [
      "printing-menus", "pizza-boxes", "printing-paper-bags",
      "printing-boxes", "flyers", "printing-stickers", "thank-you",
    ],
    // The menu, then what leaves with the order, then what brings people in.
    leadIds: [
      "printing-menus", "sealing-stickers", "printing-stickers", "takeaway-bags", "printing-paper-bags",
      "food-boxes", "pizza-boxes", "printing-boxes", "thank-you", "flyers",
    ],
  },
  {
    id: "medical",
    name: "طباعة طبية",
    description: "روشتات وكروت مواعيد وأوراق رسمية للعيادات.",
    productIds: [
      "printing-prescriptions", "appointment", "printing-letterheads",
      "rubber-stamps", "id-cards",
    ],
  },
  {
    id: "promotional-sector",
    // Not the category's name: the two lists are not the same products.
    name: "هدايا باسم شركتك",
    description: "منتجات باسم علامتك تتوزع وتفضل مع العميل.",
    productIds: [
      "printing-lanyards", "tote-bags", "mouse-pads",
      "event-wristbands", "uniforms", "printing-notebooks",
      "printing-calendars", "printing-stickers", "printing-invitations",
    ],
  },
  {
    id: "exhibitions",
    name: "دعاية ومعارض",
    description: "حضور واضح في المعارض والمحلات والفعاليات.",
    productIds: [
      "printing-roll-up", "x-banner", "pop-up-stand", "printing-banners",
      "printing-flex", "light-box", "printing-canvas", "printing-posters",
      "printing-vinyl", "printing-seethrough",
    ],
  },
  {
    id: "design-sector",
    name: "خدمات تصميم وتسويق رقمي",
    description: "لوجو وهوية ومطبوعات وسوشيال ميديا على ذوق علامتك.",
    productIds: [
      "logo-design", "visual-identity", "print-design",
      "custom-boxes-design", "bag-design", "catalogue-design",
      "facebook-design", "instagram-design",
    ],
  },
];

// Vistaprint-catalog products join their sector section on the homepage.
for (const seed of vistaprintProductSeeds) {
  const sector = sectors.find((item) => item.id === seed.sectorId);
  if (sector && !sector.productIds.includes(seed.id))
    sector.productIds.push(seed.id);
}

/** Placeholder categories from before the category system existed. Products
 * still sitting in one of these are moved to their real category once;
 * a category the owner chose deliberately is never overridden. */
export const placeholderCategoryIds = new Set([
  "original-catalog",
  "business",
  "marketing",
]);

/** Season offers: always the first category, whatever its order says, and out
 * of the shop while no shown product is in it. Products join it as an extra
 * category, so each one keeps its own place too. */
export const OFFERS_CATEGORY = "offers";

/** In its own category, or in one it was added to. */
export const inCategory = (product: { categoryId: string; otherCategories?: string[] }, id: string) =>
  product.categoryId === id || !!product.otherCategories?.includes(id);

/** Adds the offers category once. After that it is the owner's: a new name, a
 * switch-off or a deletion stays as they left it. */
export function applyOffersCategory(config: ShopConfig): ShopConfig {
  if (config.offersCategoryAdded) return config;
  const known = config.categories.some((category) => category.id === OFFERS_CATEGORY);
  return {
    ...config, offersCategoryAdded: true,
    // At the end of the stored list: the first one is what a new product opens on.
    categories: known ? config.categories : [...config.categories, {
      id: OFFERS_CATEGORY, name: "عروض", description: "", visible: true, sortOrder: 0,
      seoTitle: "", seoDescription: "", turnaroundText: "",
    }],
  };
}

const place = (category: Category) => category.id === OFFERS_CATEGORY ? -1 : category.sortOrder ?? 0;
export function sortedCategories(categories: Category[]): Category[] {
  return [...categories].sort((a, b) => place(a) - place(b));
}

export function visibleCategories(categories: Category[]): Category[] {
  return sortedCategories(categories).filter(
    (category) => category.visible !== false,
  );
}

export function categoryPath(categoryId: string): string {
  return `/categories/${categoryId}`;
}
