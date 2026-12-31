import type { PublicCatalog } from "./pricing";
import {
  shortBasis,
  matchesSaleMode,
  quantityOptions,
  searchCatalog,
  startingPriceInfo,
  type Listing,
} from "./discovery";
import { shortSize } from "./size-text";
import { cheapestCombination } from "./combination-price";
import { anchorBases } from "./approved-prices";
import type { AnchorPair } from "./home-faq";
import type { HomeContent } from "./home-content";
import { inCategory, sectors } from "./categories";
import { bundleFor, type Bundle } from "./bundles";
import { proofFor } from "./proof";
import { turnaroundFor } from "./turnaround";
import { ownPictures, type ImageFocus } from "./product-image";
import { heroStage, type HeroPiece } from "./hero-stage";

// Server-sliced listing payload (I-1, 2026-12-23): home and /products used
// to serialize the whole lean 147-item catalog (~299KB JSON on the seeded
// catalog) into the first HTML response, although a card only shows image,
// title, starting price and turnaround. A CardItem is exactly that card
// contract; the full set stays on the server and is searched/filtered
// there (see /api/v1/listing), so search still covers every product.

export interface CardPrice {
  price: number;
  basis: string;
  quantity?: number;
  perPiece?: number;
}

export interface CardItem {
  id: string;
  slug: string;
  name: string;
  image: string;
  artwork: string;
  color: string;
  categoryId: string;
  otherCategories: string[];
  saleMode?: string;
  /** Direct-priced and checkout open: a searched quantity may ride along. */
  instant: boolean;
  imageAlt?: string;
  imageFocus?: ImageFocus;
  /** Another picture of the same product, shown under a resting mouse. */
  secondImage?: string;
  /** Resolved turnaround line for the card (owner text wins, as before). */
  turnaround: string;
  /** Slowest end of the turnaround range in days, when it states one. */
  turnaroundDays?: number;
  price: CardPrice | null;
  /** The size that price is for: «A5», «9 × 5 سم». */
  size?: string;
  /** What a season offer holds, by name. Its price is the whole price. */
  contents?: string;
  /** Piece quantities the customer can pick (search link + qty filter). */
  quantities: number[];
}

type CatalogItem = PublicCatalog["products"][number] | Listing;

/** "24–48 ساعة" -> 2, "2–3 أيام عمل" -> 3, «الميعاد بنأكده معاك» -> undefined. */
export function turnaroundDays(text: string): number | undefined {
  const normalized = text.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15));
  const numbers = [...normalized.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
  if (!numbers.length) return undefined;
  const slowest = Math.max(...numbers);
  if (/ساعة|ساعات|hour/.test(normalized)) return Math.ceil(slowest / 24);
  if (/أسبوع|اسبوع|week/.test(normalized)) return slowest * 7;
  if (/يوم|أيام|ايام|day/.test(normalized)) return slowest;
  return undefined;
}

export function cardItem(
  item: CatalogItem & { instant?: boolean },
  catalog: Pick<PublicCatalog, "categories">,
): CardItem {
  const category = catalog.categories.find((c) => c.id === item.categoryId);
  const turnaround = turnaroundFor(item, category).text;
  const info = startingPriceInfo(item);
  const secondImage = ownPictures(item)[1];
  return {
    id: item.id,
    slug: item.slug,
    name: item.name,
    image: item.image,
    artwork: item.artwork,
    color: item.color,
    categoryId: item.categoryId,
    otherCategories: item.otherCategories,
    saleMode: item.saleMode,
    instant: !!item.instant,
    ...(item.imageAlt?.trim() ? { imageAlt: item.imageAlt.trim() } : {}),
    ...(item.imageFocus ? { imageFocus: item.imageFocus } : {}),
    ...(secondImage ? { secondImage } : {}),
    turnaround,
    ...(turnaroundDays(turnaround) ? { turnaroundDays: turnaroundDays(turnaround) } : {}),
    price: info
      ? {
          price: info.price,
          basis: info.basis,
          ...(info.quantity ? { quantity: info.quantity } : {}),
          ...(info.perPiece ? { perPiece: info.perPiece } : {}),
        }
      : null,
    ...(info && item.pricedSize ? { size: shortSize(item.pricedSize) } : {}),
    ...("offer" in item && item.offer ? { contents: [...new Set(item.offer.map(({ name }) => name))].join(" + ") } : {}),
    quantities: quantityOptions(item),
  };
}

export const LISTING_PAGE_SIZE = 24;

