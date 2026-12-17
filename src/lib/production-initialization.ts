import { z } from "zod";
import { importedConfig } from "./catalog-import";
import { configSchema } from "./schema";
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
      headline: "دليل المطبوعات",
      description: "تصفّح دليل المطبوعات. مواصفات التنفيذ والتكلفة والتسليم غير مؤكدة حالياً.",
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

// This is an explicit exception for the empty production placeholder, not a
// fallback for a partially recovered or invalid catalog. Unknown fields deny it.
const empty = z.tuple([]);
const emptyBaselineConfig = z.strictObject({
  categories: empty,
  finishing: empty,
  machines: empty,
  papers: empty,
  products: empty,
  sizes: empty,
});
const emptyBaseline = z.strictObject({
  stagingProject: z.literal(productionProject),
  config: emptyBaselineConfig,
  staff: empty,
  orders: empty,
  uploads: empty,
  audit: empty,
  priceHistory: empty,
});

export function isEmptyProductionBaseline(value: unknown): boolean {
  return emptyBaseline.safeParse(value).success;
}
