import { expect, test } from "./staff-fixture";
import { randomUUID } from "node:crypto";

test('tracking clears stale results while rechecking electronic payment',async({page})=>{
  let payments=0;
  await page.route('**/api/v1/paymob',r=>{payments++;return r.abort()});
  let state={paymentStarted:false,paymentVerified:true,paymentReversed:false};
  await page.route('**/api/v1/tracking',route=>route.fulfill({json:{number:'MT-ABCD012345',history:[],lines:[],total:'211.20',status:'new',payment:'paymob',...state}}));
  await page.goto('/track');
  const form=page.locator('.tracking-wrap form').first();
  await form.locator('input').first().fill('MT-ABCD012345');
  const lookup=form.getByRole('button',{name:'تتبّع الطلب'});
  const result=page.locator('.tracking-wrap section[aria-live]').first();
  await lookup.click();
  await expect(result).toContainText('تم تأكيد الدفع');
  state={paymentStarted:true,paymentVerified:false,paymentReversed:false};
  await lookup.click();
  await expect(result).toContainText('عملية الدفع محتاجة مراجعة');
  state.paymentReversed=true;
  await page.route('**/api/v1/tracking',async route=>{
    await expect(result).toHaveCount(0);
    await route.fallback();
  },{times:1});
  await lookup.click();
  await expect(result).toContainText('الدفع اتلغى');
  await expect(result).not.toContainText('عملية الدفع محتاجة مراجعة');
  await expect(page.getByRole('button',{name:'الدفع عبر باي موب'})).toHaveCount(0);
  expect(payments).toBe(0);
  state={paymentStarted:false,paymentVerified:false,paymentReversed:false};
  await lookup.click();
  // WhatsApp-only confirmation: tracking never offers online payment.
  await expect(page.getByRole('button',{name:'الدفع عبر باي موب'})).toHaveCount(0);
  state.paymentStarted=true;
  await lookup.click();
  await expect(result).toContainText('عملية الدفع محتاجة مراجعة');
  await expect(page.getByRole('button',{name:'الدفع عبر باي موب'})).toHaveCount(0);
  expect(payments).toBe(0);
});