export type ListingSort = "default" | "price-asc" | "price-desc" | "name" | "minimum";
export type ListingMode = "all" | "detailed" | "quote";
/** Quantity band: small runs available vs bulk quantities offered. */
export type ListingQuantity = "all" | "small" | "large";

export interface ListingQuery {
  q?: string;
  category?: string;
  sector?: string;
  mode?: ListingMode;
  sort?: ListingSort;
  /** Keep only items whose turnaround ends within this many days. */
  maxDays?: number;
  quantity?: ListingQuantity;
  offset?: number;
  limit?: number;
}

export interface ListingPage {
  items: CardItem[];
  total: number;
  /** Products in this list with a written time; the time filter needs some. */
  timed: number;
  /** Known products to offer when a search finds nothing. */
  suggestions?: CardItem[];
  /** The ready set of the opened sector, when every price in it is approved. */
  bundle?: Bundle;
}

const SMALL_MAX_MINIMUM = 50;
const LARGE_MIN_MAXIMUM = 500;

function quantityBand(item: CatalogItem, band: ListingQuantity): boolean {
  if (band === "all") return true;
  const quantities = quantityOptions(item);
  if (!quantities.length) return false;
  return band === "small"
    ? Math.min(...quantities) <= SMALL_MAX_MINIMUM
    : Math.max(...quantities) >= LARGE_MIN_MAXIMUM;
}

/** Filter + sort the full catalog server-side and return one card page.
 * The same function backs the first HTML slice and /api/v1/listing
 * fetch-more, so both agree on order and totals. */
export function listingPage(catalog: PublicCatalog, query: ListingQuery): ListingPage {
  const sector = sectors.find((item) => item.id === query.sector);
  const all: (CatalogItem & { instant: boolean })[] = [
    ...catalog.products.map((p) => ({ ...p, instant: catalog.checkoutOpen })),
    ...catalog.inquiries.map((p) => ({ ...p, instant: false })),
  ];
  let items = all.filter(
    (item) =>
      (!query.category ||
        item.categoryId === query.category ||
        item.otherCategories.includes(query.category)) &&
      (!sector || sector.productIds.includes(item.id)) &&
      matchesSaleMode(item, query.mode ?? "all") &&
      quantityBand(item, query.quantity ?? "all"),
  );
  if (query.q) {
    // Judge the words on the whole shop, so a filter never changes their meaning.
    const kept = new Set(items.map((item) => item.id));
    items = searchCatalog(all, query.q).filter((item) => kept.has(item.id));
  }
  else if (sector?.leadIds) {
    const place = (id: string) => sector.leadIds!.indexOf(id) + 1 || Infinity;
    // Equal places keep the catalogue's own order.
    items.sort((a, b) => place(a.id) === place(b.id) ? 0 : place(a.id) - place(b.id));
  }
  const cards = items.map((item) => cardItem(item, catalog));
  const visible = query.maxDays
    ? cards.filter((card) => card.turnaroundDays !== undefined && card.turnaroundDays <= query.maxDays!)
    : cards;
  const sort = query.sort ?? "default";
  if (sort === "name") visible.sort((a, b) => a.name.localeCompare(b.name, "ar"));
  if (sort === "price-asc" || sort === "price-desc")
    visible.sort((a, b) => {
      if (!a.price && !b.price) return 0;
      if (!a.price) return 1; // no price always last, both directions
      if (!b.price) return -1;
      return sort === "price-asc" ? a.price.price - b.price.price : b.price.price - a.price.price;
    });
  if (sort === "minimum")
    visible.sort(
      (a, b) =>
        (a.quantities.length ? Math.min(...a.quantities) : Number.MAX_SAFE_INTEGER) -
        (b.quantities.length ? Math.min(...b.quantities) : Number.MAX_SAFE_INTEGER),
    );
  const offset = Math.max(0, query.offset ?? 0);
  const limit = Math.min(48, Math.max(1, query.limit ?? LISTING_PAGE_SIZE));
  return {
    items: visible.slice(offset, offset + limit),
    total: visible.length,
    timed: cards.filter((card) => card.turnaroundDays !== undefined).length,
    ...(sector && !offset && { bundle: bundleFor(catalog, sector.id) }),
    ...(query.q && !visible.length && {
      suggestions: homeSlice(catalog, { featured: [], count: 6 }).featured,
    }),
  };
}

