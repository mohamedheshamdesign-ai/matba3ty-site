import { z } from "zod";
import { homeSchema } from "./home-content";

export const DEFAULT_WHATSAPP = "201515775759";
export const money = z.string().regex(/^\d{1,8}(\.\d{1,4})?$/);
const id = z.string().regex(/^[a-z0-9-]{1,70}$/);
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
});
export const finishingSchema = z.object({
  id,
  name: title,
  basis: z.enum(["per-sheet", "per-piece", "per-batch", "fixed"]),
  price: money,
  setupCost: money,
  minCharge: money,
});
export const pricingSchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal("markup"), markupPct: percent }),
  z.object({
    method: z.literal("target_margin"),
    marginPct: z.number().min(0).max(95),
  }),
]);
export const productSchema = z.object({
  gallery: z.array(id).max(5).optional(),
  englishName: z.string().trim().max(120).optional(),
  shortDescription: z.string().trim().max(250).optional(),
  seoTitle: z.string().trim().max(120).optional(),
  seoDescription: z.string().trim().max(300).optional(),
  imageAlt: z.string().trim().max(170).optional(),
  socialTitle: z.string().trim().max(120).optional(),
  socialDescription: z.string().trim().max(300).optional(),
  englishDescription: z.string().trim().max(800).optional(),
  seoTitleEn: z.string().trim().max(120).optional(),
  seoDescriptionEn: z.string().trim().max(300).optional(),
  inquiries: z.boolean().default(false),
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
  "finance",
  "staff",
  "settings",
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
export const categorySchema = z.object({ id, name: title, description: z.string().max(200) });
export const shippingSchema = z.object({ id, name: title, fee: money, enabled: z.boolean() });
export const discountSchema = z.object({
  code: z.string().regex(/^[A-Z0-9-]{2,30}$/),
  percent: z.number().min(0).max(50),
  minimum: money,
  expires: z.iso.datetime(),
  active: z.boolean(),
});
export const settingsSchema = z.object({
  home: homeSchema.optional(),
  about: z.string().max(4000).default(""),
  policyNote: z.string().max(4000).default(""),
  artworkNote: z.string().max(4000).default(""),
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
  roundingStep: z.union([
    z.literal(1),
    z.literal(5),
    z.literal(10),
    z.literal(25),
  ]),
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
    shipping: z.array(shippingSchema).min(1),
    discounts: z.array(discountSchema),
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
      config.shipping,
    ]) {
      if (new Set(collection.map((item) => item.id)).size !== collection.length)
        ctx.addIssue({ code: "custom", message: "Duplicate resource IDs" });
    }
    if (
      new Set(config.products.map((item) => item.slug)).size !==
      config.products.length
    )
      ctx.addIssue({ code: "custom", message: "Duplicate product slugs" });
    if (
      new Set(config.discounts.map((item) => item.code)).size !==
      config.discounts.length
    )
      ctx.addIssue({ code: "custom", message: "Duplicate discount codes" });
    for (const product of config.products) {
      if (
        product.listed &&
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
  uploadId: z.uuid().optional(),
});
export type LineInput = z.infer<typeof lineSchema>;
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
export const statusLabels: Record<OrderStatus, string> = {
  new: "طلب جديد",
  design_review: "مراجعة التصميم",
  approved: "تمت الموافقة",
  production: "في الطباعة",
  ready: "جاهز للشحن",
  shipped: "تم الشحن",
  delivered: "تم التسليم",
  cancelled: "ملغي",
};
