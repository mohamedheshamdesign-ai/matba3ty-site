import crypto from "node:crypto";
import { get, nowIso, run } from "@/lib/db";
import { slugify } from "@/lib/validation";

const now = nowIso();

const CATEGORIES = [
  {
    slug: "business-cards",
    name_ar: "بطاقات العمل",
    name_en: "Business cards",
    icon: "CreditCard",
    description: "بطاقات عمل ومطبوعات مكتبية بهوية علامتك.",
  },
  {
    slug: "flyers",
    name_ar: "فلايرات ومنشورات",
    name_en: "Flyers & brochures",
    icon: "FileText",
    description: "فلايرات، بروشورات، ومطبوعات دعائية.",
  },
  {
    slug: "stickers",
    name_ar: "ستيكرات ولصقات",
    name_en: "Stickers & labels",
    icon: "Tag",
    description: "ستيكرات منتجات، ملصقات، ولصقات تعريفية.",
  },
  {
    slug: "medical",
    name_ar: "مطبوعات طبية",
    name_en: "Medical printing",
    icon: "Stethoscope",
    description: "روشتات، كروت عيادات، ومطبوعات القطاع الطبي.",
  },
  {
    slug: "packaging",
    name_ar: "تغليف وعلب",
    name_en: "Packaging",
    icon: "Package",
    description: "علب، تغليف منتجات، ومطبوعات التعبئة.",
  },
  {
    slug: "bags-menus",
    name_ar: "أكياس ومنيوهات",
    name_en: "Bags & menus",
    icon: "ShoppingBag",
    description: "أكياس ورقية، منيوهات، ومطبوعات المطاعم.",
  },
  {
    slug: "large-format",
    name_ar: "طباعة كبيرة وبانرات",
    name_en: "Large format",
    icon: "Maximize",
    description: "بانرات، فينيل، وطباعة المساحات الكبيرة.",
  },
  {
    slug: "promotional",
    name_ar: "هدايا دعائية",
    name_en: "Promotional gifts",
    icon: "Gift",
    description: "منتجات دعائية مطبوعة تحمل علامتك.",
  },
  {
    slug: "design",
    name_ar: "تصميم وهوية بصرية",
    name_en: "Design & branding",
    icon: "PenTool",
    description: "تصميم شعارات، هويات، ومطبوعات متكاملة.",
  },
  {
    slug: "books",
    name_ar: "كتب ومجلات",
    name_en: "Books & magazines",
    icon: "BookOpen",
    description: "كتب، مجلات، وتقارير مطبوعة.",
  },
] as const;

const PRODUCTS = [
  {
    slug: "business-cards",
    category: "business-cards",
    name_ar: "بطاقات عمل",
    short: "بطاقات عمل بهوية علامتك، بخامات وتشطيبات مختلفة.",
    description:
      "اطلب بطاقات عمل بمقاس الورق والتشطيب المناسب لعلامتك. أرسل مواصفاتك أو ملف تصميمك، وسيصلك عرض سعر مؤكد قبل التنفيذ.",
    active: 1,
    featured: 1,
    specs: ["المقاس", "الورق", "التشطيب", "الكمية"],
  },
  {
    slug: "flyers-brochures",
    category: "flyers",
    name_ar: "فلايرات وبروشورات",
    short: "فلايرات دعائية وبروشورات تعريفية بجودة طباعة واضحة.",
    description:
      "فلايرات وبورشورات للعروض والمطاعم والشركات. حدد المقاس والورق والكمية وسنراجع ملفك ثم نرسل عرض السعر.",
    active: 1,
    featured: 1,
    specs: ["المقاس", "الورق", "الوجهين", "الكمية"],
  },
  {
    slug: "banners-vinyl",
    category: "large-format",
    name_ar: "بانرات وفينيل",
    short: "طباعة كبيرة للمعارض، الواجهات، والفعاليات.",
    description:
      "حلول طباعة واسعة للمساحات الكبيرة. أرسل المقاس والمادة المطلوبة واستخدام البانر، وسنقترح الخامة المناسبة بسعر مؤكد.",
    active: 1,
    featured: 1,
    specs: ["المقاس", "الخامة", "التثبيت", "الكمية"],
  },
  {
    slug: "stickers-labels",
    category: "stickers",
    name_ar: "ستيكرات ولصقات",
    short: "ستيكرات منتجات وملصقات تعريفية.",
    description:
      "ملصقات وستيكرات للمنتجات والتغليف. اختر المقاس والخامة والكمية، وسنراجع إمكانية التنفيذ ثم نرسل عرض السعر.",
    active: 0,
    featured: 0,
    specs: ["المقاس", "الخامة", "القص", "الكمية"],
  },
  {
    slug: "medical-printing",
    category: "medical",
    name_ar: "مطبوعات طبية",
    short: "روشتات وكروت ومطبوعات للعيادات.",
    description:
      "مطبوعات للعيادات والصيدليات. أرسل التفاصيل والكمية وسنراجع المتطلبات ونرسل عرض السعر.",
    active: 0,
    featured: 0,
    specs: ["النوع", "المقاس", "الورق", "الكمية"],
  },
  {
    slug: "custom-packaging",
    category: "packaging",
    name_ar: "علب وتغليف",
    short: "علب وتغليف منتجات مطبوع.",
    description:
      "تغليف مخصص للمنتجات. نراجع المقاسات والخامة وطريقة التجميع قبل تقديم عرض السعر.",
    active: 0,
    featured: 0,
    specs: ["المقاس", "الخامة", "التجميع", "الكمية"],
  },
  {
    slug: "paper-bags-menus",
    category: "bags-menus",
    name_ar: "أكياس ورقية ومنيوهات",
    short: "أكياس ورقية ومنيوهات للمطاعم والمتاجر.",
    description:
      "أكياس ومنيوهات مطبوعة بهوية علامتك. أرسل المقاس والكمية واستخدام المنتج لمراجعة العرض.",
    active: 0,
    featured: 0,
    specs: ["المقاس", "الورق", "التشطيب", "الكمية"],
  },
  {
    slug: "promotional-gifts",
    category: "promotional",
    name_ar: "هدايا دعائية",
    short: "منتجات دعائية مطبوعة تحمل علامتك.",
    description:
      "هدايا دعائية للعملاء والفعاليات. نراجع المنتج المطلوب وطريقة الطباعة والكمية ثم نرسل عرض السعر.",
    active: 0,
    featured: 0,
    specs: ["المنتج", "الطباعة", "الكمية", "موعد التسليم"],
  },
  {
    slug: "brand-design",
    category: "design",
    name_ar: "تصميم وهوية بصرية",
    short: "تصميم شعار وهوية ومطبوعات متناسقة.",
    description:
      "خدمة تصميم هوية بصرية ومطبوعات. شاركنا نطاق العمل والمخرجات المطلوبة للحصول على عرض سعر.",
    active: 0,
    featured: 0,
    specs: ["نطاق العمل", "المخرجات", "الملفات", "الموعد"],
  },
  {
    slug: "books-magazines",
    category: "books",
    name_ar: "كتب ومجلات",
    short: "كتب ومجلات وتقارير مطبوعة.",
    description:
      "طباعة كتب ومجلات وتقارير. أرسل عدد الصفحات والمقاس ونوع التجليد والكمية لمراجعة العرض.",
    active: 0,
    featured: 0,
    specs: ["المقاس", "الصفحات", "التجليد", "الكمية"],
  },
] as const;

