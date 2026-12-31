import { shownEntries } from "./offer-products";
import type { Metadata } from 'next';
import { isStaging } from './staging';
import { startingPriceInfo, type Listing } from './discovery';
import type { ShopConfig } from './schema';
import { imagePath, ownPictures, productGallery } from './product-image';
import { categoryPath, sectors, visibleCategories } from './categories';
import { sectorLandings, sectorPath, starterLandings } from './landing-pages';
import { publicStarters, starterPath } from './starters';
import { resolveProductVideo } from './product-video';
import { anchorBase } from './approved-prices';
import { guidePath, guides } from './guides';

const vercelPreviewHost = process.env.VERCEL === '1' && process.env.VERCEL_ENV === 'preview' &&
  /^matba3ty-site-[a-z0-9-]+\.vercel\.app$/.test(process.env.VERCEL_URL || '')
  ? `https://${process.env.VERCEL_URL}` : undefined;
export const site = new URL(vercelPreviewHost || process.env.SITE_URL || 'http://127.0.0.1:3000');
// SEO is live from launch (owner-directed 2026-12-18) even while order
// intake is still gated by the owner-account chain: only the private
// staging preview, a demo build, or a non-HTTPS origin stays noindex.
export const previewOnly = isStaging() || site.protocol !== 'https:' || process.env.MATBA3TY_DEMO === 'true';
/** Last storefront content revision; bump when page content/structure
 * changes so sitemap lastmod stays honest instead of claiming daily edits. */
export const CONTENT_LAST_MODIFIED = new Date('2026-12-30T00:00:00Z');
export const guideLanguages = {'ar-EG':'/guide','en-EG':'/en/guide','x-default':'/guide'};
export const homeLanguages = {'ar-EG':'/','en-EG':'/en','x-default':'/'};

/** Search results show about 155 characters. End on a whole sentence, or on
 * a clause with «…», instead of letting the search engine cut mid-word. */
export function snippet(text:string,max=155) {
  const clean=text.replace(/\s+/g,' ').trim();
  if (clean.length<=max) return clean;
  const head=clean.slice(0,max-1);
  const sentence=Math.max(...['. ','؟ ','! '].map(mark=>head.lastIndexOf(mark)));
  if (sentence>=max/2) return head.slice(0,sentence+1);
  const clause=Math.max(...['، ',' — ',', ','; '].map(mark=>head.lastIndexOf(mark)));
  return `${head.slice(0,clause>=max/2 ? clause : head.lastIndexOf(' ')).trim()}…`;
}

/** What a product says about itself first, then one honest line on price. */
export function productSummary(about:string,tail:string) {
  return about ? `${snippet(about,154-tail.length)} ${tail}` : tail;
}

export function pageInfo(path:string,title:string,description:string,english=false):Metadata {
  return {
    title:english ? {absolute:`${title} | Matba3ty`} : title,
    description,
    alternates:{canonical:path},
    openGraph:{title,description,url:path,locale:english?'en_EG':'ar_EG',type:'website',siteName:'مطبعتي Matba3ty',images:[{url:'/opengraph-image',width:1200,height:630,alt:'مطبعتي Matba3ty — اطبع كل حاجة من مكان واحد'}]},
    twitter:{card:'summary_large_image',title,description,images:['/twitter-image']},
  };
}

export function structured(value:unknown) {
  return {__html:JSON.stringify(value).replace(/</g,'\\u003c')};
}

export function translated(product:{englishName?:string;englishDescription?:string}) {
  return !!product.englishName?.trim() && !!product.englishDescription?.trim();
}

/** A kind of business gets its own search result only when the page says
 * something of its own and has enough to choose from. */
export function indexedSector(id:string,products:{id:string}[]) {
  const own=sectors.find(sector=>sector.id===id);
  return !!own && Object.hasOwn(sectorLandings,id) && products.filter(product=>own.productIds.includes(product.id)).length>=3;
}

/** A list with advice of its own; the others share a page that already has it. */
export function indexedStarter(id:string,starters:{id:string}[]) {
  return Object.hasOwn(starterLandings,id) && starters.some(starter=>starter.id===id);
}

