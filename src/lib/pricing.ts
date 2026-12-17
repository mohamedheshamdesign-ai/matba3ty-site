import "server-only";
import Decimal from "decimal.js";
import { createRequire } from "node:module";
import { DEFAULT_WHATSAPP, type LineInput, type ShopConfig, lineSchema } from "./schema";
import { canAcceptRequests, isDemo, type State } from "./storage";
import { isStaging } from "./staging";
import { isPrelaunch } from "./prelaunch";
import { productImage } from "./product-image";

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
  if (Number(paper.pricePerUnit) <= 0)
    throw new Error("سعر الورق ده لسه ما اتحددش. اطلب عرض سعر أو اختار ورق تاني.");
  if (config.finishing.some((item) => line.finishingIds.includes(item.id) && Number(item.price) <= 0))
    throw new Error("سعر التشطيب ده لسه ما اتحددش. اطلب عرض سعر.");
  if (!paper.sizeCm || (paper.unit === "ream" && !paper.sheetsPerReam) ||
      (paper.unit === "kg" && !paper.gsm))
    throw new Error("مواصفات الورق ده ناقصة (المقاس أو عدد الشيتات أو الجرام). اطلب عرض سعر.");
  const machine = config.machines.find(
    (item) => item.id === product.machineId,
  )!;
  // The engine imposes on the configured machine sheet. A smaller stock
  // cannot supply that layout, even if a single trimmed piece would fit.
  const [short, long] = paper.sizeCm.split("x").map(cm => Number(cm) * 10).sort((a,b) => a-b);
  if (short < Math.min(machine.sheetW, machine.sheetH) || long < Math.max(machine.sheetW, machine.sheetH))
    throw new Error("مقاس الورق لا يناسب شيت الطباعة المحدد. اختار ورق تاني أو اطلب عرض سعر.");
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
export function publicQuote(config: ShopConfig, line: LineInput, requestsOpen = !isPrelaunch()) {
  if (isPrelaunch() && !requestsOpen)
    throw new Error("استقبال الطلبات متوقف مؤقتًا.");
  if (isPrelaunch() && !config.settings.pricesVerified)
    throw new Error("التسعير المباشر متوقف لحين مراجعة الأسعار.");
  const { productName, options, quantity, price, unitPrice } = priceLine(
    config,
    line,
  );
  return { productName, options, quantity, price, unitPrice, currency: "EGP", ...(isPrelaunch() && { estimate: true as const }) };
}
function publicHome({settings:{home},products,categories}:ShopConfig, requestsOpen: boolean) {
  if(!home)return;
  const available=products.filter(p=>p.active||p.inquiries);
  const quotePath=(link:string)=>/^\/quote(?:[?#]|$)/.test(link);
  const safe=(link:string)=>{
    if (!requestsOpen && quotePath(link)) return "/#products";
    if(link.startsWith("/products/")&&!available.some(p=>link===`/products/${p.slug}`))return "/#products";
    if(link.startsWith("/?")&&!categories.some(c=>link===`/?category=${c.id}#products`))return "/#products";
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
    announcement:home.announce?(!requestsOpen&&quotePath(home.announcementLink)?"استقبال الطلبات متوقف مؤقتًا. تصفح المنتجات متاح.":home.announcement):"",
    announcementEn:home.announce?(!requestsOpen&&quotePath(home.announcementLink)?"Print requests are paused. Product browsing remains available.":home.announcementEn):"",
    announcementLink:home.announce&&!(!requestsOpen&&quotePath(home.announcementLink))?safe(home.announcementLink):"",
    promoTitle:visible("promo")?(!requestsOpen&&quotePath(home.promoLink)?"تصفح المطبوعات":home.promoTitle):"",
    promoText:visible("promo")?(!requestsOpen&&quotePath(home.promoLink)?"استقبال طلبات الطباعة متوقف مؤقتًا. يمكنك تصفح المنتجات.":home.promoText):"",
    promoImage:visible("promo")?(!requestsOpen&&quotePath(home.promoLink)?"":home.promoImage):"",promoLink:visible("promo")?safe(home.promoLink):"",
    featuredTitle:visible("featured")?home.featuredTitle:"",count:home.count,
    featured:visible("featured")?home.featured.filter(id=>available.some(p=>p.id===id)).slice(0,home.count):[],
    categoryTitle:visible("categories")?home.categoryTitle:"",categories:visible("categories")?home.categories.filter(id=>categories.some(c=>c.id===id)):[],
    stepsTitle:visible("steps")?home.stepsTitle:"",steps:visible("steps")?home.steps:[],
    faqTitle:visible("faq")?home.faqTitle:"",faq:visible("faq")?home.faq:[],
  };
}
export function publicCatalog(config: ShopConfig, requestsOpen = !isPrelaunch()) {
  const home=publicHome(config, requestsOpen);
  const restricted = isStaging() || isPrelaunch();
  const directPricesOpen = !isPrelaunch() || (requestsOpen && config.settings.pricesVerified);
  const customerInquiries = config.products.filter(product =>
    (!product.active && product.inquiries) || (isPrelaunch() && !directPricesOpen && product.active));
  if (home && restricted) Object.assign(home, { email: "", social: "" });
  if (home && !home.whatsapp) home.whatsapp = config.settings.whatsapp || DEFAULT_WHATSAPP;
  const visibleProducts = config.products.filter(product => product.active && directPricesOpen);
  const transferEnabled = !restricted && config.settings.transferEnabled && (isDemo() || config.settings.pricesVerified);
  return {
    demo: isDemo(),
    staging: isStaging(),
    prelaunch: isPrelaunch(),
    requestsOpen,
      checkoutOpen: requestsOpen && (isDemo() || isStaging() || config.settings.pricesVerified) &&
        (!isPrelaunch() || directPricesOpen) && config.products.some(product => product.active),
     inquiries: customerInquiries.map(
      ({ id, slug, name, image, artwork, color, categoryId, otherCategories, description, gallery, englishName, shortDescription, seoTitle, seoDescription,imageAlt, socialTitle, socialDescription, englishDescription, seoTitleEn, seoDescriptionEn }) =>
        ({ id, slug, name, image:productImage(id,image), artwork, color, categoryId, otherCategories, description, gallery, englishName, shortDescription, seoTitle, seoDescription,imageAlt, socialTitle, socialDescription, englishDescription, seoTitleEn, seoDescriptionEn }),
    ),
    categories: config.categories,
     products: config.products
       .filter((product) => product.active && directPricesOpen)
      .map(
        ({
          gallery, englishName, shortDescription, seoTitle, seoDescription, imageAlt, socialTitle, socialDescription, englishDescription, seoTitleEn, seoDescriptionEn,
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
          gallery, englishName, shortDescription, seoTitle, seoDescription, imageAlt, socialTitle, socialDescription, englishDescription, seoTitleEn, seoDescriptionEn,
          id,
          slug,
          name,
          description,
          categoryId,
          color,
          artwork,
          image: productImage(id, image),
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
