import { FOOTER_LINE, homeCopy, SECTORS_TITLE } from "./home-copy";
import { homeSectors } from "./categories";
import { visibleHomeFaq } from "./home-faq";
import { homeSlice } from "./listing";
import { isShown } from "./product-visibility";
import "server-only";
import { z } from "zod";
import { homeSchema, type HomeContent } from "./home-content";
import { currentStaff, digest, HttpError } from "./security";
import { publicCatalog } from "./pricing";
import { audit, canAcceptRequests, type State } from "./storage";
import { checkImages } from "./store-media";
import { configSchema, type Staff } from "./schema";

export function homeVersion(state: State) {
  // Restore schema field order after a JSONB round trip, as for config.
  return digest(JSON.stringify([configSchema.parse(state.config),
    state.homeDraft && homeSchema.parse(state.homeDraft),
    state.previousHome && homeSchema.parse(state.previousHome)]));
}

export function homeEditor(state: State) {
  const catalog = publicCatalog(state.config, canAcceptRequests(state));
  const {settings:s} = catalog;
  // The page as it is before the first publish, read from the page's own code,
  // so the editor opens with exactly what visitors see.
  const page = homeSlice(catalog, undefined);
  const ownFaq = visibleHomeFaq(undefined, page.anchors, s.paymentNote).map((item) => ({ ...item, auto: true as const }));
  const copy = homeCopy(s.headline, s.description);
  const start: HomeContent = {
    headline: copy.headline,
    description: copy.lead,
    englishHeading:"Ordering print in Egypt", button:"اتفرج على المطبوعات", link:"/#products",
    secondary:"اطلب عرض سعر",secondaryLink:"/quote",heroImage:"",
    announce:!!s.banner && !catalog.demo,announcement:catalog.demo?"":s.banner,announcementEn:"",announcementLink:"",
    featured:page.featured.map(item=>item.id),featuredTitle:"منتجات مختارة",count:8,categories:[],categoryTitle:"اتصفح حسب التصنيف",
    promoTitle:"",promoText:"",promoImage:"",promoLink:"/quote",stepsTitle:"إزاي تطلب؟",
    steps:["اختار المنتج واختياراتك وشوف السعر.","دوس «أكد على واتساب» وابعت الرسالة الجاهزة.","نأكد معاك السعر النهائي والتنفيذ قبل ما نبدأ."],
    faqTitle:"أسئلة شائعة",faq:ownFaq,footer:FOOTER_LINE,social:"",
    stage:page.stage.map(piece=>piece.slug),sectors:homeSectors(page.sectorCounts),sectorsTitle:SECTORS_TITLE,
    email:s.email,whatsapp:s.whatsapp,address:s.address,// What the home page already shows before the first save, so opening the
    // editor and publishing without a change changes nothing.
    order:["hero","categories","featured","promo","steps","faq"],hidden:["promo","steps"],
  };
  // Content saved before a field existed shows the site's own value there.
  const full = (saved: HomeContent): HomeContent => ({
    ...saved,
    stage: saved.stage ?? start.stage, sectors: saved.sectors ?? start.sectors, sectorsTitle: saved.sectorsTitle || start.sectorsTitle,
    faq: saved.faq.length ? saved.faq.map((item) => (item.auto && ownFaq.find((entry) => entry.question === item.question)) ? { ...item, answer: ownFaq.find((entry) => entry.question === item.question)!.answer } : item) : ownFaq,
  });
  const initial = state.config.settings.home ? full(state.config.settings.home) : start;
  return {catalog,ownFaq,initial,draft:state.homeDraft && full(state.homeDraft),previous:state.previousHome,version:homeVersion(state)};
}

/** An older version, without what the shop no longer has. */
function forToday(state:State, old:HomeContent):HomeContent {
  const products=state.config.products.filter(isShown), categories=state.config.categories;
  const works=(link:string)=>!(link.startsWith("/products/")&&!products.some(p=>link===`/products/${p.slug}`));
  return {...old,
    featured:old.featured.filter(id=>products.some(p=>p.id===id)),categories:old.categories.filter(id=>categories.some(c=>c.id===id)),
    link:works(old.link)?old.link:"/#products",secondaryLink:works(old.secondaryLink)?old.secondaryLink:"/#products",
    promoLink:works(old.promoLink)?old.promoLink:"/#products",announcementLink:works(old.announcementLink)?old.announcementLink:""};
}

const change = z.discriminatedUnion("action",[
  z.object({action:z.enum(["publish","draft"]),value:homeSchema,version:z.string().length(64)}),
  // One press puts back what visitors saw before the last publish.
  z.object({action:z.literal("undo"),version:z.string().length(64)}),
]);
export function saveHome(state:State, raw:unknown, person:Staff) {
  const editor=currentStaff(state.staff,person,"settings",state.authChanges);
  const input=change.parse(raw);
  const {version}=input;
  if (version!==homeVersion(state)) throw new HttpError(409,"الصفحة اتغيّرت. حدّث البيانات وراجع النسخة المحفوظة.");
  const {ownFaq,initial:shown,previous}=homeEditor(state);
  if (input.action==="undo"&&!previous) throw new HttpError(409,"مفيش نسخة قبل دي نرجع لها.");
  const written=input.action==="undo"?forToday(state,previous!):input.value;
  const action=input.action==="draft"?"draft":"publish";
  // An answer that is still the site's own keeps following the prices.
  const value:HomeContent=homeSchema.parse({...written,faq:written.faq.map(item=>
    ({...item,auto:ownFaq.some(own=>own.question===item.question&&own.answer===item.answer)||undefined}))});
  checkImages(state,[value.heroImage,value.promoImage].filter(Boolean),"settings");
  if (action==="draft") state.homeDraft=value;
  else {
    const {products,categories,settings} = state.config;
    const eligible=products.filter(isShown);
    const links=[value.link,value.secondaryLink,value.promoLink,value.announcementLink];
    if (value.featured.some(id=>!eligible.some(p=>p.id===id)) ||
        value.categories.some(id=>!categories.some(c=>c.id===id)) ||
        links.some(link=>link.startsWith("/products/")?!eligible.some(p=>link===`/products/${p.slug}`):
          link.startsWith("/?")&&!categories.some(c=>link===`/?category=${c.id}#products`)))
      throw new HttpError(400,"راجع المنتجات والأقسام والروابط المتاحة قبل النشر.");
    if (!value.hidden.includes("promo") && !value.promoTitle) throw new HttpError(400,"اكتب عنوان الإعلان أو اخفيه.");
    if(JSON.stringify(homeSchema.parse(shown))!==JSON.stringify(value))state.previousHome=homeSchema.parse(shown);
    const {headline,description,email,address,whatsapp}=value;
    state.config.settings={...settings,home:value,headline,description,email,address,whatsapp,banner:value.announce?value.announcement:""};
    if (input.action!=="undo") delete state.homeDraft;
  }
  audit(state,editor.name,`home.${input.action}`,"homepage");
  return {version:homeVersion(state)};
}
