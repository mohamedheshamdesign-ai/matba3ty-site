import { z } from "zod";
import { homeSchema } from "./home-content";
import { defaultStarters } from "./starters";

export const DEFAULT_WHATSAPP = "201515775759";
export const money = z.string().regex(/^\d{1,8}(\.\d{1,4})?$/);
const id = z.string().regex(/^[a-z0-9-]{1,70}$/);
/** One product's price table. A real shop table passes a thousand prices. */
export const MAX_TABLE_PRICES = 2000;
const title = z.string().trim().min(1).max(120);
const percent = z.number().min(0).max(1000);
export const paperSchema = z.object({
  id,
  name: title,
  group: z.string().trim().max(120).default(""),
  unit: z.enum(["sheet", "ream", "kg"]),
  pricePerUnit: money,
  // Null/empty means "not confirmed yet" for seeded master data; pricing
  // refuses a paper that lacks the specs its unit needs.
  gsm: z.number().positive().max(1000).nullable().default(null),
  sizeCm: z.union([z.string().regex(/^[1-9]\d{0,2}x[1-9]\d{0,2}$/), z.literal("")]).default(""),
  sheetsPerReam: z.number().int().positive().max(10000).nullable().default(null),
});
export const sizeSchema = z.object({
  id,
  name: title,
  width: z.number().positive().max(1000),
  height: z.number().positive().max(1000),
});
export const machineSchema = z.object({
  id,
  name: title,
  sheetW: z.number().positive().max(2000),
  sheetH: z.number().positive().max(2000),
  clickCostPerSheet: money,
  setupCost: money,
  setupSheets: z.number().int().min(0).max(10000),
  runWastePct: z.number().min(0).max(100),
  finishingWastePct: z.number().min(0).max(100),
  // Offset presses are priced by plates and by every started thousand
  // sheets instead of by click. Absent = digital, as before.
  method: z.enum(["digital", "offset"]).optional(),
  plateCost: money.optional(),
  thousandCost: money.optional(),
  minCharge: money.optional(),
});
export const finishingSchema = z.object({
  id,
  name: title,
  basis: z.enum(["per-sheet", "per-piece", "per-batch", "fixed"]),
  price: money,
  setupCost: money,
  minCharge: money,
  // Cheaper (or dearer) unit cost from a given number of sheets/pieces up.
  // The whole quantity takes the price of the band it falls in.
  tiers: z.array(z.object({ from: z.number().int().min(2).max(1_000_000), price: money })).max(10)
    .refine((rows) => rows.every((row, i) => !i || row.from > rows[i - 1].from), "رتّب شرائح الكمية من الصغير للكبير، ومن غير تكرار.")
    .optional(),
});
// Customer-choice layer: plain-language options the customer picks, mapped
// behind the scenes to dashboard master data. A blank priceDelta means the
// choice is not priced yet and any line using it needs a quote; "0" is a
// priced choice that adds nothing. Blank paperId / empty finishingIds mean
// the choice carries no technical mapping yet (the owner maps it later).
export const choiceValueSchema = z.object({
  id,
  label: title,
  hint: z.string().trim().max(200).default(""),
  priceDelta: z.union([money, z.literal("")]).default(""),
  paperId: z.union([id, z.literal("")]).optional().default(""),
  finishingIds: z.array(id).max(10).default([]),
  sides: z.union([z.literal(1), z.literal(2)]).optional(),
  quantity: z.number().int().positive().max(100000).optional(),
});
export const choiceGroupSchema = z.object({
  id,
  name: title,
  /** What only the dashboard adds beside the name, for groups that share it. */
  staffName: z.string().trim().max(80).optional(),
  description: z.string().trim().max(300).default(""),
  active: z.boolean().default(true),
  defaultValueId: z.union([id, z.literal("")]).default(""),
  values: z.array(choiceValueSchema).min(1).max(50),
});
export const customerChoiceAssignmentSchema = z.object({
  groupId: id,
  defaultValueId: z.union([id, z.literal("")]).optional(),
  valueOverrides: z
    .array(
      z.object({
        valueId: id,
        enabled: z.boolean().default(true),
        label: title.optional(),
        hint: z.string().trim().max(200).optional(),
        priceDelta: z.union([money, z.literal("")]).optional(),
        /** This product's own picture for the choice, instead of the shared one. */
        image: id.optional(),
      }),
    )
    .max(50)
    .default([]),
});
export const selectedChoiceSchema = z.object({ groupId: id, valueId: id });
export const pricingSchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal("markup"), markupPct: percent }),
  z.object({
    method: z.literal("target_margin"),
    marginPct: z.number().min(0).max(95),
  }),
]);
// Rich per-product detail content shown below the order area. Every field
// is owner-editable/deletable in the dashboard; an empty field hides its
// section. Specs rows are derived live from the assigned choice groups, so
// they can never drift from what the customer can actually pick; `specs`
// is only an optional owner note shown under them.
// Automatic pricing (Print Calc logic): the owner picks the technical
// inputs once and the engine prices every sides x quantity combination
// (sheet division/ups, paper, printing, finishing, waste, overhead,
// markup, optional 14% tax OFF by default, commercial rounding).
// paperSheetPrice / finishingPerSheet are editable fallbacks used only
// while the linked master paper/finishing rows are still unpriced.
export const autoPricingSchema = z.object({
  itemW: z.number().positive().max(5000).default(90),
  itemH: z.number().positive().max(5000).default(50),
  sheetW: z.number().positive().max(5000).default(320),
  sheetH: z.number().positive().max(5000).default(450),
  bleed: z.number().min(0).max(50).default(3),
  gap: z.number().min(0).max(50).default(2),
  gripper: z.number().min(0).max(100).default(10),
  paperId: z.union([id, z.literal("")]).default(""),
  paperSheetPrice: money.default("12"),
  finishingIds: z.array(id).max(10).default([]),
  finishingPerSheet: money.default("0"),
  clickCost: money.default("2"),
  setupCost: money.default("50"),
  setupSheets: z.number().int().min(0).max(10000).default(5),
  runWastePct: z.number().min(0).max(100).default(2),
  finishingWastePct: z.number().min(0).max(100).default(1),
  overheadPct: percent.default(10),
  markupPct: percent.default(40),
  taxEnabled: z.boolean().default(false),
  // Shared/gang sheet: fractional sheets (quantity/ups), no make-ready —
  // how standard products (cards/flyers) actually price at market.
  sharedSheet: z.boolean().default(false),
  // Linked press: sheet size, printing cost, set-up and waste then come from
  // the machine record, so one edit there moves every product using it.
  machineId: z.union([id, z.literal("")]).optional(),
  minPrice: money.default("100"),
  roundingStep: z.union([z.literal(1), z.literal(5), z.literal(10), z.literal(25), z.literal(50), z.literal(100)]).default(10),
});
export type AutoPricing = z.infer<typeof autoPricingSchema>;
export const defaultAutoPricing = (): AutoPricing => autoPricingSchema.parse({});
export const productDetailsSchema = z.object({
  about: z.string().trim().max(2000).default(""),
  specs: z.string().trim().max(1000).default(""),
  included: z.string().trim().max(1000).default(""),
  designRequirements: z.string().trim().max(1500).default(""),
  faqs: z.array(z.object({
    question: z.string().trim().min(1).max(200),
    answer: z.string().trim().min(1).max(800),
  })).max(10).default([]),
});
export type ProductDetails = z.infer<typeof productDetailsSchema>;
export const productSchema = z.object({
  details: productDetailsSchema.optional(),
  gallery: z.array(id).max(5).optional(),
  /** The part of the cover that stays when it is cut to the shop's 4:3. */
  imageFocus: z.object({ x: z.number().int().min(0).max(100), y: z.number().int().min(0).max(100) }).optional(),
  /** The gallery picture that really shows measurements, marked by the owner. */
  sizeGuide: id.optional(),
  englishName: z.string().trim().max(120).optional(),
  shortDescription: z.string().trim().max(250).optional(),
  seoTitle: z.string().trim().max(120).optional(),
  seoDescription: z.string().trim().max(300).optional(),
  imageAlt: z.string().trim().max(170).optional(),
  // Owner-controlled product motion: uploaded loop URL/path + poster.
  // enabled:false hides even the bundled illustrative loop for this
  // product; empty src falls back to the bundled loop when one exists.
  video: z.object({
    src: z.string().trim().max(500).default(""),
    poster: z.string().trim().max(500).default(""),
    alt: z.string().trim().max(170).default(""),
    enabled: z.boolean().default(true),
  }).optional(),
  socialTitle: z.string().trim().max(120).optional(),
  socialDescription: z.string().trim().max(300).optional(),
  englishDescription: z.string().trim().max(800).optional(),
  seoTitleEn: z.string().trim().max(120).optional(),
  seoDescriptionEn: z.string().trim().max(300).optional(),
  inquiries: z.boolean().default(false),
  /** Archived or draft. Only written by the dashboard; see isShown(). */
  hidden: z.boolean().optional(),
  // "quote" products are browsable with their choices but never carry a
  // direct price; "detailed" products price from packs or the calculator.
  saleMode: z.enum(["quote", "detailed"]).default("detailed"),
  customerChoices: z.array(customerChoiceAssignmentSchema).max(12).default([]),
  // Set once the default choice assignments have been seeded (or the owner
  // saved the product), so a later empty assignment list is respected as a
  // deliberate removal instead of being re-seeded.
  customerChoicesInitialized: z.boolean().default(false),
  // Detailed-price matrix: which assigned choice groups form the priced
  // combinations (e.g. sides x quantity), and the owner's price per
  // combination. Blank price = not priced yet, never an invented total.
  priceMatrixGroupIds: z.array(id).max(6).default([]),
  combinationPrices: z
    .array(
      z.object({
        selections: z.array(selectedChoiceSchema).min(1).max(6),
        price: z.union([money, z.literal("")]).default(""),
        cost: z.union([money, z.literal("")]).default(""),
        seeded: z.boolean().default(false),
      }),
    )
    .max(MAX_TABLE_PRICES)
    .default([]),
  // Two clear pricing modes per product: "fixed" = سعر خاص/تركيبات ثابتة
  // (combination table below), "auto" = تسعير أوتوماتيك (Print Calc engine).
  pricingMode: z.enum(["auto", "fixed"]).default("fixed"),
  autoPricing: autoPricingSchema.default(() => defaultAutoPricing()),
  // Quote-mode "يبدأ من" display price (seeded at launch, owner-editable).
  startingPrice: z.union([money, z.literal("")]).default(""),
  startingPriceUnit: z.string().trim().max(60).default(""),
  // True while the displayed price is a seeded launch price awaiting the
  // owner's review (dashboard badge: أسعار مبدئية للمراجعة).
  seededPrice: z.boolean().default(false),
  /** The starting price someone knowingly approved. Written by the server
   * only. While it equals the shown price, that price may be published. */
  approvedPrice: z.union([z.literal(""), money]).optional(),
  // Owner-set turnaround text shown near the order CTA. Empty = the
  // category's, then «الميعاد بنأكده معاك».
  turnaroundText: z.string().trim().max(120).default(""),
  /** The finished size the written prices are for, in the owner's words. */
  statedSize: z.string().trim().max(80).optional(),
  /** What stands beside the sizes in the drawing. Absent = chosen by size. */
  sizeBeside: z.object({
    kind: z.enum(["person", "card", "coin", "phone", "pen", "a4", "door", "car", "custom"]),
    name: z.string().trim().max(40).optional(),
    size: z.string().trim().max(40).optional(),
  }).optional(),
  /** A mug or a pen: there is no size to ask about. */
  sizeless: z.boolean().optional(),
  image: z.union([id, z.literal("")]).default(""),
  otherCategories: z.array(id).default([]),
  colors: z.array(title).default([]),
  turnaround: z.array(title).default([]),
  listed: z.boolean().default(false),
  packs: z
    .array(
      z.object({
        id,
        name: z.string().min(1).max(300),
        price: money,
        cost: z.union([money, z.literal("")]),
      }),
    )
    .default([]),
  id,
  slug: id,
  name: title,
  description: z.string().max(1500),
  categoryId: id,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  artwork: z.enum(["cards", "flyers", "stationery", "packaging"]),
  active: z.boolean(),
  sizeIds: z.array(id),
  paperIds: z.array(id),
  finishingIds: z.array(id),
  machineId: z.union([id, z.literal("")]),
  sides: z.array(z.union([z.literal(1), z.literal(2)])).min(1),
  quantities: z.array(z.number().int().positive().max(100000)).min(1),
  pricing: pricingSchema,
  overheadPct: percent,
  priceBreaks: z.array(
    z.object({ minQty: z.number().int().positive(), markupPct: percent }),
  ),
});
export const permissions = [
  "catalog",
  "orders",
  "leads",
  "finance",
  "staff",
  "settings",
  "marketing",
  "backup",
] as const;
export type Permission = (typeof permissions)[number];
export const staffSchema = z.object({
  username: z
    .string()
    .regex(/^[a-z0-9_-]{3,32}$/)
    .optional(),
  id: z.uuid(),
  name: title,
  role: z.enum(["owner", "accountant", "sales"]),
  permissions: z.array(z.enum(permissions)),
  active: z.boolean(),
});
export type Staff = z.infer<typeof staffSchema>;
export const categorySchema = z.object({
  id,
  name: title,
  description: z.string().max(300).default(""),
  // Hidden categories stay in the dashboard but leave the storefront
  // navigation, category pages and sitemap; their products stay reachable.
  visible: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(100000).default(0),
  seoTitle: z.string().trim().max(120).default(""),
  seoDescription: z.string().trim().max(300).default(""),
  // Owner-set turnaround for the whole category; empty = «الميعاد بنأكده معاك».
  turnaroundText: z.string().trim().max(120).default(""),
});
export const shippingSchema = z.object({ id, name: title, fee: money, enabled: z.boolean() });
export const discountSchema = z.object({
  code: z.string().regex(/^[A-Z0-9-]{2,30}$/),
  percent: z.number().min(0).max(50),
  minimum: money,
  expires: z.iso.datetime(),
  active: z.boolean(),
});
export const REVIEW_SOURCES = ["واتساب", "فيسبوك", "إنستجرام", "جوجل", "كلمنا بنفسه"] as const;
/** A photo of a job the shop really printed. */
export const workSchema = z.object({
  id,
  photo: z.string().max(100).default(""),
  name: z.string().trim().max(120).default(""),
  note: z.string().trim().max(300).default(""),
  productId: z.string().max(100).default(""),
  permission: z.boolean().default(false),
  visible: z.boolean().default(true),
});
export const reviewSchema = z.object({
  id,
  name: z.string().trim().max(120).default(""),
  text: z.string().trim().max(600).default(""),
  source: z.enum(["", ...REVIEW_SOURCES]).default(""),
  permission: z.boolean().default(false),
  visible: z.boolean().default(true),
});
/** One answer to «إنت بتبدأ إيه؟» and the products it opens, in order. */
export const starterSchema = z.object({
  id,
  name: z.string().trim().max(60).default(""),
  note: z.string().trim().max(200).default(""),
  visible: z.boolean().default(true),
  first: z.array(z.string().max(100)).max(8).default([]),
  later: z.array(z.string().max(100)).max(8).default([]),
});
/** A season offer: several products, each with its own specs, for one price.
 * The names are kept beside the ids, so an offer still reads right after a
 * product or a choice it names is gone. */