export interface StarterList { id: string; name: string; note: string; first: CardItem[]; later: CardItem[] }
/** One «إنت بتبدأ إيه؟» list with its cards, in the owner's order. */
export function starterList(catalog: PublicCatalog, id: string | undefined): StarterList | undefined {
  const starter = catalog.starters.find((item) => item.id === id);
  if (!starter) return undefined;
  const all = [
    ...catalog.products.map((item) => ({ ...item, instant: catalog.checkoutOpen })),
    ...catalog.inquiries.map((item) => ({ ...item, instant: false })),
  ];
  const cards = (ids: string[]) => ids.flatMap((wanted) => all.find((item) => item.id === wanted) ?? []).map((item) => cardItem(item, catalog));
  return { ...starter, first: cards(starter.first), later: cards(starter.later) };
}

/** Parse and clamp listing params from a URL (shared by page + API route).
 * Unknown values fall back to the unfiltered default listing. */
export function parseListingQuery(params: URLSearchParams): ListingQuery {
  const oneOf = <T extends string>(value: string | null, allowed: readonly T[]): T | undefined =>
    allowed.includes(value as T) ? (value as T) : undefined;
  const days = Number(params.get("days"));
  const offset = Number(params.get("offset"));
  return {
    q: (params.get("q") ?? "").slice(0, 80) || undefined,
    category: params.get("category")?.slice(0, 64) || undefined,
    sector: sectors.some((item) => item.id === params.get("sector"))
      ? params.get("sector")!
      : undefined,
    mode: oneOf(params.get("mode"), ["all", "detailed", "quote"] as const),
    sort: oneOf(params.get("sort"), [
      "default",
      "price-asc",
      "price-desc",
      "name",
      "minimum",
    ] as const),
    maxDays: [2, 3, 7].includes(days) ? days : undefined,
    quantity: oneOf(params.get("quantity"), ["all", "small", "large"] as const),
    offset: Number.isFinite(offset) && offset > 0 ? Math.min(offset, 10000) : 0,
  };
}

export function listingQueryParams(query: ListingQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.category) params.set("category", query.category);
  if (query.sector) params.set("sector", query.sector);
  if (query.mode && query.mode !== "all") params.set("mode", query.mode);
  if (query.sort && query.sort !== "default") params.set("sort", query.sort);
  if (query.maxDays) params.set("days", String(query.maxDays));
  if (query.quantity && query.quantity !== "all") params.set("quantity", query.quantity);
  if (query.offset) params.set("offset", String(query.offset));
  return params;
}

/** Home slice: only the cards the home actually displays (hero pieces,
 * category covers, featured eight, sector counts), never the full set. */
export interface HomeSlice {
  featured: CardItem[];
  /** Base prices of cards and flyers, for the hero line and the FAQ. */
  anchors: AnchorPair;
  heroPieces: CardItem[];
  /** The products that turn beside the headline, with their own prices. */
  stage: HeroPiece[];
  categoryCovers: Record<string, CardItem | undefined>;
  categoryCounts: Record<string, number>;
  sectorCounts: Record<string, number>;
  total: number;
  /** Slugs that exist, so owner home links can be validated client-side. */
  slugs: string[];
}

export function homeSlice(
  catalog: PublicCatalog,
  /** The dashboard's unpublished draft, when previewing one. */
  home: Pick<HomeContent, "featured" | "count" | "stage"> | undefined = catalog.settings.home,
): HomeSlice {
  const all: (CatalogItem & { instant: boolean })[] = [
    ...catalog.products.map((p) => ({ ...p, instant: catalog.checkoutOpen })),
    ...catalog.inquiries.map((p) => ({ ...p, instant: false })),
  ];
  const byId = new Map(all.map((item) => [item.id, item]));
  const card = (item: (typeof all)[number]) => cardItem(item, catalog);
  const limit = home?.count ?? 8;
  const picked = home?.featured ?? [];
  // The owner's own list is shown as chosen. With no list, start from the
  // best-known products and fill up from the catalog.
  const candidates = picked.some((id) => byId.has(id)) ? picked : [
    "printing-business-cards", "business-cards", "printing-flyers", "flyers",
    "printing-stickers", "printing-menus", "printing-boxes", "printing-roll-up",
    ...all.map((item) => item.id),
  ];
  const featured = [...new Set(candidates)]
    .flatMap((id) => byId.get(id) ?? [])
    .slice(0, limit)
    .map(card);
  const pick = (ids: string[]) => ids.map((id) => byId.get(id)).find(Boolean);
  const heroPieces = [
    pick(["business-cards", "printing-business-cards"]),
    pick(["flyers", "printing-flyers"]),
    pick(["printing-stickers"]),
  ]
    .filter(Boolean)
    .map((item) => card(item!));
  const categoryCovers: HomeSlice["categoryCovers"] = {};
  const categoryCounts: Record<string, number> = {};
  for (const category of catalog.categories) {
    const items = all.filter((p) => inCategory(p, category.id));
    categoryCounts[category.id] = items.length;
    const cover = items.find((p) => p.image);
    if (cover) categoryCovers[category.id] = card(cover);
  }
  const sectorCounts: Record<string, number> = {};
  for (const sector of sectors)
    sectorCounts[sector.id] = sector.productIds.filter((id) => byId.has(id)).length;
  return {
    featured,
    anchors: anchorBases(all, catalog.categories, catalog.settings.pricesVerified),
    heroPieces,
    stage: (home?.stage?.flatMap((slug) => heroStage.find((piece) => piece.slug === slug) ?? []) ?? heroStage).flatMap((piece) => {
      const item = all.find((product) => product.slug === piece.slug);
      if (!item) return [];
      const info = startingPriceInfo(item);
      return [{ ...piece, name: item.name, ...(info ? { price: { amount: info.price, basis: shortBasis(info.basis) } } : {}) }];
    }),
    categoryCovers,
    categoryCounts,
    sectorCounts,
    total: all.length,
    slugs: all.map((item) => item.slug),
  };
}

