/** Prints in use: one extra picture at the end of a product gallery, never a
 * home section (owner, 29 December 2026). Illustrations made
 * for Matba3ty with fictional brands and fictional adults (28 to 29 December
 * 2026, docs/design/living-storefront.md). Files are decoded from
 * assets/product-images/life-*.webp.b64 into public/shop. */
export interface LifePhoto {
  file: string;
  /** What the visitor sees, for screen readers. */
  alt: string;
  /** Ids of the products in the picture, main one first. */
  products: string[];
}

export const lifePhotos = {
  flowers: {
    file: "life-flower-shop",
    alt: "صاحبة محل ورد بتحط كارت مطبوع في بوكيه، وقدامها كروت واستيكرات باسم المحل",
    products: ["business-cards", "printing-business-cards", "printing-stickers"],
  },
  cafe: {
    file: "life-cafe",
    alt: "شاب في كافيه بيسلّم كوباية قهوة عليها استيكر الكافيه، والمنيو على الكاونتر",
    products: ["printing-menus", "die-cut-stickers"],
  },
  orders: {
    file: "life-orders",
    alt: "صاحبة مشروع من البيت بتلزق استيكر على علبة أوردر، وحواليها علب وشنطة",
    products: ["printing-boxes", "printing-paper-bags", "printing-stickers"],
  },
  clinic: {
    file: "life-clinic",
    alt: "دكتورة في عيادة بتسلّم كارت ميعاد لمريض، والروشتات على المكتب",
    products: ["appointment", "appointment-cards", "printing-prescriptions"],
  },
  office: {
    file: "life-office",
    alt: "زمايل في اجتماع بيتبادلوا كارت شخصي، وعلى الترابيزة فولدر الشركة",
    products: ["printing-presentation-folders", "visual-identity"],
  },
  expo: {
    file: "life-expo",
    alt: "شاب في معرض بيدي فلاير لزوار، وجنبه رول أب باسم المركز",
    products: ["printing-roll-up", "flyers", "printing-flyers"],
  },
  design: {
    file: "life-design",
    alt: "مصممين بيراجعوا ألوان بوستر مطبوع مع كتالوج الألوان",
    products: ["print-design", "logo-design"],
  },
  nightShop: {
    file: "life-night-shop",
    alt: "محل ورد بالليل عليه يافطة منوّرة واستيكر على الإزاز",
    products: ["printing-flex", "printing-vinyl", "printing-seethrough"],
  },
  wedding: {
    file: "life-wedding",
    alt: "دعوتين فرح على مفرش وردي بين شمع وورد",
    products: ["printing-invitations"],
  },
  desk: {
    file: "life-desk",
    alt: "ورق مراسلات وفولدر وكروت على مكتب خشب في شمس الصبح",
    products: ["printing-letterheads", "printing-envelopes"],
  },
} satisfies Record<string, LifePhoto>;

/** The picture at the top of a sector page. A sector without a right one, such
 * as gifts, has none. */
export const sectorPhotos: Record<string, LifePhoto> = {
  companies: lifePhotos.office, restaurants: lifePhotos.cafe, medical: lifePhotos.clinic,
  exhibitions: lifePhotos.expo, "design-sector": lifePhotos.design,
};

/** The picture of a product in real use, if there is one. */
export function lifePhotoOf(id: string): LifePhoto | undefined {
  const all: LifePhoto[] = Object.values(lifePhotos);
  return all.find((photo) => photo.products[0] === id) ?? all.find((photo) => photo.products.includes(id));
}
