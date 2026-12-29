import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { calculateOrder, conversionSource, transition } from '../src/lib/orders';
import { customerView, decideQuote, offerQuote, requestQuote, staffView } from '../src/lib/quotations';
import { digest, HttpError } from '../src/lib/security';
import { stagingFixtures } from '../src/lib/staging-fixtures';
import { saveJob } from '../src/lib/job-management';
import { searchQuantity } from '../src/lib/discovery';
import { publicCatalog } from '../src/lib/pricing';

function fixture() {
  return stagingFixtures({id:randomUUID(),role:'owner',name:'Fictional Owner',active:true,permissions:[]}).state;
}

it('carries one exact supported piece quantity only',()=>{
  const catalog=publicCatalog(fixture().config);
  const product=catalog.products.find(p=>p.id==='business-cards')!;
  expect(searchQuantity('cards ٢٥٠',product)).toBe(250);
  expect(searchQuantity('cards 250 500',product)).toBeUndefined();
  expect(searchQuantity('cards 251',product)).toBeUndefined();
  expect(searchQuantity('cards 250',{...product,listed:true})).toBeUndefined();
  expect(searchQuantity('cards 250',catalog.inquiries[0])).toBeUndefined();
});

it.each([['approved','production'],['production','ready'],['ready','shipped']] as const)('stops a reversal at %s before %s',(from,to)=>{
  const order=fixture().orders.find(o=>o.status===from)!;
  for(const payment of ['cod','transfer','paymob'] as const){
    Object.assign(order,{payment,paymentReversed:true,paymentVerified:true});
    const before=structuredClone(order);
    expect(()=>transition(order,to)).toThrow(HttpError);
    expect(order).toStrictEqual(before);
  }
});

it('requires the complete multi-item checklist for release and keeps it private',()=>{
  const state=fixture();
  const order=state.orders.find(o=>o.status==='approved')!;
  order.lines.push(state.orders[0].lines[0]);
  const job={assignee:'Fictional operator',priority:'urgent',notes:'Internal fixture',checked:true,version:0};
  const save=(items?:string[])=>saveJob(state,{kind:'job',number:order.number,value:{...job,items}},'Staff');
  expect(()=>save()).toThrow(HttpError);
  transition(order,'production');
  expect(()=>save(['finished','finished'])).toThrow(HttpError);
  job.version=1;
  expect(()=>save(['finished','checking'])).toThrow(HttpError);
  expect(()=>save(['finished','finished','finished'])).toThrow(HttpError);
  expect(()=>transition(order,'ready')).toThrow(HttpError);
  save(['finished','finished']);
  transition(order,'ready');
  expect(()=>saveJob(state,{kind:'job',number:order.number,value:{...job,checked:false,version:2}},'Staff')).toThrow(HttpError);
  expect(order.job?.checked).toBe(true);
});

it('keeps the agreed split private and rejects changes, reused artwork and duplicate links',()=>{
  const state=fixture();
  const identity=digest('fictional guest');
  const customer={name:'Sample buyer',phone:'01000000000',email:'',address:'Sample town 101'};
  const items=[100,250].map(quantity=>({product:'business-cards',quantity,width:90,height:50,notes:'Sample',files:[]}));
  const brief={key:randomUUID(),...customer,destination:'Sample town 101',items};
  const {number}=requestQuote(state,brief,identity);
  const saved=state.quotations!.find(q=>q.number===number)!;
  const lines=items.map(({quantity})=>{
    const id=randomUUID();
    state.uploads.push({...state.uploads[0],id,orderId:undefined,sessionHash:identity,path:`${identity}/${id}`});
    return {productId:'business-cards',sizeId:'card',paperId:'coated-350',quantity,sides:1,finishingIds:[],uploadId:id};
  });
  const input={idempotencyKey:randomUUID(),lines,customer,shippingId:'cairo',payment:'cod',sourceQuote:{number,version:3}};
  const priced=calculateOrder(state,input,identity);
  const amounts=[...priced.lines.map(l=>l.price),priced.shipping];
  const offer={number,version:1,amounts,total:priced.total,message:'Sample terms'};
  expect(()=>offerQuote(state,{...offer,total:'1'},'Test')).toThrow(HttpError);
  offerQuote(state,offer,'Test');
  expect(()=>conversionSource(state,priced)).toThrow(HttpError);
  expect(()=>offerQuote(state,offer,'Test')).toThrow(HttpError);
  const accepted=decideQuote(state,{number,version:2,decision:'accepted'},identity);
  expect(saved.offerAmounts).toEqual(amounts);
  expect(conversionSource(state,priced)).toBe(saved);
  saved.destination='';
  expect(()=>conversionSource(state,priced)).toThrow(HttpError);
  saved.destination=brief.destination;
  // Staff who wrote the split see it when they turn the offer into an order; the customer never does.
  expect(staffView(saved).offerAmounts).toEqual(amounts);
  for(const view of [accepted,customerView(saved)])expect(JSON.stringify(view)).not.toContain('offerAmounts');
  for(const change of [{total:'1'},{shipping:'0'}])expect(()=>conversionSource(state,{...priced,...change})).toThrow(HttpError);
  for(const change of [{customer:{...customer,address:'Sample town 1010'}},{sourceQuote:{number,version:2}}])
    expect(()=>conversionSource(state,{...priced,input:{...priced.input,...change}})).toThrow(HttpError);
  const file=state.uploads.at(-1)!;
  const original=file.path;
  file.path=state.uploads[0].path;
  expect(()=>conversionSource(state,priced)).toThrow(HttpError);
  file.path=original;
  saved.orderNumber='MT-DEMO';
  expect(()=>conversionSource(state,priced)).toThrow(HttpError);
  expect(customerView(saved)).not.toHaveProperty('orderNumber');
});