for (const outcome of ['saved','unsent','stale review']) test(`sales artwork recovery after ${outcome} confirmation`, async ({employee, page: guest, baseURL},info) => {
  const saved=outcome==='saved', stale=outcome==='stale review';
  const page = await employee.newPage();
  const headers = {Origin:new URL(baseURL!).origin};
  await page.goto('/admin');
  await expect(page.locator('.admin-main')).toBeVisible();
  const menu = page.locator('.admin-menu-button');
  if (await menu.isVisible()) await menu.click();
  await page.locator('[data-section=pos]').click();
  const bytes = Buffer.from(`%PDF-1.7 fictional ${randomUUID()}`);
  await page.locator('[name=design]').setInputFiles({name:'proof-test.pdf',mimeType:'application/pdf',buffer:bytes});
  await page.getByRole('button',{name:'أضف للطلب'}).click();
  await expect(page.getByText('إزالة',{exact:true})).toBeVisible();
  await page.locator('[name=name]').fill('Fictional Counter Buyer');
  await page.locator('[name=phone]').fill('01000000000');
  await page.locator('[name=address]').fill('Fictional Street 100');
  await page.getByRole('button',{name:'راجع الإجمالي'}).click();
  let creates=0, uploads=0, previews=0, checks=0;
  let unlock!:()=>void;
  const delayed=new Promise<void>(resolve=>{unlock=resolve});
  let original: {customer:{name:string};lines:{uploadId:string}[];expectedTotal:string;reviewId:string;shippingId:string}|undefined, number='';
  const rulesTab=await employee.newPage();
  let restored=false;
  let previousFee='';
  const changeFee=async(reset=false)=>{
    const current=await (await page.request.get('/api/v1/admin')).json();
    const shipping=current.config.shipping as {id:string;fee:string}[];
    const zone=shipping.find(item=>item.id===original?.shippingId)!;
    if(!reset)previousFee=zone.fee;
    zone.fee=reset?previousFee:String(Number(zone.fee)+1);
    const write=await rulesTab.request.patch('/api/v1/admin',{headers,data:{version:current.version,section:'shipping',value:shipping}});
    expect(write.status()).toBe(200);
    restored=reset;
  };
  page.on('request', r=>{
    if(r.url().endsWith('/uploads')) uploads++;
    if(r.url().endsWith('/orders/preview')) previews++;
  });
  await page.route('**/api/v1/admin/orders',async route=>{
    creates++;
    const data = route.request().postDataJSON();
    if(creates===1)original=data;
    else if(stale && creates===3){
      expect(data.reviewId).not.toBe(original!.reviewId);
      expect(data).toEqual({...original,reviewId:data.reviewId,expectedTotal:String(Number(original!.expectedTotal)+1)});
    }else expect(data).toEqual(original);
    if(saved || creates>1){
      const response=await route.fetch();
      if(stale && creates===2){expect(response.status()).toBe(409);return route.fulfill({response});}
      expect(response.status()).toBe(201);
      number=(await response.json()).number;
      if(creates>1){await delayed;return route.fulfill({response});}
    }
    await route.abort('connectionreset');
  });
  await page.route('**/api/v1/admin/orders/recover',async route=>{
    expect(route.request().postDataJSON()).toEqual(original);
    if(++checks===1)return route.abort();
    return route.continue();
  });
  await page.getByRole('button',{name:/تأكيد الطلب/}).click();
  const check=page.getByRole('button',{name:'تحقّق من تسجيل الطلب'});
  await expect(check).toBeVisible();
  await check.click();
  await expect(check).toBeEnabled();
  await page.screenshot({path:info.outputPath('lookup.png'),fullPage:true});
  await check.click();
  try {
  if(!saved){
    if(stale)await changeFee();
    await page.getByRole('button',{name:'إعادة إرسال نفس الطلب'}).click();
    if(stale){
      await expect(page.locator('.sale-outcome [role=alert]')).toContainText('السعر اتغير');
      await check.click();
      await page.getByRole('button',{name:'الرجوع لمراجعة السعر والبيانات'}).click();
      await expect(page.locator('[name=name]')).toHaveValue('Fictional Counter Buyer');
      await page.getByRole('button',{name:'راجع الإجمالي'}).click();
      await page.getByRole('button',{name:/تأكيد الطلب/}).click();
    }
    if(await menu.isVisible())await menu.click();
    await page.locator('#admin-navigation [data-section=orders]').click();
    const response=page.waitForResponse(r=>r.url().endsWith('/admin/orders'));
    unlock();
    await response;
    await page.getByRole('button',{name:'ارجع للطلب السريع'}).click();
  }
  const heading=page.locator('h2').filter({hasText:/MT-/});
  await expect(heading).toBeVisible();
  await expect(heading).toContainText(number);
  if(stale)await changeFee(true);
  const dialog=page.waitForEvent('dialog');
  const leave=page.locator('.admin-sidebar .wordmark').click();
  await (await dialog).dismiss();
  await leave;
  await expect(heading).toBeVisible();
  await expect(page.locator('code.token')).toHaveCount(saved?0:1);
  expect([creates,uploads,previews,checks]).toEqual([saved?1:stale?3:2,0,stale?1:0,stale?3:2]);
  if(!original)throw Error('Expected an original submission');
  const queue=await (await page.request.get('/api/v1/admin')).json();
  const found=queue.orders.filter((order:{number:string})=>order.number===number);
  expect(found).toHaveLength(1);
  expect(found[0]).toMatchObject({customer:original.customer,total:stale?String(Number(original.expectedTotal)+1):original.expectedTotal,lines:[{input:{uploadId:original.lines[0].uploadId}}]});
  expect(queue.audit.filter((entry:{action:string;details:string})=>entry.action==='order.created'&&entry.details===number)).toHaveLength(1);
  const file=await page.request.get(`/api/v1/admin/files/${original.lines[0].uploadId}`);
  expect(await file.body()).toEqual(bytes);
  const lookup='/api/v1/admin/orders/recover';
  expect((await guest.request.post(lookup,{headers,data:original})).ok()).toBe(false);
  const other={...original,customer:{...original.customer,name:'Another Fictional Buyer'}};
  expect((await page.request.post(lookup,{headers,data:other})).status()).toBe(409);
  if(stale){
    const oldTotal=String(Number(original.expectedTotal)+1);
    const oldFee=String(Number(previousFee)+1);
    expect(found[0].shipping).toBe(oldFee);
    const newSale=page.getByRole('button',{name:'طلب جديد',exact:true});
    let releaseRefresh!:()=>void;
    const paused=new Promise<void>(resolve=>{releaseRefresh=resolve});
    const started=page.waitForRequest('**/api/v1/admin');
    await page.route('**/api/v1/admin',async route=>{
      const result=await route.fetch();
      await paused;
      await route.fulfill({response:result});
    },{times:1});
    await newSale.click();
    await started;
    const replacement=page.waitForResponse('**/api/v1/admin');
    await page.locator('.refresh-data').click();
    await replacement;
    releaseRefresh();
    await expect(newSale).toBeEnabled();
    await expect(heading).toContainText(number);
    // Reverse the order and fail the newer request. Neither one applied data.
    let releaseManual!:()=>void;
    const delayedManual=new Promise<void>(resolve=>{releaseManual=resolve});
    const manual=page.locator('.refresh-data');
    const manualStarted=page.waitForRequest('**/api/v1/admin');
    await page.route('**/api/v1/admin',async route=>{
      const response=await route.fetch();
      await delayedManual;
      await route.fulfill({response});
    },{times:1});
    await manual.click();
    await manualStarted;
    await page.route('**/api/v1/admin',route=>route.fulfill({status:503,json:{error:'Refresh unavailable'}}),{times:1});
    await newSale.click();
    await expect(page.locator('.panel [role=status]').filter({hasText:'Refresh unavailable'})).toBeVisible();
    releaseManual();
    await expect(manual).toBeEnabled();
    await expect.soft(page.locator('.admin-main > .notice[role=status]')).toHaveCount(0);
    await expect(heading).toContainText(number);
    await newSale.click();
    const zoneSelect=page.locator('[name=shipping]');
    const money=new Intl.NumberFormat('ar-EG',{style:'currency',currency:'EGP',maximumFractionDigits:0,minimumFractionDigits:0,numberingSystem:'latn'});
    const selected=zoneSelect.locator('option:checked');
    await expect(selected).not.toContainText(money.format(Number(oldFee)));
    await expect(selected).toContainText(money.format(Number(previousFee)));
    await page.locator('[name=design]').setInputFiles({name:'another.pdf',mimeType:'application/pdf',buffer:Buffer.from(`%PDF-1.7 fictional ${randomUUID()}`)});
    await page.getByRole('button',{name:'أضف للطلب'}).click();
    await expect(page.getByText('إزالة',{exact:true})).toBeVisible();
    await page.locator('[name=name]').fill('Fictional Counter Buyer');
    await page.locator('[name=phone]').fill('01000000000');
    await page.locator('[name=address]').fill('Another fictional street');
    const zones=queue.config.shipping.filter((zone:{enabled:boolean})=>zone.enabled);
    const second=zones.find((zone:{id:string;fee:string})=>zone.id!==original!.shippingId && zone.fee!==oldFee);
    for(const choice of [second,zones.find((zone:{id:string})=>zone.id===original!.shippingId)]){
      await zoneSelect.selectOption(choice.id);
      const response=page.waitForResponse('**/api/v1/orders/preview');
      await page.getByRole('button',{name:'راجع الإجمالي'}).click();
      const priced=await (await response).json();
      expect(priced).toMatchObject({shippingId:choice.id,shippingName:choice.name,shipping:choice.fee});
      expect(Number(priced.total)).toBe(Number(priced.subtotal)+Number(choice.fee)-Number(priced.discount));
      await expect(selected).toContainText(money.format(Number(choice.fee)));
      await expect(page.getByRole('button',{name:/تأكيد الطلب/})).toContainText(money.format(Number(priced.total)));
    }
    try {
      await changeFee();
      await manual.click();
      await expect(manual).toBeEnabled();
      await expect.soft(selected).toContainText(money.format(Number(oldFee)));
      await expect(page.getByRole('button',{name:/تأكيد الطلب/})).toHaveCount(0);
      await expect(page.locator('[name=name]')).toHaveValue('Fictional Counter Buyer');
      const updatedPrice = page.waitForResponse('**/api/v1/orders/preview');
      await page.getByRole('button',{name:'راجع الإجمالي'}).click();
      const updated = await (await updatedPrice).json();
      expect(updated).toMatchObject({shippingId:original.shippingId,shipping:oldFee});
      expect(Number(updated.total)).toBe(Number(updated.subtotal)+Number(oldFee)-Number(updated.discount));
      const confirmation = page.getByRole('button',{name:/تأكيد الطلب/});
      await expect(confirmation).toBeEnabled();
      await expect(confirmation).toContainText(money.format(Number(updated.total)));
    } finally {
      await changeFee(true);
    }
    await page.getByText('إزالة',{exact:true}).click();
    await expect(page.getByRole('button',{name:'راجع الإجمالي'})).toBeDisabled();
    const reopened=await (await rulesTab.request.get('/api/v1/admin')).json();
    expect(reopened.orders.find((o:{number:string})=>o.number===number)).toMatchObject({shipping:oldFee,total:oldTotal});
    await rulesTab.goto('/admin');
    const toggle=rulesTab.locator('.admin-menu-button');
    await expect(rulesTab.locator('.admin-main')).toBeVisible();
    if(await toggle.isVisible())await toggle.click();
    await rulesTab.locator('#admin-navigation [data-section=orders]').click();
    await rulesTab.getByRole('button',{name:number,exact:true}).click();
    await expect(rulesTab.locator('.invoice')).toContainText(money.format(Number(oldTotal)));
  }
  if(saved)await page.screenshot({path:info.outputPath('found.png'),fullPage:true});
  }finally{
    if(previousFee && !restored)await changeFee(true);
    await rulesTab.close();
    await page.close();
  }
});

