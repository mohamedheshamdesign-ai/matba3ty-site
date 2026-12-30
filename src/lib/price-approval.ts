// Price-approval center logic, shared by the dashboard and the server so
// the «اعتماد الأسعار» lock means the same thing in both places.
//
// A visible detailed-price product counts as priced when the customer can
// actually see a valid price for it:
// - automatic pricing: the engine computes a valid (> 0) price for at
//   least one real choice combination;
// - fixed pricing: a priced combination, pack, or declared starting price.
// Quote-mode products never block approval. Those that show «يبدأ من» still
// wait for the owner's word on that figure, and are counted with the rest. While any visible detailed
// product is unpriced, prices cannot be approved (server-enforced).
//
// Three price states, counted the same way everywhere in the dashboard
// (owner review 2026-12-23 — the old top card counted missing-price
// products but labelled them «أسعار لسه مبدئية», so it could read
// «0 أسعار لسه مبدئية» while the centre showed 0/0/0):
// (a) base price shown to the customer — approved when the figure they see
//     is the approved one, or the display policy is on (shownPriceApproved);
// (b) technical add-ons (paper/finishing master data) not priced yet —
//     they limit automatic-pricing accuracy, they do not make the
//     shown base price preliminary;
// (c) final price needs a human on WhatsApp — quote products, products
//     with no price yet, and shipping while no zone is enabled.
import type { ShopConfig } from "./schema";
import { autoCombinationPrices, autoStartingPrice } from "./auto-pricing";
import { resolveCustomerChoices } from "./customer-choices";
import { startingPriceInfo } from "./discovery";
import { anchorBase } from "./approved-prices";
import { isPrelaunch } from "./prelaunch";

type Product = ShopConfig["products"][number];

export interface PriceStates {
  /** Visible (active) products — the denominator every count shares. */
  activeProducts: number;
  /** (a) Base price the customer sees. */
  base: { shown: number; approved: number; preliminary: number };
  /** (b) Technical add-ons whose master data is not priced yet. */
  technical: {
    papersUnpriced: number;
    papersTotal: number;
    finishingUnpriced: number;
    finishingTotal: number;
    /** Paper + finishing rows still unpriced (empty lists count as gaps). */
    unapproved: number;
    sizesMissing: boolean;
    machinesMissing: boolean;
  };
  /** (c) Final confirmation stays with a human on WhatsApp. */
  confirmation: {
    quote: number;
    missing: number;
    shippingUnconfirmed: boolean;
    /** Products whose final price a human must confirm. */
    products: number;
  };
  /** Separate headline counts for the price centre, so «no approved
   * direct price» never reads as «no products in the store»: active in
   * the storefront, direct-priced, not yet approved (preliminary base or
   * no price), and quote-on-WhatsApp. */
  counts: { active: number; directPriced: number; unapproved: number; quote: number };
  /** Global display policy («اعتماد سياسة ظهور السعر»). */
  policyApproved: boolean;
  /** Products needing a price decision: missing + preliminary base. */
  needsAttention: number;
}

export interface PriceApprovalSummary {
  priced: { product: Product; price: number; automatic: boolean; quantity?: number; approved: boolean }[];
  /** Quote products whose «يبدأ من» price customers see. Also in `quote`. */
  starts: { product: Product; price: number; unit: string; approved: boolean }[];
  quote: Product[];
  missing: { product: Product; reason: string }[];
  /** True while approval must stay locked. */
  blocked: boolean;
  states: PriceStates;
}

/** Old packs stay on many products, some with a stand-in price of 1. A customer
 * sees a pack price only while direct prices are open (see publicCatalog). */
const packsOnSale = (config: ShopConfig, product: Product) =>
  product.active && (!isPrelaunch() || config.settings.pricesVerified);
/** For the dashboard: a pack hidden behind a price table never speaks for it. */
export const speakingPacks = (product: Product) =>
  product.combinationPrices.length ? [] : product.packs;

/** The price the customer sees first, worked out like the product page does. */
export function shownStart(config: ShopConfig, product: Product) {
  if (product.saleMode === "quote") return startingPriceInfo({ ...product, customerChoices: undefined, combinationPrices: [] });
  const combinationPrices = product.pricingMode === "auto" ? autoCombinationPrices(config, product).entries : product.combinationPrices;
  return startingPriceInfo({
    ...product,
    // Never beside a price table, whatever the switches say: making prices
    // final must not bring a stand-in price of 1 back.
    packs: !combinationPrices.length && packsOnSale(config, product) ? product.packs : [],
    customerChoices: resolveCustomerChoices(config, product),
    combinationPrices,
  });
}
/** The shown starting price while it is still exactly the one approved. */
export function approvedStart(config: ShopConfig, product: Product) {
  if (product.seededPrice || !product.approvedPrice) return null;
  const start = shownStart(config, product);
  return start && start.price === Number(product.approvedPrice) ? start : null;
}

/** The owner's approved cards and flyers price is the stored one. Automatic
 * pricing can show another number, and that number is nobody's approval. */
