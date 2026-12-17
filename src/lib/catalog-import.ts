import listings from "./listings.json";
import { configSchema } from "./schema";

// Public listing prices are per bundle. Keep the owner's cost blank until supplied.
export function importedConfig() {
  return configSchema.parse({
    categories: listings.cats.map(({ slug, name }) => ({
      id: slug,
      name,
      description: "",
    })),
    papers: [],
    machines: [],
    sizes: [],
    finishing: [],
    discounts: [],
    products: listings.products.map((p) => ({
      id: p.slug,
      slug: `shop-${p.slug}`,
      name: p.name,
      description: "",
      categoryId: p.categories[0],
      otherCategories: p.categories.slice(1),
      image: p.slug,
      color: "#172039",
      artwork: "cards",
      active: false,
      inquiries: true,
      listed: true,
      packs: p.variants.length
        ? p.variants.map((v, i) => ({
            id: `pack-${i + 1}`,
            name: v.choices
              .map((choice, j) => `${p.options[j].name} ${choice}`)
              .join(" · "),
            price: String(v.sale || v.price),
            cost: "",
          }))
        : [{ id: "single", name: p.name, price: String(p.price), cost: "" }],
      sizeIds: [],
      paperIds: [],
      finishingIds: [],
      machineId: "",
      sides: [1],
      quantities: [1],
      pricing: { method: "markup", markupPct: 0 },
      overheadPct: 0,
      priceBreaks: [],
    })),
    shipping: [{ id: "cairo", name: "القاهرة", fee: "0", enabled: false }],
    settings: {
      shopName: "مطبعتي",
      headline: "اطبع كل احتياجات شركتك أونلاين",
      description:
        "اختار مواصفات المطبوعات وارفع ملفك. هتراجع النسخة النهائية قبل الطباعة.",
      banner: "",
      whatsapp: "201515775759",
      email: "",
      address: "",
      transferEnabled: false,
      transferInstructions: "",
      minimumOrder: "0",
      minJobPrice: "0",
      roundingStep: 1,
      pricesVerified: false,
    },
  });
}
