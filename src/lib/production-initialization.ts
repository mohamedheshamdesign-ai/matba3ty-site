import { z } from "zod";
import { importedConfig } from "./catalog-import";
import {
  categorySchema, configSchema, discountSchema, finishingSchema, machineSchema,
  paperSchema, productSchema, settingsSchema, shippingSchema, sizeSchema,
  type ShopConfig,
} from "./schema";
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

export function cleanProductionState(): State {
  // Preserve source product identities and copy, but never publish demo-era
  // pricing inputs, materials, machinery, finishing, shipping or minimums.
  // Until the owner verifies these commercial/production facts, every product
  // is an inquiry and every specification/rate stays unavailable.
  const source = structuredClone(demoConfig);
  const imported = importedConfig();
  const config = configSchema.parse({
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
  });
  if (config.products.length !== 25 || config.products.some(product => product.active || !product.inquiries ||
      product.packs.length || product.quantities.length !== 1 || product.quantities[0] !== 1 ||
      product.sides.length !== 1 || product.sides[0] !== 1 || product.pricing.method !== "markup" ||
      product.pricing.markupPct !== 0 ||
      product.overheadPct !== 0 || product.priceBreaks.length) ||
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
  const knownConfigKeys = new Set<string>([...baselineConfigCollections, "settings"]);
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
  const candidate = {
    categories: pick("categories", defaults.categories),
    papers: pick("papers", defaults.papers),
    sizes: pick("sizes", defaults.sizes),
    machines: pick("machines", defaults.machines),
    finishing: pick("finishing", defaults.finishing),
    products: pick("products", defaults.products),
    shipping: pick("shipping", defaults.shipping),
    discounts: Array.isArray(stored.discounts) ? stored.discounts : defaults.discounts,
    settings: { ...defaults.settings, ...storedSettings },
  };
  const parsed = configSchema.safeParse(candidate);
  if (parsed.success) return parsed.data;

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
    dedupeBy(validItems(stored.products, productSchema), item => item.id),
    item => item.slug,
  );
  const repaired: ShopConfig = {
    categories: categories.length ? categories : structuredClone(defaults.categories),
    papers: papers.length || Array.isArray(stored.papers) && stored.papers.length ? papers : structuredClone(defaults.papers),
    sizes,
    machines,
    finishing: finishing.length || Array.isArray(stored.finishing) && stored.finishing.length ? finishing : structuredClone(defaults.finishing),
    products: products.length ? products : structuredClone(defaults.products),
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
  products = repaired.products;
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
  const reparsed = configSchema.safeParse(repaired);
  return reparsed.success ? reparsed.data : defaults;
}