test('a late original sale can be found after a revised confirmation is also lost',async({employee,baseURL})=>{
  const page=await employee.newPage();
  const headers={Origin:new URL(baseURL!).origin};
  await page.goto('/admin');
  await expect(page.locator('.admin-main')).toBeVisible();
  const menu=page.locator('.admin-menu-button');
  if(await menu.isVisible())await menu.click();
  await page.locator('[data-section=pos]').click();
  await page.locator('[name=design]').setInputFiles({name:'proof-test.pdf',mimeType:'application/pdf',buffer:Buffer.from(`%PDF-1.7 fictional ${randomUUID()}`)});
  await page.getByRole('button',{name:'أضف للطلب'}).click();
  await expect(page.getByText('إزالة',{exact:true})).toBeVisible();
  await page.locator('[name=name]').fill('Fictional Counter Buyer');
  await page.locator('[name=phone]').fill('01000000000');
  await page.locator('[name=address]').fill('Fictional Street 100');
  const attempts:{idempotencyKey:string;reviewId:string}[]=[];
  await page.route('**/api/v1/admin/orders',async route=>{
    attempts.push(route.request().postDataJSON());
    await route.abort('connectionreset');
  });
  const review=page.getByRole('button',{name:'راجع الإجمالي'});
  const confirm=page.getByRole('button',{name:/تأكيد الطلب/});
  const check=page.getByRole('button',{name:'تحقّق من تسجيل الطلب'});
  await review.click();
  await confirm.click();
  await check.click();
  await page.getByRole('button',{name:'الرجوع لمراجعة السعر والبيانات'}).click();
  await page.locator('[name=address]').fill('Revised fictional street 200');
  await review.click();
  await expect(confirm).toBeVisible();
  // The original write completes after the second preview, before its confirmation.
  const late=await page.request.post('/api/v1/admin/orders',{headers,data:attempts[0]});
  expect(late.status()).toBe(201);
  const {number}=await late.json();
  await confirm.click();
  await check.click();
  await expect(page.locator('.sale-outcome [role=alert]')).toBeVisible();
  expect(attempts[1].idempotencyKey).toBe(attempts[0].idempotencyKey);
  expect(attempts[1].reviewId).not.toBe(attempts[0].reviewId);
  const original=page.getByRole('button',{name:'تحقّق من الطلب الأصلي'});
  await expect(original).toBeVisible();
  await original.click();
  await expect(page.locator('.admin-main h2').filter({hasText:number})).toBeVisible();
  await expect(page.locator('code.token')).toHaveCount(0);
  const queue=await (await page.request.get('/api/v1/admin')).json();
  expect(queue.audit.filter((a:{details:string;action:string})=>a.details===number&&a.action==='order.created')).toHaveLength(1);
  expect(attempts).toHaveLength(2);
  await page.close();
});

