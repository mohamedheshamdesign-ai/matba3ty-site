import "server-only";
import Decimal from "decimal.js";
import { createRequire } from "node:module";
import { type LineInput, type ShopConfig, lineSchema } from "./schema";
import { isDemo } from "./storage";

const requireReference = createRequire(import.meta.url);
export interface EngineResult {
  ok: boolean;
  warnings: { code: string; message: string }[];
  totals: {
    cost: string;
    price: number;
    priceRaw: string;
    profit: string;
    marginPct: string;
  };
  snapshot: Record<string, unknown>;
  layout?: { ups: number };
}
interface Engine {
  calculateQuote(spec: Record<string, unknown>): EngineResult;
  layoutOnSheet(spec: Record<string, unknown>): { ok: boolean; ups: number };
  priceFromCosts(spec: Record<string, unknown>): EngineResult;
}
export const engine = requireReference("./vendor/pricing.js") as Engine;
const rules = requireReference("./vendor/pricing-rules.js") as {
  applyCommercialRules(input: Record<string, unknown>): {
    ok: boolean;
    total: number;
  };
};

export function priceLine(config: ShopConfig, input: LineInput) {
  const line = lineSchema.parse(input);
  if (new Set(line.finishingIds).size !== line.finishingIds.length)
    throw new Error("راجع البيانات وحاول تاني.");
  const product = config.products.find(
    (item) => item.id === line.productId && item.active,
  );
  if (!product) throw new Error("المنتج غير متاح.");
  const ink = line.ink ?? product.colors?.[0];
  const turnaround = line.turnaround ?? product.turnaround?.[0];
  if (
    (ink && !product.colors?.includes(ink)) ||
    (turnaround && !product.turnaround?.includes(turnaround))
  )
    throw new Error("راجع الألوان ووقت التجهيز.");
  const extras = [ink, turnaround]
    .filter(Boolean)
    .map((x) => ` · ${x}`)
    .join("");
  if (product.listed) {
    const pack = product.packs.find((p) => p.id === line.packId);
    if (
      !pack?.cost ||
      line.quantity !== 1 ||
      line.sides !== 1 ||
      line.sizeId !== "pack" ||
      line.paperId !== "pack" ||
      line.finishingIds.length
    )
      throw new Error("اختار باقة متاحة.");
    return {
      productName: product.name,
      options: pack.name + extras,
      quantity: 1,
      price: pack.price,
      unitPrice: pack.price,
      cost: pack.cost,
      profit: new Decimal(pack.price).minus(pack.cost).toString(),
      snapshot: { pack: { ...pack }, finalPrice: pack.price } as Record<
        string,
        unknown
      >,
      input: line,
    };
  }
  if (
    line.packId ||
    !product.sizeIds.includes(line.sizeId) ||
    !product.paperIds.includes(line.paperId) ||
    !product.sides.includes(line.sides) ||
    !product.quantities.includes(line.quantity) ||
    line.finishingIds.some((value) => !product.finishingIds.includes(value))
  )
    throw new Error("راجع البيانات وحاول تاني.");
  const size = config.sizes.find((item) => item.id === line.sizeId)!;
  const paper = config.papers.find((item) => item.id === line.paperId)!;
  const machine = config.machines.find(
    (item) => item.id === product.machineId,
  )!;
  const spec = {
    method: "digital",
    qty: line.quantity,
    itemW: size.width,
    itemH: size.height,
    bleed: 3,
    gap: 2,
    sides: line.sides,
    paper: { ...paper, itemId: paper.id },
    machine,
    finishing: config.finishing
      .filter((item) => line.finishingIds.includes(item.id))
      .map((item) => ({ ...item, opId: item.id })),
    overheadPct: product.overheadPct,
    pricing: product.pricing,
    priceBreaks: product.priceBreaks,
  };
  const result = engine.calculateQuote(spec);
  if (!result.ok) throw new Error("راجع البيانات وحاول تاني.");
  const commercial = rules.applyCommercialRules({
    basePrice: result.totals.priceRaw ?? result.totals.price,
    cost: result.totals.cost,
    settings: {
      minJobPrice: Number(config.settings.minJobPrice),
      roundingStep: config.settings.roundingStep,
    },
  });
  if (!commercial.ok) throw new Error("راجع البيانات وحاول تاني.");
  return {
    productName: product.name,
    options: `${size.name} · ${paper.name} · ${line.sides === 2 ? "وش وضهر" : "وش واحد"}${config.finishing
      .filter((item) => line.finishingIds.includes(item.id))
      .map((item) => ` · ${item.name}`)
      .join("")}${extras}`,
    quantity: line.quantity,
    price: String(commercial.total),
    unitPrice: new Decimal(commercial.total).div(line.quantity).toFixed(2),
    cost: result.totals.cost,
    profit: new Decimal(commercial.total).minus(result.totals.cost).toString(),
    snapshot: {
      ...result.snapshot,
      commercial,
      finalPrice: String(commercial.total),
    } as Record<string, unknown>,
    input: line,
  };
}
export function publicQuote(config: ShopConfig, line: LineInput) {
  const { productName, options, quantity, price, unitPrice } = priceLine(
    config,
    line,
  );
  return { productName, options, quantity, price, unitPrice, currency: "EGP" };
}
export function publicCatalog(config: ShopConfig) {
  const transferEnabled = config.settings.transferEnabled && (isDemo() || config.settings.pricesVerified);
  return {
    demo: isDemo(),
    checkoutOpen: isDemo() || config.settings.pricesVerified,
    inquiries: config.products.filter(p => !p.active && p.inquiries).map(
      ({ id, slug, name, image, artwork, color, categoryId, otherCategories, description }) =>
        ({ id, slug, name, image, artwork, color, categoryId, otherCategories, description }),
    ),
    categories: config.categories,
    products: config.products
      .filter((product) => product.active)
      .map(
        ({
          id,
          slug,
          name,
          description,
          categoryId,
          color,
          artwork,
          image,
          otherCategories,
          colors,
          turnaround,
          listed,
          packs,
          sizeIds,
          paperIds,
          finishingIds,
          sides,
          quantities,
        }) => ({
          id,
          slug,
          name,
          description,
          categoryId,
          color,
          artwork,
          image,
          otherCategories,
          colors,
          turnaround,
          listed,
          packs: packs?.map(({ id, name }) => ({ id, name })),
          sizeIds,
          paperIds,
          finishingIds,
          sides,
          quantities,
        }),
      ),
    papers: config.papers.map(({ id, name, gsm }) => ({ id, name, gsm })),
    sizes: config.sizes.map(({ id, name, width, height }) => ({ id, name, width, height })),
    finishing: config.finishing.map(({ id, name }) => ({ id, name })),
    shipping: config.shipping.filter((item) => item.enabled),
    settings: {
      shopName:config.settings.shopName,
      headline:config.settings.headline,
      description:config.settings.description,
      about:config.settings.about,
      policyNote:config.settings.policyNote,
      artworkNote:config.settings.artworkNote,
      banner:config.settings.banner,
      email:config.settings.email,
      address:config.settings.address,
      whatsapp:config.settings.whatsapp,
      pricesVerified:config.settings.pricesVerified,
      transferEnabled,
      minimumOrder:config.settings.minimumOrder,
      transferInstructions: transferEnabled
        ? config.settings.transferInstructions
        : "",
    },
  };
}
export type PublicCatalog = ReturnType<typeof publicCatalog>;
