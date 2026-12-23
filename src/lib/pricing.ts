import "server-only";
import Decimal from "decimal.js";
import { createRequire } from "node:module";
import { DEFAULT_WHATSAPP, type LineInput, type ShopConfig, lineSchema } from "./schema";
import { canAcceptRequests, isDemo, type State } from "./storage";
import { isStaging } from "./staging";
import { isPrelaunch } from "./prelaunch";
import { productImage } from "./product-image";
import { autoCombinationPrices, calculateAutoPrice, masterSheetPrice } from "./auto-pricing";
import { visibleCategories } from "./categories";
import { fixImageAlt, fixProductName, fixSalesClaim } from "./display-text";
import {
  resolveCustomerChoices,
  resolveSelectedChoices,
  selectionSummary,
  snapshotSelectedChoices,
  technicalSummary,
  type ResolvedSelectedChoice,
  type SelectedChoiceSnapshot,
} from "./customer-choices";

export type PriceState = "confirmed" | "quote";

/**
 * A line that cannot carry an honest direct price (quote-mode product, or a
 * selected choice whose priceDelta is still blank). priceLine throws this so
 * checkout can never create a zero-price order; publicQuote converts it to a
 * null-price quote state for display.
 */
export class QuotePriceError extends Error {
  readonly priceState = "quote" as const;
  constructor(
    message: string,
    readonly details: {
      productName: string;
      options: string;
      technicalOptions: string;
      quantity: number;
      selectedChoices: SelectedChoiceSnapshot[];
    },
  ) {
    super(message);
    this.name = "QuotePriceError";
  }
}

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

export interface PricedLineResult {
  productName: string;
  options: string;
  /** Optional in the type so orders saved before choices existed still fit;
   * priceLine always sets these. */
  technicalOptions?: string;
  quantity: number;
  price: string;
  unitPrice: string;
  priceState?: PriceState;
  cost: string;
  profit: string;
  selectedChoices?: SelectedChoiceSnapshot[];
  snapshot: Record<string, unknown>;
  input: LineInput;
}

