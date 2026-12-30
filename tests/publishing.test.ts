import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { demoConfig } from "../src/lib/seed";
import type { State } from "../src/lib/storage";
import type { Staff } from "../src/lib/schema";
import { homeEditor, homeVersion, saveHome } from "../src/lib/home-publishing";
import { publicCatalog } from "../src/lib/pricing";
import { homeSlice } from "../src/lib/listing";
import { homeSectors } from "../src/lib/categories";
import { visibleHomeFaq } from "../src/lib/home-faq";
import { homeChanges } from "../src/lib/home-changes";
import { FOOTER_LINE } from "../src/lib/home-copy";
import { customerView, offerQuote, requestQuote } from "../src/lib/quotations";
import { saveJob } from "../src/lib/job-management";
import { checkBackup, shopBackup } from "../src/lib/backup";
import { digest } from "../src/lib/security";
import { configSchema } from "../src/lib/schema";

const owner:Staff={id:randomUUID(),role:"owner",permissions:[],name:"Sample Owner",active:true};
function sample():State {
  return {config:structuredClone(demoConfig),orders:[],staff:[{...owner}],priceHistory:[],audit:[],uploads:[]};
}

it('allows an incomplete draft and inquiry while requiring instant-price choices',()=>{
  const {config}=sample();
  const product=config.products[0];
  Object.assign(product,{active:false, sizeIds:[], paperIds:[],machineId:''});
  expect(configSchema.safeParse(config).success).toBe(true);
  product.inquiries=true;
  expect(configSchema.safeParse(config).success).toBe(true);
  product.active=true;
  expect(configSchema.safeParse(config).success).toBe(false);
});

it("saves privately, rejects stale publication and preserves the prior home on a repeat",()=>{
  const state=sample();
  const {initial,version}=homeEditor(state);
  const value={...initial,headline:"Fictional shop",promoTitle:"Unreleased offer",announcement:"Unreleased news",announce:false};
  saveHome(state,{action:"draft",version,value},owner);
  expect(JSON.stringify(publicCatalog(state.config))).not.toContain(value.headline);
  expect(()=>saveHome(state,{action:"publish",version,value},owner)).toThrow();
  const publish=()=>saveHome(state,{action:"publish",version:homeVersion(state),value},owner);
  publish();publish();
  expect(state.previousHome).toEqual(initial);
  expect(state.homeDraft).toBeUndefined();
  expect(publicCatalog(state.config).settings.headline).toBe(value.headline);
  expect(JSON.stringify(publicCatalog(state.config))).not.toContain("Unreleased");
  expect(homeEditor(state).initial.promoTitle).toBe(value.promoTitle);
  expect(checkBackup(shopBackup(state)).checksum).toBe("matched");
});

it("opens with what visitors already see, and publishing it untouched changes nothing",()=>{
  const state=sample();
  const {initial}=homeEditor(state);
  const page=()=>{
    const catalog=publicCatalog(state.config), home=catalog.settings.home, slice=homeSlice(catalog);
    return {cards:slice.featured.map(item=>item.id),stage:slice.stage.map(item=>item.slug),
      sectors:home?.sectors??homeSectors(slice.sectorCounts),
      faq:visibleHomeFaq(home?.faq,slice.anchors,catalog.settings.paymentNote),footer:home?.footer??FOOTER_LINE};
  };
  const before=page();
  expect(initial.count).toBe(8);
  expect(initial.featured).toEqual(before.cards);
  expect(initial.faq).toHaveLength(5);
  expect(initial.footer).toBe(FOOTER_LINE);
  saveHome(state,{action:"publish",version:homeVersion(state),value:initial},owner);
  expect(state.config.settings.home).toBeDefined();
  expect(page()).toEqual(before);
  expect(homeEditor(state).previous).toBeUndefined();

  // The site's own answer still follows a later price or payment text.
  state.config.settings.paymentNote="بتدفع عند الاستلام من المطبعة";
  expect(page().faq.find(item=>item.question==="أدفع إزاي؟")?.answer).toContain("بتدفع عند الاستلام من المطبعة");
  // One the owner wrote stays as written.
  const {initial:now}=homeEditor(state);
  saveHome(state,{action:"publish",version:homeVersion(state),value:{...now,faq:now.faq.map((item,i)=>i===1?{...item,answer:"إجابة صاحب المطبعة."}:item)}},owner);
  state.config.settings.paymentNote="كلام تاني";
  expect(page().faq[1].answer).toBe("إجابة صاحب المطبعة.");
});