export function seedBaseData(): {
  categories: number;
  products: number;
  inserted: number;
} {
  let inserted = 0;
  const categoryIds = new Map<string, string>();

  for (const [index, category] of CATEGORIES.entries()) {
    const existing = get<{ id: string }>(
      "SELECT id FROM categories WHERE slug = ?",
      category.slug,
    );
    const id = existing?.id ?? crypto.randomUUID();
    if (!existing) {
      run(
        `INSERT INTO categories
          (id, slug, name_ar, name_en, description, icon, sort_order, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        id,
        category.slug,
        category.name_ar,
        category.name_en,
        category.description,
        category.icon,
        index * 10,
        now,
        now,
      );
      inserted += 1;
    }
    categoryIds.set(category.slug, id);
  }

  for (const [index, product] of PRODUCTS.entries()) {
    const existing = get<{ id: string }>(
      "SELECT id FROM products WHERE slug = ?",
      product.slug,
    );
    if (existing) continue;
    run(
      `INSERT INTO products
        (id, slug, category_id, name_ar, short_description, description, unit_label,
         pricing_mode, options_json, active, featured, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'قطعة', 'quote', ?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      product.slug,
      categoryIds.get(product.category) ?? null,
      product.name_ar,
      product.short,
      product.description,
      JSON.stringify({
        specs: product.specs,
        note: "أرسل التفاصيل للحصول على عرض سعر مؤكد.",
      }),
      product.active,
      product.featured,
      index * 10,
      now,
      now,
    );
    inserted += 1;
  }

  const customSlug = "custom-printing";
  if (!get("SELECT id FROM products WHERE slug = ?", customSlug)) {
    run(
      `INSERT INTO products
        (id, slug, category_id, name_ar, short_description, description, unit_label,
         pricing_mode, options_json, active, featured, sort_order, created_at, updated_at)
       VALUES (?, ?, NULL, ?, ?, ?, 'طلب', 'quote', ?, 1, 0, 100, ?, ?)`,
      crypto.randomUUID(),
      customSlug,
      "طلب طباعة مخصص",
      "عندك مواصفات خاصة؟ أرسل التفاصيل وسنراجعها.",
      "خدمة لطلبات الطباعة التي لا تنطبق على منتج جاهز. أرسل وصف العمل، المقاس، الكمية، والملفات إن وجدت.",
      JSON.stringify({ specs: ["النوع", "المقاس", "الكمية", "الملفات"] }),
      now,
      now,
    );
    inserted += 1;
  }

  return {
    categories: CATEGORIES.length,
    products: PRODUCTS.length + 1,
    inserted,
  };
}

export function makeProductSlug(name: string): string {
  return slugify(name);
}
