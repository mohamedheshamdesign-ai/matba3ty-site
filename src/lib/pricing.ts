import "server-only";
import Decimal from "decimal.js";
import { createRequire } from "node:module";
import { type LineInput, type ShopConfig, lineSchema } from "./schema";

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
  if (
    !product ||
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
      .join("")}`,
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
  return {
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
          sizeIds,
          paperIds,
          finishingIds,
          sides,
          quantities,
        }),
      ),
    papers: config.papers.map(({ id, name }) => ({ id, name })),
    sizes: config.sizes.map(({ id, name }) => ({ id, name })),
    finishing: config.finishing.map(({ id, name }) => ({ id, name })),
    shipping: config.shipping.filter((item) => item.enabled),
    settings: config.settings,
  };
}
export type PublicCatalog = ReturnType<typeof publicCatalog>;
