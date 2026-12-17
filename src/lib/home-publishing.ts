import "server-only";
import { z } from "zod";
import { sections, homeSchema, type HomeContent } from "./home-content";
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
  const products = [...catalog.products,...catalog.inquiries];
  const initial: HomeContent = state.config.settings.home ?? {
    headline: catalog.demo ? "عايز تطبع إيه؟" : s.headline,
    description: catalog.demo ? "اختار مطبوعاتك وحدّد الكمية عشان تحسب السعر بالجنيه. محتار في المقاس أو الخامة؟ ابعت لنا فكرتك للتسعير." : s.description,
    englishHeading:"Ordering print in Egypt", button:"كل المطبوعات", link:"/#products",
    secondary:"اطلب عرض سعر",secondaryLink:"/quote",heroImage:"",
    announce:!!s.banner && !catalog.demo,announcement:catalog.demo?"":s.banner,announcementEn:"",announcementLink:"",
    featured:["business-cards","flyers","printing-stickers","printing-presentation-folders"].flatMap(id=>{
      const item = products.find(p=>p.id===id) ?? products.find(p=>p.id===`printing-${id}`);
      return item?[item.id]:[];
    }),featuredTitle:"",count:4,categories:[],categoryTitle:"اختار القسم",
    promoTitle:"",promoText:"",promoImage:"",promoLink:"/quote",stepsTitle:"من الملف للمطبعة",
    steps:["اختار المواصفات وشوف السعر أو اطلب تسعير من الفريق.","ارفع ملفك، وفريقنا يراجعه قبل دخول الطباعة.","تابع طلبك وراجع النسخة النهائية قبل ما نبدأ الطباعة."],
    faqTitle:"أسئلة متكررة",faq:[],footer:"أفكارك تستاهل تطلع للنور. وإحنا نطبعها على ذوقك.",social:"",
    email:s.email,whatsapp:s.whatsapp,address:s.address,order:[...sections],hidden:["promo","faq","categories"],
  };
  return {catalog,initial,draft:state.homeDraft,previous:state.previousHome,version:homeVersion(state)};
}

const change = z.object({action:z.enum(["publish","draft"]),value:homeSchema,version:z.string().length(64)});
export function saveHome(state:State, raw:unknown, person:Staff) {
  const editor=currentStaff(state.staff,person,"settings",state.authChanges);
  const {action,value,version}=change.parse(raw);
  if (version!==homeVersion(state)) throw new HttpError(409,"الصفحة اتغيّرت. حدّث البيانات وراجع النسخة المحفوظة.");
  checkImages(state,[value.heroImage,value.promoImage].filter(Boolean),"settings");
  if (action==="draft") state.homeDraft=value;
  else {
    const {products,categories,settings} = state.config;
    const eligible=products.filter(p=>p.active||p.inquiries);
    const links=[value.link,value.secondaryLink,value.promoLink,value.announcementLink];
    if (value.featured.some(id=>!eligible.some(p=>p.id===id)) ||
        value.categories.some(id=>!categories.some(c=>c.id===id)) ||
        links.some(link=>link.startsWith("/products/")?!eligible.some(p=>link===`/products/${p.slug}`):
          link.startsWith("/?")&&!categories.some(c=>link===`/?category=${c.id}#products`)))
      throw new HttpError(400,"راجع المنتجات والأقسام والروابط المتاحة قبل النشر.");
    if (!value.hidden.includes("promo") && !value.promoTitle) throw new HttpError(400,"اكتب عنوان الإعلان أو اخفيه.");
    if(JSON.stringify(settings.home)!==JSON.stringify(value))state.previousHome=homeEditor(state).initial;
    const {headline,description,email,address,whatsapp}=value;
    state.config.settings={...settings,home:value,headline,description,email,address,whatsapp,banner:value.announce?value.announcement:""};
    delete state.homeDraft;
  }
  audit(state,editor.name,`home.${action}`,"homepage");
  return {version:homeVersion(state)};
}