export function anchorApproved(config: ShopConfig, product: Product): boolean {
  const base = anchorBase({ ...product, customerChoices: resolveCustomerChoices(config, product) }), start = base && shownStart(config, product);
  return !!base && !!start && start.price === base.price && start.quantity === base.quantity;
}

/** The one answer to "is the starting price a customer sees approved?", for
 * the dashboard and every text that says «معتمد». The product page gets the
 * same two checks from publicCatalog. */
export const shownPriceApproved = (config: ShopConfig, product: Product): boolean =>
  config.settings.pricesVerified || !!approvedStart(config, product) || anchorApproved(config, product);

export function priceApprovalSummary(config: ShopConfig): PriceApprovalSummary {
  const priced: PriceApprovalSummary["priced"] = [];
  const quote: Product[] = [];
  const starts: PriceApprovalSummary["starts"] = [];
  const missing: PriceApprovalSummary["missing"] = [];
  // Everything a customer can see, whether or not direct sale is open.
  const active = config.products.filter((item) => item.active || item.inquiries);
  for (const product of active) {
    if (product.saleMode === "quote") {
      quote.push(product);
      const start = shownStart(config, product);
      // Only the exact figure somebody approved counts as approved.
      if (start) starts.push({ product, price: start.price, unit: start.basis, approved: shownPriceApproved(config, product) });
      continue;
    }
    if (product.pricingMode === "auto") {
      const lowest = autoStartingPrice(config, product);
      if (lowest !== null) {
        // The figure on the product page, so that is the one approved.
        const start = shownStart(config, product);
        priced.push({ product, price: start?.price ?? lowest, automatic: true, quantity: start?.quantity, approved: shownPriceApproved(config, product) });
      }
      else
        missing.push({
          product,
          reason: "التسعير الأوتوماتيك لسه مش مطلّع سعر — راجع تكلفة الورق والطباعة والحد الأدنى.",
        });
      continue;
    }
    const info = startingPriceInfo({
      ...product,
      packs: speakingPacks(product),
      customerChoices: resolveCustomerChoices(config, product),
    });
    if (info) priced.push({ product, price: info.price, automatic: false, quantity: info.quantity, approved: shownPriceApproved(config, product) });
    else
      missing.push({
        product,
        reason: "مفيش سعر بداية — العميل هيشوف «اسألنا على واتساب».",
      });
  }
  const policyApproved = Boolean(config.settings.pricesVerified);
  const preliminary = priced.filter((item) => !item.approved).length;
  const startsWaiting = starts.filter((item) => !item.approved).length;
  const papersUnpriced = config.papers.filter(
    (paper) => Number(paper.pricePerUnit) <= 0,
  ).length;
  const finishingUnpriced = config.finishing.filter(
    (item) => Number(item.price) <= 0,
  ).length;
  const states: PriceStates = {
    activeProducts: active.length,
    base: {
      shown: priced.length + starts.length,
      approved: priced.length - preliminary + starts.length - startsWaiting,
      preliminary: preliminary + startsWaiting,
    },
    technical: {
      papersUnpriced,
      papersTotal: config.papers.length,
      finishingUnpriced,
      finishingTotal: config.finishing.length,
      // An empty master list is a gap too, not «كله متسعّر».
      unapproved:
        papersUnpriced +
        finishingUnpriced +
        (config.papers.length === 0 ? 1 : 0) +
        (config.finishing.length === 0 ? 1 : 0),
      sizesMissing: config.sizes.length === 0,
      machinesMissing: config.machines.length === 0,
    },
    confirmation: {
      quote: quote.length,
      missing: missing.length,
      shippingUnconfirmed: !config.shipping.some((zone) => zone.enabled),
      products: quote.length + missing.length,
    },
    counts: {
      active: active.length,
      directPriced: priced.length,
      unapproved: preliminary + missing.length,
      quote: quote.length,
    },
    policyApproved,
    needsAttention: missing.length + preliminary + startsWaiting,
  };
  return { priced, starts, quote, missing, blocked: missing.length > 0, states };
}

/** One headline for the price state, identical on the home action card,
 * the price-centre summary and the centre itself — never a count whose
 * label describes a different set of products. */
export function priceStateHeadline(states: PriceStates): string {
  if (states.activeProducts === 0) return "مفيش منتجات ظاهرة لسه";
  if (states.confirmation.missing > 0)
    return `${states.confirmation.missing >= 3 && states.confirmation.missing <= 10 ? `${states.confirmation.missing} منتجات` : `${states.confirmation.missing} منتج`} من غير سعر`;
  // Products can be visible in the store (quote mode, or preliminary
  // prices) while none has an approved direct price — say exactly that,
  // never anything that reads as «no products in the store».
  if (states.base.approved === 0)
    return "لا توجد منتجات بسعر مباشر معتمد";
  if (states.base.preliminary > 0)
    return `${states.base.preliminary} سعر أساسي لسه مبدئي`;
  if (!states.policyApproved && states.base.shown > 0)
    return "الأسعار الأساسية جاهزة — اعتماد سياسة الظهور لسه";
  return "الأسعار الأساسية معتمدة";
}