export const offerSchema = z.object({
  id: z.string().regex(/^offer-[a-z0-9-]{1,60}$/),
  name: z.string().trim().max(80).default(""),
  note: z.string().trim().max(300).default(""),
  photo: z.union([id, z.literal("")]).default(""),
  price: z.union([money, z.literal("")]).default(""),
  visible: z.boolean().default(true),
  items: z.array(z.object({
    productId: id,
    name: title,
    specs: z.array(z.object({
      groupId: id, valueId: id, name: title, label: title,
      quantity: z.boolean().optional(),
    })).max(12).default([]),
    note: z.string().trim().max(150).default(""),
  })).max(12).default([]),
});
export const settingsSchema = z.object({
  home: homeSchema.optional(),
  about: z.string().max(4000).default(""),
  policyNote: z.string().max(4000).default(""),
  artworkNote: z.string().max(4000).default(""),
  // Trust texts and contact details. Empty means the shop says nothing: no
  // default here may ever become a promise.
  paymentNote: z.string().trim().max(600).default(""),
  deliveryNote: z.string().trim().max(600).default(""),
  reprintNote: z.string().trim().max(1500).default(""),
  replyTime: z.string().trim().max(120).default(""),
  hours: z.string().trim().max(200).default(""),
  phone: z.string().trim().regex(/^$|^\+?[0-9][0-9 -]{5,18}[0-9]$/).default(""),
  mapUrl: z.union([z.literal(""), z.url({ protocol: /^https$/ }).max(500)]).default(""),
  registration: z.string().trim().max(200).default(""),
  shopName: title,
  headline: title,
  description: z.string().max(500),
  banner: z.string().max(200),
  whatsapp: z.string().regex(/^$|^20\d{10}$/).default(DEFAULT_WHATSAPP),
  email: z.union([z.literal(""), z.email()]),
  address: z.string().max(300),
  transferInstructions: z.string().max(1500),
  transferEnabled: z.boolean(),
  quoteRequestsEnabled: z.boolean().default(false),
  minimumOrder: money,
  minJobPrice: money,
  /** Print total that ships free. 0 = no free shipping. */
  freeShippingFrom: money.default("0"),
  roundingStep: z.union([
    z.literal(1),
    z.literal(5),
    z.literal(10),
    z.literal(25),
  ]),
  /** Days after delivery before a customer shows under «محتاجين متابعة». */
  followAfterDays: z.number().int().min(1).max(30).default(2),
  followAgainDays: z.number().int().min(14).max(365).default(42),
  pricesVerified: z.boolean(),
});
export const configSchema = z
  .object({
    categories: z.array(categorySchema).min(1),
    papers: z.array(paperSchema),
    sizes: z.array(sizeSchema),
    machines: z.array(machineSchema),
    finishing: z.array(finishingSchema),
    products: z.array(productSchema).min(1),
    choiceGroups: z.array(choiceGroupSchema).max(100).default([]),
    choiceLibraryInitialized: z.boolean().default(false),
    // Set once the default catalog (competitor quote products + per-product
    // choice assignments) has been seeded into a stored config; afterwards
    // owner deletions/toggles are respected and nothing is re-added.
    defaultCatalogInitialized: z.boolean().default(false),
    // Set once the real category system (and the derived detail/size
    // gallery images) have been seeded; afterwards owner category edits,
    // hidden categories and cleared galleries are respected as-is.
    categorySystemInitialized: z.boolean().default(false),
    productGalleryInitialized: z.boolean().default(false),
    // Set once the additional 12 products have been seeded; owner
    // deletions of any of them are respected afterwards.
    additionalProductsInitialized: z.boolean().default(false),
    // Set once the per-product detail content has been seeded; afterwards
    // owner edits and deletions of those sections are respected as-is.
    productDetailsInitialized: z.boolean().default(false),
    // Set once the launch round has seeded prices for every product and
    // the v4 product photography; afterwards owner edits are respected
    // and re-seeding never overwrites them.
    launchPricesSeeded: z.boolean().default(false),
    productImagesV4Seeded: z.boolean().default(false),
    // Set once the Vistaprint-catalog expansion products have been seeded;
    // afterwards owner deletions/edits of any of them are respected.
    vistaprintCatalogInitialized: z.boolean().default(false),
    // Set once the owner-approved 2026-12-22 market prices for business
    // cards and flyers have been applied to a stored config.
    marketPrices20261222Applied: z.boolean().default(false),
    pricedExcel20261222Applied: z.boolean().default(false),
    // Set once the owner-directed 2026-12-23 card-paper group (300/350g)
    // has replaced the generic paper group on business-card products.
    cardPaper20261223Applied: z.boolean().default(false),
    // Owner workbook price tables (2026-12-24): preliminary size/quantity
    // grids imported from his Excel, editable in the dashboard, never
    // published as approved prices.
    priceTables: z.array(z.object({
      id,
      name: title,
      productSlug: z.string().trim().max(70).default(""),
      note: z.string().trim().max(300).default(""),
      columns: z.array(z.string().trim().min(1).max(60)).min(1).max(30),
      rows: z.array(z.object({
        label: z.string().trim().min(1).max(120),
        cells: z.array(z.union([money, z.literal("")])).max(30),
      })).max(200),
    })).max(60).default([]),
    workbook20261224Applied: z.boolean().default(false),
    // Set once choices that cannot suit their product were taken away.
    choiceFit20261229Applied: z.boolean().default(false),
    // Products whose choices were set up from the owner's handwritten list.
    // Later edits to them are the owner's own and are never offered again.
    choiceSetup20261231: z.array(id).max(200).default([]),
    // Set once the offers category was added; deleting it is respected.
    offersCategoryAdded: z.boolean().default(false),
    shipping: z.array(shippingSchema).min(1),
    discounts: z.array(discountSchema),
    // Real work and reviews: empty until the owner adds them, never seeded.
    work: z.array(workSchema).max(60).default([]),
    reviews: z.array(reviewSchema).max(60).default([]),
    starters: z.array(starterSchema).max(6).default(() => structuredClone(defaultStarters)),
    offers: z.array(offerSchema).max(60).default([]),
    settings: settingsSchema,
  })
  .superRefine((config, ctx) => {
    for (const collection of [
      config.categories,
      config.papers,
      config.sizes,
      config.machines,
      config.finishing,
      config.products,
      config.choiceGroups,
      config.shipping,
      config.work,
      config.reviews,
      config.starters,
      config.offers,
    ]) {
      if (new Set(collection.map((item) => item.id)).size !== collection.length)
        ctx.addIssue({ code: "custom", message: "Duplicate resource IDs" });
    }
    if (
      // An offer opens at its own id, beside the products.
      new Set([...config.products.map((item) => item.slug), ...config.offers.map((item) => item.id)]).size !==
      config.products.length + config.offers.length
    )
      ctx.addIssue({ code: "custom", message: "Duplicate product slugs" });
    if (
      new Set(config.discounts.map((item) => item.code)).size !==
      config.discounts.length
    )
      ctx.addIssue({ code: "custom", message: "Duplicate discount codes" });
    // Customer-choice library: unique value IDs per group, defaults and
    // technical mappings must point at real records. A blank priceDelta is
    // allowed on purpose (honest quote state), so it never blocks a save.
    for (const group of config.choiceGroups) {
      if (
        new Set(group.values.map((value) => value.id)).size !==
          group.values.length ||
        (group.defaultValueId &&
          !group.values.some((value) => value.id === group.defaultValueId)) ||
        group.values.some(
          (value) =>
            (value.paperId &&
              !config.papers.some((paper) => paper.id === value.paperId)) ||
            new Set(value.finishingIds).size !== value.finishingIds.length ||
            value.finishingIds.some(
              (finishingId) =>
                !config.finishing.some((item) => item.id === finishingId),
            ),
        )
      )
        ctx.addIssue({
          code: "custom",
          message: `Broken customer choices: ${group.id}`,
        });
    }
    for (const product of config.products) {
      if (
        new Set(product.customerChoices.map((a) => a.groupId)).size !==
          product.customerChoices.length ||
        product.customerChoices.some((assignment) => {
          const group = config.choiceGroups.find(
            (item) => item.id === assignment.groupId,
          );
          return (
            !group ||
            (assignment.defaultValueId &&
              !group.values.some(
                (value) => value.id === assignment.defaultValueId,
              )) ||
            new Set(assignment.valueOverrides.map((o) => o.valueId)).size !==
              assignment.valueOverrides.length ||
            assignment.valueOverrides.some(
              (override) =>
                !group.values.some((value) => value.id === override.valueId),
            )
          );
        })
      )
        ctx.addIssue({
          code: "custom",
          message: `Broken customer choice assignments: ${product.id}`,
        });
      if (
        new Set(product.priceMatrixGroupIds).size !== product.priceMatrixGroupIds.length ||
        product.priceMatrixGroupIds.some(
          (groupId) => !product.customerChoices.some((a) => a.groupId === groupId),
        ) ||
        new Set(
          product.combinationPrices.map((entry) =>
            entry.selections.map((sel) => `${sel.groupId}:${sel.valueId}`).sort().join("|"),
          ),
        ).size !== product.combinationPrices.length ||
        product.combinationPrices.some((entry) => {
          const groups = entry.selections.map((sel) => sel.groupId).sort().join("|");
          const matrix = [...product.priceMatrixGroupIds].sort().join("|");
          return (
            groups !== matrix ||
            entry.selections.some((sel) => {
              const group = config.choiceGroups.find((item) => item.id === sel.groupId);
              return !group || !group.values.some((value) => value.id === sel.valueId);
            })
          );
        })
      )
        ctx.addIssue({
          code: "custom",
          message: `Broken combination prices: ${product.id}`,
        });
      if (
        product.listed &&
        !(product.combinationPrices.length && product.combinationPrices.every((entry) => Number(entry.price) > 0)) &&
        ((product.active && !product.packs.length) ||
          new Set(product.packs.map((p) => p.id)).size !==
            product.packs.length ||
          product.packs.some(
            (p) => Number(p.price) <= 0 || (product.active && !p.cost),
          ))
      )
        ctx.addIssue({
          code: "custom",
          message: "Review each pack price, cost and code before publishing",
        });
      // An active priced product must not use unpriced ("0") master data.
      if (product.active && !product.listed && (
        product.paperIds.some((value) =>
          config.papers.some((item) => item.id === value && Number(item.pricePerUnit) <= 0)) ||
        product.finishingIds.some((value) =>
          config.finishing.some((item) => item.id === value && Number(item.price) <= 0))
      ))
        ctx.addIssue({
          code: "custom",
          message: `Unpriced paper or finishing on active product: ${product.id}`,
        });
      if (
        product.otherCategories.some(
          (id) => !config.categories.some((c) => c.id === id),
        )
      )
        ctx.addIssue({ code: "custom", message: "Missing category" });
      if (
        !config.categories.some((item) => item.id === product.categoryId) ||
        (product.active && !product.listed &&
          !(product.combinationPrices.length && product.combinationPrices.every((entry) => Number(entry.price) > 0)) &&
          (!product.sizeIds.length ||
            !product.paperIds.length ||
            !config.machines.some((item) => item.id === product.machineId))) ||
        product.paperIds.some(
          (value) => !config.papers.some((item) => item.id === value),
        ) ||
        product.sizeIds.some(
          (value) => !config.sizes.some((item) => item.id === value),
        ) ||
        product.finishingIds.some(
          (value) => !config.finishing.some((item) => item.id === value),
        ) ||
        (product.autoPricing.paperId &&
          !config.papers.some((item) => item.id === product.autoPricing.paperId)) ||
        (product.autoPricing.machineId &&
          !config.machines.some((item) => item.id === product.autoPricing.machineId)) ||
        product.autoPricing.finishingIds.some(
          (value) => !config.finishing.some((item) => item.id === value),
        )
      )
        ctx.addIssue({
          code: "custom",
          message: `Broken product references: ${product.id}`,
        });
    }
  });