export function publicPaths(config:ShopConfig) {
  const products=shownEntries(config);
  const categories=visibleCategories(config.categories).filter(c=>products.some(p=>p.categoryId===c.id||p.otherCategories.includes(c.id)));
  return ['/', '/products', '/guide', '/en/guide', '/install', '/policies', '/contact', '/about', '/quote', '/en',
    ...guides.map(guide=>guidePath(guide.slug)),
    ...categories.map(c=>categoryPath(c.id)),
    ...sectors.filter(sector=>indexedSector(sector.id,products)).map(sector=>sectorPath(sector.id)),
    ...publicStarters(config,new Set(products.map(p=>p.id))).filter(starter=>indexedStarter(starter.id,config.starters)).map(starter=>starterPath(starter.id)),
    ...products.map(p=>`/products/${p.slug}`),
    ...products.filter(translated).map(p=>`/en/products/${p.slug}`),
  ];
}

const productLanguages=(slug:string)=>({'ar-EG':`/products/${slug}`,'en-EG':`/en/products/${slug}`,'x-default':`/products/${slug}`});

export function productInfo(product:Listing,copy:string,english=false):Metadata {
  const ar=`/products/${product.slug}`;
  const en=`/en${ar}`;
  const canonical=english?en:ar;
  // Competitor SEO pattern (2026-12-20): «طباعة {منتج} في مصر | مطبعتي»
  // (the root title template appends «| مطبعتي»).
  const intentTitle = product.name.startsWith('تصميم') || product.name.includes('طباعة')
    ? `${product.name} في مصر`
    : `طباعة ${product.name} في مصر`;
  const title=product.offer ? product.name : english ? product.seoTitleEn || product.englishName! : product.seoTitle || intentTitle;
  const summary=snippet((english?product.seoDescriptionEn:product.seoDescription) || copy);
  const base=pageInfo(canonical,title,summary,english);
  return {...base,alternates:{canonical,languages:translated(product)?productLanguages(product.slug):undefined},
    openGraph:{...base.openGraph,title:(!english && product.socialTitle)||title,description:(!english && product.socialDescription)||summary,
      images:product.image?[{url:productPhoto(product.image),alt:english ? product.englishName : product.imageAlt || product.name}]:undefined},
    twitter:{...base.twitter,title:(!english && product.socialTitle)||title,description:(!english && product.socialDescription)||summary,
      images:product.image?[productPhoto(product.image)]:base.twitter?.images},
  };
}

function productPhoto(id:string) {
  return new URL(imagePath(id),site).href;
}

export function productData(product:Listing,copy:string,english=false,category?:{id:string;name:string},pricesVerified=false) {
  const name=english?product.englishName:product.name;
  const url=new URL(`${english?'/en':''}/products/${product.slug}`,site).href;
  const images=productGallery(product).map(image=>productPhoto(image.id));
  const crumbs=[
    {'@type':'ListItem',position:1,name:english?'Print ordering':'المطبوعات',item:new URL(english?'/en':'/',site).href},
    ...(!english&&category?[{'@type':'ListItem',position:2,name:category.name,item:new URL(categoryPath(category.id),site).href}]:[]),
    {'@type':'ListItem',position:!english&&category?3:2,name,item:url},
  ];
  const faqs=!english?product.details?.faqs?.filter(f=>f.question?.trim()&&f.answer?.trim()):undefined;
  const video=resolveProductVideo(product);
  return structured({'@context':'https://schema.org','@graph':[
    {'@type':'Product',name,description:copy||undefined,url,image:images.length?images:undefined,
      brand:{'@type':'Brand',name:'مطبعتي',alternateName:'Matba3ty'},
      // BIZ-01: preliminary (unverified) prices never enter structured
      // data as exact offers or InStock claims; only owner-verified
      // prices may be published to search engines.
      // Only the anchor base (cards/flyers default line, derived from the
      // product's own data — same number the card and page show) enters
      // structured data, or prices Mohamed verified globally; preliminary
      // tiers never publish as exact offers, no availability claimed.
      ...(()=>{const base=anchorBase(product);
        if(base && !pricesVerified)
          // Approved base only, scoped to its exact quantity so search
          // engines never read it as a per-piece or any-quantity price.
          return {offers:{'@type':'Offer',priceCurrency:'EGP',price:base.price,url,
            eligibleQuantity:{'@type':'QuantitativeValue',minValue:base.quantity,maxValue:base.quantity,unitText:'قطعة'}}};
        // One product at a time: a starting price someone approved in the
        // dashboard, with its quantity, while it is still the shown price.
        const start=!pricesVerified && product.priceApproved ? startingPriceInfo(product) : null;
        if(start) return {offers:{'@type':'Offer',priceCurrency:'EGP',price:start.price,url,
          ...(start.quantity?{eligibleQuantity:{'@type':'QuantitativeValue',minValue:start.quantity,maxValue:start.quantity,unitText:'قطعة'}}:{})}};
        if(!pricesVerified) return {};
        const combos=(product.combinationPrices??[]).map(e=>Number(e.price)).filter(v=>v>0);
        const price=Number(product.startingPrice)>0?Number(product.startingPrice):(combos.length?Math.min(...combos):0);
        return price>0?{offers:{'@type':'Offer',priceCurrency:'EGP',price,url}}:{};})()},
    {'@type':'BreadcrumbList',itemListElement:crumbs},
    ...faqData(faqs),
    ...(video?[{'@type':'VideoObject',name:video.alt,description:video.alt,contentUrl:new URL(video.src,site).href,...(video.poster?{thumbnailUrl:new URL(video.poster,site).href}:{})}]:[]),
  ]});
}