it("puts back the page from before the last publish in one step, without what is gone",()=>{
  const state=sample();
  expect(()=>saveHome(state,{action:"undo",version:homeVersion(state)},owner)).toThrow();
  const {initial}=homeEditor(state);
  saveHome(state,{action:"publish",version:homeVersion(state),value:{...initial,headline:"عنوان جديد",sectors:[],stage:["flyers"]}},owner);
  expect(homeSlice(publicCatalog(state.config)).stage.map(item=>item.slug)).toEqual(["flyers"]);
  const gone=state.config.products.find(item=>item.id===initial.featured[0])!;
  Object.assign(gone,{active:false,inquiries:false,hidden:true,saleMode:"detailed"});
  saveHome(state,{action:"undo",version:homeVersion(state)},owner);
  const home=state.config.settings.home!;
  expect(home.headline).toBe(initial.headline);
  expect(home.sectors).toEqual(initial.sectors);
  expect(home.featured).not.toContain(gone.id);
  // And the undo itself can be undone.
  saveHome(state,{action:"undo",version:homeVersion(state)},owner);
  expect(state.config.settings.home!.headline).toBe("عنوان جديد");
});

it("lists only what a visitor would notice",()=>{
  const {initial:start}=homeEditor(sample());
  // One more card than fits is no change for a visitor.
  const initial={...start,count:start.featured.length};
  const names={products:new Map(),categories:new Map(),sectors:new Map([["medical","طباعة طبية"]]),stage:new Map(),pages:new Map(),
    sections:{hero:"الواجهة",featured:"المنتجات",categories:"التصنيفات",promo:"العرض",steps:"الخطوات",faq:"الأسئلة"}};
  expect(homeChanges(initial,structuredClone(initial),names)).toEqual([]);
  const next={...initial,headline:"عنوان تاني",sectors:["medical"],faq:initial.faq.slice(1),featured:[...initial.featured,"extra"],count:initial.featured.length};
  expect(homeChanges(initial,next,names).map(item=>item.what)).toEqual(["العنوان الكبير","«بتطبع لمين»","سؤال اتشال"]);
});

it("requires current publishing rights, valid references, allowed destinations and known images",()=>{
  const state=sample();
  const {initial,version}=homeEditor(state);
  const publish=(changes:object)=>saveHome(state,{action:"publish",version,value:{...initial,...changes}},owner);
  for (const changes of [{link:"//example.invalid"},{featured:["unknown"]},{heroImage:"unknown"},{order:Array(6).fill("hero")}])expect(()=>publish(changes)).toThrow();
  state.staff[0].role="sales";
  expect(()=>saveHome(state,{action:"publish",version,value:initial},state.staff[0])).toThrow();
  expect(state.audit).toEqual([]);
});

it("keeps the employee draft private and prevents publishing a stale or mismatched breakdown",()=>{
  const state=sample();
  const {number}=requestQuote(state,{key:randomUUID(),name:"Fictional Buyer",phone:"01000000000",destination:"Sample town 101",items:[100,200].map(quantity=>({product:"flyers",quantity,notes:"test",files:[]}))},digest("sample"));
  const amounts=["120.10","100.20","14.20"];
  const value={version:0,terms:"Internal draft",total:"234.50",amounts,explain:true};
  const draft={kind:"draft",number,value};
  expect(saveJob(state,draft,owner.name).version).toBe(1);
  expect(()=>saveJob(state,draft,owner.name)).toThrow();
  const record=state.quotations![0];
  expect(JSON.stringify(customerView(record))).not.toContain(value.terms);
  const offer={number,version:1,amounts,total:value.total,message:"Fictional approved terms"};
  expect(()=>offerQuote(state,offer,owner.name)).toThrow();
  expect(()=>offerQuote(state,{...offer,draftVersion:1,total:"234.51"},owner.name)).toThrow();
  expect(record.status).toBe("pending");
  const saved=offerQuote(state,{...offer,draftVersion:1},owner.name);
  expect(saved.offer?.total).toBe(value.total);
  expect(saved.offer?.message.split("\n")).toHaveLength(5);
  expect(record.draft).toBeUndefined();
  expect(()=>saveJob(state,draft,owner.name)).toThrow();
  expect(state.orders).toHaveLength(0);
});