export type ShopConfig = z.infer<typeof configSchema>;
export const lineSchema = z.object({
  artworkNote: z.string().trim().max(500).optional(),
  packId: id.optional(),
  ink: title.optional(),
  turnaround: title.optional(),
  productId: id,
  sizeId: id,
  paperId: id,
  sides: z.union([z.literal(1), z.literal(2)]),
  finishingIds: z.array(id).max(10),
  quantity: z.number().int().positive().max(100000),
  selectedChoices: z.array(selectedChoiceSchema).max(12).default([]),
  uploadId: z.uuid().optional(),
});
// Input type: selectedChoices may be omitted by callers that predate the
// customer-choice layer; parsing always fills it with [].
export type LineInput = z.input<typeof lineSchema>;
export const checkoutSchema = z.object({
  sourceQuote: z.object({number:z.string().regex(/^Q-[A-F0-9]{12}$/), version:z.int().positive()}).optional(),
  lines: z.array(lineSchema).min(1).max(20),
  customer: z.object({
    name: title,
    phone: z.string().regex(/^01[0125]\d{8}$/),
    email: z.union([z.literal(""), z.email()]),
    address: z.string().trim().min(10).max(500),
  }),
  shippingId: id,
  payment: z.enum(["whatsapp", "cod", "transfer", "paymob"]),
  receiptId: z.uuid().optional(),
  discountCode: z.string().max(30).default(""),
  expectedTotal: money.optional(),
  reviewId: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  idempotencyKey: z.uuid(),
});
export const statuses = [
  "new",
  "design_review",
  "approved",
  "production",
  "ready",
  "shipped",
  "delivered",
  "cancelled",
] as const;
export type OrderStatus = (typeof statuses)[number];
export { statusLabels } from "./order-status";