/** Questions the visitor can read on the same page, and nothing else. */
export const faqData=(faqs:{question:string;answer:string}[]|undefined)=>faqs?.length
  ? [{'@type':'FAQPage',mainEntity:faqs.map(f=>({'@type':'Question',name:f.question,acceptedAnswer:{'@type':'Answer',text:f.answer}}))}] : [];

/** A plain page's place in the site: what it is and where it sits. */
export function pageData(type:'AboutPage'|'ContactPage'|'CollectionPage'|'WebPage',path:string,name:string,copy:string,english=false,items?:{name:string;path:string}[]) {
  const url=new URL(path,site).href;
  return structured({'@context':'https://schema.org','@graph':[
    {'@type':type,name,description:copy,url,inLanguage:english?'en-EG':'ar-EG',isPartOf:{'@type':'WebSite',name:'مطبعتي',alternateName:'Matba3ty',url:new URL('/',site).href},
      ...(items?.length?{mainEntity:{'@type':'ItemList',itemListElement:items.map((item,i)=>({'@type':'ListItem',position:i+1,name:item.name,url:new URL(item.path,site).href}))}}:{})},
    {'@type':'BreadcrumbList',itemListElement:[
      {'@type':'ListItem',position:1,name:english?'Matba3ty':'الرئيسية',item:new URL('/',site).href},
      {'@type':'ListItem',position:2,name,item:url},
    ]},
  ]});
}

/** Sitemap entries with product cover/gallery images (image sitemap), so
 * search engines can index the product photos alongside the pages. Quote
 * products are included through the same availability rule as publicPaths;
 * hidden drafts never appear. */
export function sitemapEntries(config:ShopConfig, base:string|URL) {
  const products=shownEntries(config);
  const imagesByRoute=new Map<string,string[]>();
  for (const product of products) {
    const images=ownPictures(product)
      .map(id=>new URL(imagePath(id), base).href);
    if (!images.length) continue;
    imagesByRoute.set(`/products/${product.slug}`, images);
    if (translated(product)) imagesByRoute.set(`/en/products/${product.slug}`, images);
  }
  // Both languages point at each other here as they do in the page's head.
  const pairs=new Map<string,Record<string,string>>();
  for (const languages of [homeLanguages,guideLanguages,...products.filter(translated).map(product=>productLanguages(product.slug))]) {
    const full=Object.fromEntries(Object.entries(languages).map(([language,path])=>[language,new URL(path,base).href]));
    pairs.set(languages['ar-EG'],full);
    pairs.set(languages['en-EG'],full);
  }
  return publicPaths(config).map(route=>{
    const images=imagesByRoute.get(route), languages=pairs.get(route);
    return {url:new URL(route,base).href, lastModified: CONTENT_LAST_MODIFIED,
      ...(languages ? {alternates:{languages}} : {}), ...(images ? {images} : {})};
  });
}