test("lost publication response requires refresh and cannot be published twice", async ({ employee, page:buyer, baseURL }, info) => {
  const page=await employee.newPage();
  const headers = { Origin: new URL(baseURL!).origin };
  const created = await buyer.request.post("/api/v1/quotations", {
    headers,
    data: {
      key: randomUUID(), name: "Fake Refresh Buyer", phone: "01000000000", destination: "Fictional destination 100",
      items: [{ product: "flyers", quantity: 200, notes: "Fake refresh scenario", files: [], selectedChoices: [
        { groupId: "paper-type", valueId: "paper-100" },
        { groupId: "protection", valueId: "no-lamination" },
        { groupId: "sides", valueId: "two-sides" },
        { groupId: "quantity", valueId: "qty-200" },
      ] }],
    },
  });
  expect(created.status()).toBe(201);
  const quote = await created.json();

  await page.goto("/admin");
  await page.locator(".pending-quotes").click();
  const record = page.locator("article.brief").filter({ hasText: quote.number });
  await record.locator("[name=total]").fill("234.50");
  await record.locator("[name=message]").fill("Fake terms for recovered publication");

  let publications = 0;
  page.on("request", request => {
    if (request.method() === "PATCH" && request.url().endsWith("/admin/quotations")) publications++;
  });
  await page.route("**/api/v1/admin/quotations", async (route) => {
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    await route.abort("connectionreset");
  });
  await record.locator("form button").click();
  await expect(record.locator(".quote-reconciliation")).toBeVisible();
  expect(publications).toBe(1);

  await page.unroute("**/api/v1/admin/quotations");
  await page.route("**/api/v1/admin", route => route.abort(), {times:1});
  await record.locator(".quote-reconciliation button").click();
  await expect(record.locator(".quote-reconciliation button")).toBeEnabled();
  await expect(record.locator("form")).toBeHidden();
  await record.locator(".quote-reconciliation button").click();
  const published = page.locator("article.brief").filter({ hasText: quote.number });
  await expect(published.locator("form")).toHaveCount(0);
  await expect(page.locator(".quote-queue select")).toHaveValue("");
  await expect(page.locator('.quote-queue input[type="search"]')).toHaveValue(quote.number);
  await expect(page.locator("article.brief")).toHaveCount(1);
  await expect(published.locator(".offer strong")).toContainText("234.5");
  await expect(published.locator(".offer")).toContainText("Fake terms for recovered publication");
  await expect(page.locator(".quote-queue [role=status]")).toContainText("محفوظ بالفعل");
  await published.screenshot({path:info.outputPath("recovered.png")});
  const lookup = await buyer.request.post("/api/v1/quotations", {headers,data:{action:"lookup",number:quote.number}});
  expect(await lookup.json()).toMatchObject({number:quote.number,status:"offered",version:2,offer:{total:"234.50",message:"Fake terms for recovered publication"},items:[{quantity:200,notes:"Fake refresh scenario"}]});
  const queue = await (await page.request.get("/api/v1/admin")).json();
  expect(queue.quotations.filter((q:{number:string})=>q.number===quote.number)).toMatchObject([{name:"Fake Refresh Buyer",version:2}]);
  expect(queue.audit.filter((item:{action:string;details:string})=>item.action==="quotation.offered" && item.details===quote.number)).toHaveLength(1);
  expect(publications).toBe(1);
  await page.close();
});