/** Header/footer shell: settings + categories that have products, with the
 * product arrays emptied. Search suggestions and listings fetch from
 * /api/v1/listing instead of riding in every page's HTML. */
export function shellCatalog(catalog: PublicCatalog): PublicCatalog {
  const all = [...catalog.products, ...catalog.inquiries];
  return {
    ...catalog,
    products: [],
    inquiries: [],
    papers: [],
    sizes: [],
    finishing: [],
    // Only the product and about pages show these, through proofFor.
    work: [],
    reviews: [],
    // Only the products page opens with these.
    starters: [],
    categories: catalog.categories.filter((c) =>
      all.some((p) => p.categoryId === c.id || p.otherCategories.includes(c.id)),
    ),
  };
}

/** Product page: the opened product whole, the master rows it can use, and
 * at most four cards from its category. Nothing else leaves the server. */
export function productPage(catalog: PublicCatalog, slug: string) {
  const all = [...catalog.products, ...catalog.inquiries];
  const product = all.find((item) => item.slug === slug);
  if (!product) return null;
  const full = catalog.products.find((item) => item.id === product.id);
  return {
    product,
    catalog: {
      ...shellCatalog(catalog),
      papers: catalog.papers.filter((item) => full?.paperIds.includes(item.id)),
      sizes: catalog.sizes.filter((item) => full?.sizeIds.includes(item.id)),
      finishing: catalog.finishing.filter((item) => full?.finishingIds.includes(item.id)),
      ...proofFor(catalog, slug),
    },
    related: all
      .filter((item) => item.id !== product.id && item.categoryId === product.categoryId)
      .slice(0, 4)
      .map((item) => cardItem(item, catalog)),
  };
}

const GUIDE_SAMPLES = ["business-cards", "printing-business-cards", "flyers", "printing-flyers"];
/** The two sample products shown beside the print guide. */
export function guideSamples(catalog: PublicCatalog) {
  return [...catalog.products, ...catalog.inquiries]
    .filter((item) => GUIDE_SAMPLES.includes(item.id))
    .slice(0, 2)
    .map(({ id, slug, name, englishName, englishDescription, image, imageAlt, artwork }) =>
      ({ id, slug, name, englishName, englishDescription, image, imageAlt, artwork }));
}

/** Quote form: every product stays pickable and searchable with its choices,
 * but page-only content (details, galleries, price tables, SEO copy) never
 * leaves the server. */
export function quoteFormCatalog(catalog: PublicCatalog): PublicCatalog {
  const slim = <T extends CatalogItem>(item: T): T => {
    // Only the choices the product page opens with, not its price table.
    const opening = cheapestCombination(item.combinationPrices);
    return {
      id: item.id,
      slug: item.slug,
      name: item.name,
      englishName: item.englishName,
      shortDescription: item.shortDescription,
      description: item.description,
      categoryId: item.categoryId,
      otherCategories: item.otherCategories,
      saleMode: item.saleMode,
      customerChoices: item.customerChoices,
      combinationPrices: opening ? [opening] : [],
    } as unknown as T;
  };
  return {
    ...shellCatalog(catalog),
    products: catalog.products.map(slim),
    inquiries: catalog.inquiries.map(slim),
  };
}