export function priceLine(
  config: ShopConfig,
  input: LineInput,
  pricingOptions: { staffTechnical?: boolean; displayOnly?: boolean } = {},
): PricedLineResult {
  const line = lineSchema.parse(input);
  if (new Set(line.finishingIds).size !== line.finishingIds.length)
    throw new Error("راجع البيانات وحاول تاني.");
  const product = config.products.find((item) => item.id === line.productId);
  // Quote-mode products stay browsable/quotable even while inactive; an
  // inactive detailed product is simply unavailable, as before.
  if (!product || (!pricingOptions.staffTechnical && !product.active &&
      product.saleMode !== "quote" && !(pricingOptions.displayOnly && product.inquiries)))
    throw new Error("المنتج غير متاح.");
  const ink = line.ink ?? product.colors?.[0];
  const turnaround = line.turnaround ?? product.turnaround?.[0];
  if (
    (ink && !product.colors?.includes(ink)) ||
    (turnaround && !product.turnaround?.includes(turnaround))
  )
    throw new Error("راجع الألوان ووقت التجهيز.");
  const extras = [ink, turnaround].filter(Boolean) as string[];

  // Customer choices: exactly one selection per assigned group, and the
  // technical mapping behind the selection is authoritative over the raw
  // line fields (mapped paper/finishing may sit outside the product lists,
  // but must exist in the master data).
  // Staff quick orders and the pricing simulator work from technical specs
  // directly; only a customer line must pick one value per assigned group.
  const resolved = pricingOptions.staffTechnical && !line.selectedChoices?.length
    ? []
    : resolveCustomerChoices(config, product);
  const selected: ResolvedSelectedChoice[] = resolveSelectedChoices(
    resolved,
    line.selectedChoices,
  );
  const snapshotChoices = snapshotSelectedChoices(config, selected);
  const summary = selectionSummary(selected);
  const mappedPaperIds = [
    ...new Set(selected.map(({ value }) => value.paperId).filter(Boolean)),
  ];
  const mappedSides = [
    ...new Set(selected.map(({ value }) => value.sides).filter(Boolean)),
  ];
  const mappedQuantities = [
    ...new Set(selected.map(({ value }) => value.quantity).filter(Boolean)),
  ];
  if (mappedPaperIds.length > 1 || mappedSides.length > 1 || mappedQuantities.length > 1)
    throw new Error("راجع اختيارات المنتج وحاول تاني.");
  const mappedPaperId = mappedPaperIds[0];
  const mappedSidesValue = mappedSides[0] as 1 | 2 | undefined;
  const mappedQuantity = mappedQuantities[0];
  if (
    (mappedPaperId && !config.papers.some((paper) => paper.id === mappedPaperId)) ||
    selected.some(({ value }) =>
      value.finishingIds.some(
        (finishingId) => !config.finishing.some((item) => item.id === finishingId),
      ),
    )
  )
    throw new Error("راجع اختيارات المنتج وحاول تاني.");
  // A group whose values carry finishing mappings owns the finishing spec:
  // the selected mapping replaces any raw finishingIds on the line.
  const finishingChoicePresent = resolved.some((group) =>
    group.values.some((value) => value.finishingIds.length),
  );
  const mappedFinishingIds = [
    ...new Set(selected.flatMap(({ value }) => value.finishingIds)),
  ];
  // priceDelta is an addition on the line total, added once. Any blank delta
  // means the choice is unpriced: the line needs a quote, never a made-up
  // total. Its cost is unknown, so a priced delta lands in profit as-is and
  // the snapshot records it separately for the owner to review.
  // A blank delta on a technically mapped choice (paper/finishing) is priced
  // by the calculator from master data; a blank delta with no mapping is an
  // honest unpriced state. Fixed pack/matrix prices still need priced deltas
  // for choices outside the pack/matrix.
  const unpricedChoice =
    !pricingOptions.staffTechnical &&
    selected.some(
      ({ value }) =>
        value.priceDelta === "" && !value.paperId && !value.finishingIds.length,
    );
  const unpricedDelta =
    !pricingOptions.staffTechnical &&
    selected.some(({ value }) => value.priceDelta === "");
  const choiceDelta = selected.reduce(
    (sum, { value }) => (value.priceDelta === "" ? sum : sum.plus(value.priceDelta)),
    new Decimal(0),
  );
  const technicalOptions = technicalSummary(snapshotChoices);
  const quoteError = (options: string, quantity: number, technical = technicalOptions) =>
    new QuotePriceError("السعر يُأكد على واتساب بعد مراجعة الاختيارات.", {
      productName: product.name,
      options,
      technicalOptions: technical,
      quantity,
      selectedChoices: snapshotChoices,
    });

  if (product.saleMode === "quote" && !pricingOptions.staffTechnical) {
    const pack = product.packs.find((p) => p.id === line.packId);
    const options = [summary, pack?.name, ...extras].filter(Boolean).join(" · ");
    throw quoteError(options || product.name, mappedQuantity ?? line.quantity);
  }

  // تسعير أوتوماتيك: Print Calc engine prices the selected sides x
  // quantity from the product's technical inputs + master paper/finishing.
  // Choices outside sides/quantity (paper, cellophane) add their priced
  // delta; an unpriced one keeps the honest quote state.
  if (product.saleMode === "detailed" && product.pricingMode === "auto") {
    const quantity = mappedQuantity ?? line.quantity;
    const sides = (mappedSidesValue ?? line.sides) as 1 | 2;
    const options = [summary, ...extras].filter(Boolean).join(" · ");
    const outside = selected.filter(({ group }) => !["sides", "quantity"].includes(group.id));
    // A choice mapped internally to paper/finishing is priced by the engine
    // itself (Print Calc style: the owner defines choices, the system
    // understands the cost). Only a blank, unmapped choice stays a quote.
    if (!pricingOptions.staffTechnical && outside.some(({ value }) =>
      value.priceDelta === "" && !value.paperId && !value.finishingIds.length))
      throw quoteError(options || product.name, quantity);
    const auto = product.autoPricing;
    // Delta rule (same as autoCombinationPrices): a choice priced by the
    // engine from priced master data does not also add its manual delta;
    // the delta is only the fallback while its mapping is unpriced.
    const outsideDelta = outside.reduce((sum, { value }) => {
      if (value.priceDelta === "") return sum;
      const paperPriced = value.paperId
        ? masterSheetPrice(config.papers.find((item) => item.id === value.paperId), auto) !== null
        : false;
      const finishingPriced = value.finishingIds.length > 0 &&
        value.finishingIds.every((id) =>
          Number(config.finishing.find((item) => item.id === id)?.price ?? 0) > 0);
      return paperPriced || finishingPriced ? sum : sum.plus(value.priceDelta);
    }, new Decimal(0));
    const finishingIds = [...new Set([...auto.finishingIds, ...mappedFinishingIds])];
    const result = calculateAutoPrice(auto, {
      quantity, sides,
      paper: config.papers.find((item) => item.id === (mappedPaperId || auto.paperId)),
      finishing: config.finishing.filter((item) => finishingIds.includes(item.id)),
    });
    if (result.missing.length) throw quoteError(options || product.name, quantity);
    const price = new Decimal(result.total).plus(outsideDelta);
    if (!price.greaterThan(0)) throw quoteError(options || product.name, quantity);
    return {
      productName: product.name,
      options,
      technicalOptions,
      quantity,
      price: price.toString(),
      unitPrice: quantity === 1 ? price.toString() : price.div(quantity).toFixed(2),
      priceState: "confirmed" as PriceState,
      cost: String(result.cost),
      profit: price.minus(result.cost).toString(),
      selectedChoices: snapshotChoices,
      snapshot: {
        autoPricing: { ...result, sides },
        finalPrice: price.toString(),
        selectedChoices: snapshotChoices,
        choicePriceDelta: outsideDelta.toString(),
      } as Record<string, unknown>,
      input: { ...line, quantity, sides },
    };
  }

  if (
    product.saleMode === "detailed" &&
    product.priceMatrixGroupIds.length &&
    product.combinationPrices.length &&
    selected.length
  ) {
    const matrixIds = new Set(product.priceMatrixGroupIds);
    const wanted = selected
      .filter(({ group }) => matrixIds.has(group.id))
      .map(({ group, value }) => `${group.id}:${value.id}`)
      .sort()
      .join("|");
    const entry = product.combinationPrices.find(
      (item) =>
        item.selections.map((sel) => `${sel.groupId}:${sel.valueId}`).sort().join("|") ===
        wanted,
    );
    const quantity = mappedQuantity ?? line.quantity;
    const options = [summary, ...extras].filter(Boolean).join(" · ");
    const outside = selected.filter(({ group }) => !matrixIds.has(group.id));
    const outsideUnpriced =
      !pricingOptions.staffTechnical &&
      outside.some(({ value }) => value.priceDelta === "");
    if (!entry || !entry.price || Number(entry.price) <= 0 || outsideUnpriced)
      throw quoteError(options || product.name, quantity);
    const outsideDelta = outside.reduce(
      (sum, { value }) => (value.priceDelta === "" ? sum : sum.plus(value.priceDelta)),
      new Decimal(0),
    );
    const price = new Decimal(entry.price).plus(outsideDelta);
    const cost = entry.cost ? new Decimal(entry.cost).plus(outsideDelta) : price;
    return {
      productName: product.name,
      options,
      technicalOptions,
      quantity,
      price: price.toString(),
      unitPrice: quantity === 1 ? price.toString() : price.div(quantity).toFixed(2),
      priceState: "confirmed" as PriceState,
      cost: cost.toString(),
      profit: price.minus(cost).toString(),
      selectedChoices: snapshotChoices,
      snapshot: {
        combination: { selections: entry.selections, price: entry.price, cost: entry.cost },
        finalPrice: price.toString(),
        selectedChoices: snapshotChoices,
        choicePriceDelta: outsideDelta.toString(),
      } as Record<string, unknown>,
      input: {
        ...line,
        quantity,
        ...(mappedPaperId ? { paperId: mappedPaperId } : {}),
        ...(mappedSidesValue ? { sides: mappedSidesValue } : {}),
        finishingIds: finishingChoicePresent ? mappedFinishingIds : line.finishingIds,
      },
    };
  }

  if (product.listed) {
    const pack = product.packs.find((p) => p.id === line.packId);
    // With a quantity choice the pack price multiplies by the chosen
    // quantity; the choice delta is still added once to the line total.
    const quantity = mappedQuantity ?? 1;
    if (
      !pack ||
      (line.quantity !== 1 && line.quantity !== mappedQuantity) ||
      line.sizeId !== "pack" ||
      (line.paperId !== "pack" && line.paperId !== mappedPaperId) ||
      (line.sides !== 1 && line.sides !== mappedSidesValue) ||
      (finishingChoicePresent
        ? line.finishingIds.some((id) => !mappedFinishingIds.includes(id))
        : line.finishingIds.length > 0)
    )
      throw new Error("اختار باقة متاحة.");
    const options = [summary, pack.name, ...extras].filter(Boolean).join(" · ");
    if (unpricedDelta) throw quoteError(options, quantity);
    if (!pack.cost) throw new Error("اختار باقة متاحة.");
    const price = new Decimal(pack.price).times(quantity).plus(choiceDelta);
    const cost = new Decimal(pack.cost).times(quantity);
    return {
      productName: product.name,
      options,
      technicalOptions,
      quantity,
      price: price.toString(),
      unitPrice: quantity === 1 ? price.toString() : price.div(quantity).toFixed(2),
      priceState: "confirmed" as PriceState,
      cost: cost.toString(),
      profit: price.minus(cost).toString(),
      selectedChoices: snapshotChoices,
      snapshot: {
        pack: { ...pack },
        finalPrice: price.toString(),
        selectedChoices: snapshotChoices,
        choicePriceDelta: choiceDelta.toString(),
      } as Record<string, unknown>,
      input: { ...line, quantity },
    };
  }

  const paperId = mappedPaperId ?? line.paperId;
  const sides = mappedSidesValue ?? line.sides;
  const quantity = mappedQuantity ?? line.quantity;
  const finishingIds = finishingChoicePresent ? mappedFinishingIds : line.finishingIds;
  if (
    line.packId ||
    !product.sizeIds.includes(line.sizeId) ||
    (!mappedPaperId && !product.paperIds.includes(line.paperId)) ||
    (!mappedSidesValue && !product.sides.includes(line.sides)) ||
    (!mappedQuantity && !product.quantities.includes(line.quantity)) ||
    (!finishingChoicePresent &&
      line.finishingIds.some((value) => !product.finishingIds.includes(value)))
  )
    throw new Error("راجع البيانات وحاول تاني.");
  const size = config.sizes.find((item) => item.id === line.sizeId);
  const paper = config.papers.find((item) => item.id === paperId);
  if (!size || !paper) throw new Error("راجع البيانات وحاول تاني.");
  const finishingNames = config.finishing
    .filter((item) => finishingIds.includes(item.id))
    .map((item) => item.name);
  const baseOptions = `${size.name} · ${paper.name} · ${sides === 2 ? "وش وضهر" : "وش واحد"}${finishingNames
    .map((name) => ` · ${name}`)
    .join("")}`;
  const options = summary
    ? [summary, ...extras].join(" · ")
    : [baseOptions, ...extras].join(" · ");
  const technical = selected.length
    ? [baseOptions, technicalOptions].filter(Boolean).join(" · ")
    : "";
  // An unpriced choice is an honest quote state even when the underlying
  // master data is not priced yet either; reference validity above is enough.
  if (unpricedChoice) throw quoteError(options, quantity, technical);
  if (Number(paper.pricePerUnit) <= 0)
    throw new Error("سعر الورق ده لسه ما اتحددش. اطلب عرض سعر أو اختار ورق تاني.");
  if (config.finishing.some((item) => finishingIds.includes(item.id) && Number(item.price) <= 0))
    throw new Error("سعر التشطيب ده لسه ما اتحددش. اطلب عرض سعر.");
  if (!paper.sizeCm || (paper.unit === "ream" && !paper.sheetsPerReam) ||
      (paper.unit === "kg" && !paper.gsm))
    throw new Error("مواصفات الورق ده ناقصة (المقاس أو عدد الشيتات أو الجرام). اطلب عرض سعر.");
  const machine = config.machines.find(
    (item) => item.id === product.machineId,
  );
  if (!machine) throw new Error("راجع البيانات وحاول تاني.");
  // The engine imposes on the configured machine sheet. A smaller stock
  // cannot supply that layout, even if a single trimmed piece would fit.
  const [short, long] = paper.sizeCm.split("x").map(cm => Number(cm) * 10).sort((a,b) => a-b);
  if (short < Math.min(machine.sheetW, machine.sheetH) || long < Math.max(machine.sheetW, machine.sheetH))
    throw new Error("مقاس الورق لا يناسب شيت الطباعة المحدد. اختار ورق تاني أو اطلب عرض سعر.");
  const spec = {
    method: "digital",
    qty: quantity,
    itemW: size.width,
    itemH: size.height,
    bleed: 3,
    gap: 2,
    sides,
    paper: { ...paper, itemId: paper.id },
    machine,
    finishing: config.finishing
      .filter((item) => finishingIds.includes(item.id))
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
  const price = new Decimal(commercial.total).plus(choiceDelta);
  return {
    productName: product.name,
    options,
    technicalOptions: technical,
    quantity,
    price: price.toString(),
    unitPrice: price.div(quantity).toFixed(2),
    priceState: "confirmed" as PriceState,
    cost: result.totals.cost,
    profit: price.minus(result.totals.cost).toString(),
    selectedChoices: snapshotChoices,
    snapshot: {
      ...result.snapshot,
      commercial,
      finalPrice: price.toString(),
      selectedChoices: snapshotChoices,
      choicePriceDelta: choiceDelta.toString(),
    } as Record<string, unknown>,
    input: { ...line, paperId, sides, quantity, finishingIds },
  };
}
export function publicQuote(config: ShopConfig, line: LineInput, requestsOpen = !isPrelaunch()) {
  // Price display is live from launch (owner-directed 2026-12-18): a
  // customer can always see the price of their choices. Order/quote
  // intake stays gated separately by canAcceptRequests, so showing a
  // price never opens checkout while the owner setup is incomplete.
  void requestsOpen;
  try {
    const { productName, options, technicalOptions, quantity, price, unitPrice, priceState } =
      priceLine(config, line, { displayOnly: true });
    return { productName, options, technicalOptions, quantity, price, unitPrice, priceState, currency: "EGP", ...(isPrelaunch() && { estimate: true as const }) };
  } catch (error) {
    if (error instanceof QuotePriceError) {
      const { productName, options, technicalOptions, quantity } = error.details;
      // Honest quote state: no fabricated total, price confirmed on WhatsApp.
      return { productName, options, technicalOptions, quantity, price: null, unitPrice: null, priceState: "quote" as PriceState, currency: "EGP", ...(isPrelaunch() && { estimate: true as const }) };
    }
    throw error;
  }
}
function publicHome({settings:{home},products,categories}:ShopConfig, requestsOpen: boolean) {
  if(!home)return;
  const available=products.filter(p=>p.active||p.inquiries||p.saleMode==="quote");
  const quotePath=(link:string)=>/^\/quote(?:[?#]|$)/.test(link);
  const safe=(link:string)=>{
    if (!requestsOpen && quotePath(link)) return "/#products";
    if(link.startsWith("/products/")&&!available.some(p=>link===`/products/${p.slug}`))return "/#products";
    if(link.startsWith("/?")&&!categories.some(c=>link===`/?category=${c.id}#products`))return "/#products";
    if(link.startsWith("/categories/")&&!categories.some(c=>c.visible!==false&&link===`/categories/${c.id}`))return "/#products";
    return link;
  };
  const visible=(key:typeof home.order[number])=>!home.hidden.includes(key);
  return {
    order:home.order,hidden:home.hidden,footer:home.footer,social:home.social,
    email:home.email,address:home.address,whatsapp:home.whatsapp,
    headline:visible("hero")?home.headline:"",description:visible("hero")?home.description:"",
    englishHeading:visible("hero")?home.englishHeading:"",heroImage:visible("hero")?home.heroImage:"",
    button:visible("hero")?(!requestsOpen&&quotePath(home.link)?"تصفح المطبوعات":home.button):"",link:visible("hero")?safe(home.link):"",
    secondary:visible("hero")?(!requestsOpen&&quotePath(home.secondaryLink)?"":home.secondary):"",secondaryLink:visible("hero")?safe(home.secondaryLink):"",
    announce:home.announce,
    announcement:home.announce?(!requestsOpen&&quotePath(home.announcementLink)?"اطلب على واتساب وهنأكد السعر والتنفيذ معاك.":home.announcement):"",
    announcementEn:home.announce?(!requestsOpen&&quotePath(home.announcementLink)?"Print requests are paused. Product browsing remains available.":home.announcementEn):"",
    announcementLink:home.announce&&!(!requestsOpen&&quotePath(home.announcementLink))?safe(home.announcementLink):"",
    promoTitle:visible("promo")?(!requestsOpen&&quotePath(home.promoLink)?"تصفح المطبوعات":home.promoTitle):"",
    promoText:visible("promo")?(!requestsOpen&&quotePath(home.promoLink)?"اطلب على واتساب وهنأكد السعر والتنفيذ معاك.":home.promoText):"",
    promoImage:visible("promo")?(!requestsOpen&&quotePath(home.promoLink)?"":home.promoImage):"",promoLink:visible("promo")?safe(home.promoLink):"",
    featuredTitle:visible("featured")?home.featuredTitle:"",count:home.count,
    featured:visible("featured")?home.featured.filter(id=>available.some(p=>p.id===id)).slice(0,home.count):[],
    categoryTitle:visible("categories")?home.categoryTitle:"",categories:visible("categories")?home.categories.filter(id=>categories.some(c=>c.id===id&&c.visible!==false)):[],
    stepsTitle:visible("steps")?home.stepsTitle:"",steps:visible("steps")?home.steps:[],
    faqTitle:visible("faq")?home.faqTitle:"",faq:visible("faq")?home.faq:[],
  };
}
export function publicCatalog(config: ShopConfig, requestsOpen = !isPrelaunch()) {
  const home=publicHome(config, requestsOpen);
  const restricted = isStaging() || isPrelaunch();
  const directPricesOpen = !isPrelaunch() || (requestsOpen && config.settings.pricesVerified);
  const customerInquiries = config.products.filter(product =>
    (!product.active && product.inquiries) ||
    (isPrelaunch() && !directPricesOpen && product.active) ||
    // Quote-mode products stay browsable with their choices even when they
    // are not direct-priced products.
    (product.saleMode === "quote" && !(product.active && directPricesOpen)));
  // Resolved customer choices for display: labels, hints, price effect and
  // the default selection only. Technical mapping IDs (paper/finishing) and
  // unassigned library groups never leave the server.
  const publicChoices = (product: ShopConfig["products"][number]) =>
    resolveCustomerChoices(config, product).map((group) => ({
      id: group.id,
      name: fixSalesClaim(group.name),
      description: fixSalesClaim(group.description),
      defaultValueId: group.defaultValueId,
      values: group.values.map((value) => ({
        id: value.id,
        label: fixSalesClaim(value.label),
        hint: fixSalesClaim(value.hint),
        priceDelta: value.priceDelta,
        ...(value.sides ? { sides: value.sides } : {}),
        ...(value.quantity ? { quantity: value.quantity } : {}),
      })),
    }));
  if (home && restricted) Object.assign(home, { email: "", social: "" });
  if (home && !home.whatsapp) home.whatsapp = config.settings.whatsapp || DEFAULT_WHATSAPP;
  const visibleProducts = config.products.filter(product => product.active && directPricesOpen);
  // Combination prices shown to customers: the fixed table, or the auto
  // engine's sides x quantity prices when the product is تسعير أوتوماتيك.
  const displayCombinations = (product: ShopConfig["products"][number]) => {
    if (product.saleMode !== "detailed") return [];
    if (product.pricingMode !== "auto")
      return product.combinationPrices.map((entry) => ({ selections: entry.selections, price: entry.price }));
    // Automatic: price every real choice combination (paper, protection,
    // sides, quantity) so changing any choice moves the shown price.
    return autoCombinationPrices(config, product).entries;
  };
  const displayMatrixIds = (product: ShopConfig["products"][number]) =>
    product.pricingMode === "auto" && product.saleMode === "detailed"
      ? autoCombinationPrices(config, product).matrixGroupIds
      : product.priceMatrixGroupIds;
  const transferEnabled = !restricted && config.settings.transferEnabled && (isDemo() || config.settings.pricesVerified);
  return {
    demo: isDemo(),
    staging: isStaging(),
    prelaunch: isPrelaunch(),
    requestsOpen,
      checkoutOpen: requestsOpen && (isDemo() || isStaging() || config.settings.pricesVerified) &&
        (!isPrelaunch() || directPricesOpen) && config.products.some(product => product.active),
    // WhatsApp cart (owner request 2026-12-21): multi-item ordering through
    // one WhatsApp message. Independent of price approval — preliminary
    // prices stay labelled preliminary in the cart and the message. No
    // online payment and no cash on delivery are involved.
    cartOpen: requestsOpen &&
      config.products.some(product => product.saleMode === "detailed" &&
        (product.active || product.inquiries)),
     inquiries: customerInquiries.map((product) => {
      const { id, slug, name, image, artwork, color, categoryId, otherCategories, description, details, gallery, video, englishName, shortDescription, seoTitle, seoDescription,imageAlt, socialTitle, socialDescription, englishDescription, seoTitleEn, seoDescriptionEn, saleMode, listed, packs, colors, turnaround, turnaroundText } = product;
      return { id, slug, name: fixProductName(name), image:productImage(id,image), artwork, color, categoryId, otherCategories, description, details, gallery, video, englishName, shortDescription, seoTitle, seoDescription,imageAlt: fixImageAlt(imageAlt), socialTitle, socialDescription, englishDescription, seoTitleEn, seoDescriptionEn, saleMode, listed, packs: packs?.map(({ id, name }) => ({ id, name })), colors, turnaround, turnaroundText, customerChoices: publicChoices(product), pricingMode: product.pricingMode, startingPrice: product.startingPrice, startingPriceUnit: product.startingPriceUnit, priceMatrixGroupIds: displayMatrixIds(product), combinationPrices: displayCombinations(product) };
    }),
    categories: visibleCategories(config.categories).map((category) => ({ ...category, name: fixProductName(category.name) })),
     products: config.products
       .filter((product) => product.active && directPricesOpen)
      .map((product) => {
        const {
          details, gallery, video, englishName, shortDescription, seoTitle, seoDescription, imageAlt, socialTitle, socialDescription, englishDescription, seoTitleEn, seoDescriptionEn,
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
          turnaroundText,
          listed,
          packs,
          sizeIds,
          paperIds,
          finishingIds,
          sides,
          quantities,
          saleMode,
        } = product;
        return {
          details, gallery, video, englishName, shortDescription, seoTitle, seoDescription, imageAlt: fixImageAlt(imageAlt), socialTitle, socialDescription, englishDescription, seoTitleEn, seoDescriptionEn,
          id,
          slug,
          name: fixProductName(name),
          description,
          categoryId,
          color,
          artwork,
          image: productImage(id, image),
          otherCategories,
          colors,
          turnaround,
          turnaroundText,
          listed,
          // Pack prices are public only while direct prices are open (this
          // list only exists then) and never for quote-mode products, so the
          // storefront can price choices instantly without a server round
          // trip. Costs stay private.
          packs: packs?.map(({ id, name, price }) =>
            saleMode === "quote" ? { id, name } : { id, name, price }),
          sizeIds,
          paperIds,
          finishingIds,
          sides,
          quantities,
          saleMode,
          customerChoices: publicChoices(product),
          pricingMode: product.pricingMode,
          startingPrice: product.startingPrice,
          startingPriceUnit: product.startingPriceUnit,
          priceMatrixGroupIds: displayMatrixIds(product),
          combinationPrices: displayCombinations(product),
        };
      }),
    // Only master rows referenced by visible (direct-priced) products are
    // public; unattached dashboard master data stays private.
    papers: config.papers.filter(paper => visibleProducts.some(p => p.paperIds.includes(paper.id)))
      .map(({ id, name, gsm }) => ({ id, name, gsm })),
    sizes: config.sizes.filter(size => visibleProducts.some(p => p.sizeIds.includes(size.id)))
      .map(({ id, name, width, height }) => ({ id, name, width, height })),
    finishing: config.finishing.filter(item => visibleProducts.some(p => p.finishingIds.includes(item.id)))
      .map(({ id, name }) => ({ id, name })),
    shipping: config.shipping.filter((item) => item.enabled),
    settings: {
      home,
      shopName:config.settings.shopName,
      headline:home ? home.headline || config.settings.shopName : config.settings.headline,
      description:home ? home.description : config.settings.description,
      about:config.settings.about,
      policyNote:config.settings.policyNote,
      artworkNote:config.settings.artworkNote,
      banner:config.settings.banner,
       email:restricted ? "" : config.settings.email,
      address:config.settings.address,
       // The number always comes from the owner's dashboard settings;
       // DEFAULT_WHATSAPP is only the fallback while settings are empty.
       whatsapp: config.settings.whatsapp || DEFAULT_WHATSAPP,
       pricesVerified:!restricted && config.settings.pricesVerified,
      transferEnabled,
       ...(!isPrelaunch() && { minimumOrder: config.settings.minimumOrder }),
      transferInstructions: transferEnabled
        ? config.settings.transferInstructions
        : "",
    },
  };
}
export function publicCatalogForState(state: State) {
  return publicCatalog(state.config, canAcceptRequests(state));
}
export type PublicCatalog = ReturnType<typeof publicCatalog>;

// Listing pages (home, categories, products) only render cards, search and
// starting prices. Long product-page content and SEO/social copy are
// dropped so the page ships a fraction of the catalog payload.
type CatalogItem = PublicCatalog["products"][number] | PublicCatalog["inquiries"][number];
/** Cards only need the cheapest combination (starting price + opening
 * selection); the full automatic table stays on the product page. */
function cheapestCombination<T extends CatalogItem>(item: T): T {
  const entries = (item.combinationPrices ?? [])
    .filter((entry) => Number(entry.price) > 0)
    .sort((a, b) => Number(a.price) - Number(b.price));
  return entries.length > 1 ? { ...item, combinationPrices: [entries[0]] } : item;
}

export function listingCatalog(catalog: PublicCatalog): PublicCatalog {
  const lean = <T extends Record<string, unknown>>(item: T): T => ({
    ...item,
    details: undefined, seoTitle: undefined, seoDescription: undefined,
    socialTitle: undefined, socialDescription: undefined,
    englishDescription: undefined, seoTitleEn: undefined, seoDescriptionEn: undefined,
  });
  return {
    ...catalog,
    products: catalog.products.map((item) => cheapestCombination(lean(item))),
    inquiries: catalog.inquiries.map((item) => cheapestCombination(lean(item))),
  };
}

/** Product page: full combination table for the opened product only;
 * every other product keeps just its cheapest entry for related cards. */
export function productCatalog(catalog: PublicCatalog, slug: string): PublicCatalog {
  const trim = <T extends CatalogItem>(item: T): T =>
    item.slug === slug ? item : cheapestCombination(item);
  return {
    ...catalog,
    products: catalog.products.map(trim),
    inquiries: catalog.inquiries.map(trim),
  };
}