test("keyboard focus follows an overview order into its detail", async ({ employee, page:buyer, baseURL }) => {
  const page=await employee.newPage();
  const headers={Origin:new URL(baseURL!).origin};
  const upload=await buyer.request.post("/api/v1/uploads",{headers,multipart:{purpose:"design",file:{name:"order.pdf",mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.7 fictional order data")}}});
  expect(upload.status()).toBe(201);
  const input={idempotencyKey:randomUUID(),customer:{name:"Fictional Keyboard",phone:"01000000000",email:"",address:"Fictional street 100"},payment:"cod",shippingId:"cairo",lines:[{productId:"business-cards",sizeId:"card",paperId:"coated-350",quantity:200,sides:2,finishingIds:[],uploadId:(await upload.json()).id,selectedChoices:[
        {groupId:"paper-type",valueId:"paper-100"},
        {groupId:"protection",valueId:"no-lamination"},
        {groupId:"sides",valueId:"two-sides"},
        {groupId:"quantity",valueId:"qty-200"},
      ]}]};
  const price=await buyer.request.post("/api/v1/orders/preview",{headers,data:input});
  const reviewed=await price.json();
  const created=await buyer.request.post("/api/v1/orders",{headers,data:{...input,expectedTotal:reviewed.total,reviewId:reviewed.reviewId}});
  expect(created.status()).toBe(201);
  const {number}=await created.json();
  await page.goto("/admin");
  await page.locator('#admin-navigation button[data-section="production"]').click();
  await page.locator(".work-filter select").selectOption("new");
  const more=page.getByRole("button",{name:"عرض طلبات أكتر"});
  while(await more.isVisible())await more.click();
  const first = page.locator(".work-sheet:not(.offer-sheet) .work-row").filter({hasText:number});
  await expect(first).toBeVisible();
  await first.focus();
  await page.keyboard.press("Enter");
  const detail = page.locator("section.invoice h2");
  await expect(detail).toHaveText(number);
  await expect(detail).toBeFocused();
  await expect(detail).toBeInViewport();
  await page.locator(".job-plan summary").click();
  await page.locator('[name="assignee"]').fill("Fictional operator");
  await page.locator('.job-plan select').selectOption('urgent');
  await page.locator('.job-plan [name=due]').fill('2025-10-01');
  await page.locator('.job-plan [type=checkbox]').check();
  await page.locator('[name="notes"]').fill("Internal fictional job note");
  await page.locator(".job-plan button").click();
  await expect(page.locator(".job-plan summary")).toContainText("Fictional operator");
  const tracked=await buyer.request.post("/api/v1/tracking",{headers,data:{number}});
  expect(tracked.ok()).toBe(true);
  expect(await tracked.text()).not.toContain("Internal fictional job note");
  await page.getByRole("button",{name:"إغلاق التفاصيل"}).click();
  await expect(page.locator(".order-list button").filter({hasText:number})).toBeFocused();
  await page.reload();
  await page.locator('#admin-navigation button[data-section="production"]').click();
  for (const group of ['urgent','overdue']) {
    await page.locator('.work-filter select').selectOption(group);
    while(await more.isVisible())await more.click();
    await expect(first).toContainText('Fictional operator');
  }
  await first.click();
  await page.locator('.job-plan summary').click();
  await expect(page.locator('.job-plan [name=due]')).toHaveValue('2025-10-01');
  await expect(page.locator('.job-plan select')).toHaveValue('urgent');
  await expect(page.locator('.job-plan [type=checkbox]')).toBeChecked();
  const stale=await page.request.patch('/api/v1/admin/jobs',{headers,data:{kind:'job',number,value:{assignee:'Other',priority:'normal',notes:'',checked:false,version:0}}});
  expect(stale.status()).toBe(409);
  await page.close();
});
