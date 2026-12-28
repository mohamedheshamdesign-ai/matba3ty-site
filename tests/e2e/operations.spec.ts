import { expect, test } from './staff-fixture';
import { randomUUID } from 'node:crypto';
import { openQuote, openWorkList, picks } from './helpers';

test('convert one accepted brief, keep the exact price, and return to the same queue', async ({employee,page,baseURL})=>{
  const headers={Origin:new URL(baseURL!).origin};
  const staff=await employee.newPage();
  try {
    const name=`Fictional conversion ${randomUUID().slice(0,8)}`;
    const brief=await page.request.post('/api/v1/quotations',{headers,data:{key:randomUUID(),name,phone:'01000000000',destination:'Sample Cairo 123',items:[{product:'business-cards',quantity:100,width:90,height:50,files:[],notes:'One side',selectedChoices:await picks(page.request,'business-cards',{sides:'one-side'})}]}});
    expect(brief.status()).toBe(201);
    const {number}=await brief.json();
    const catalog=await (await page.request.get('/api/v1/catalog')).json();
    const price=await (await page.request.post('/api/v1/quote',{headers,data:{productId:'business-cards',quantity:100,sizeId:'card',sides:1,paperId:'coated-350',finishingIds:[],selectedChoices:await picks(page.request,'business-cards',{sides:'one-side'})}})).json();
    const freight=catalog.shipping[0].fee;
    const total=(Number(price.price)+Number(freight)).toFixed(2);
    const published=await staff.request.patch('/api/v1/admin/quotations',{headers,data:{number,version:1,message:'Demo terms only',total,amounts:[price.price,freight]}});
    expect(published.ok()).toBe(true);
    const accept=await page.request.patch('/api/v1/quotations',{headers,data:{number,version:2,decision:'accepted'}});
    expect(accept.ok()).toBe(true);
    await staff.goto('/admin');
    const quote=await openQuote(staff, number);
    await quote.getByRole('button',{name:/حوّل العرض/}).click();
    await expect(staff.locator('input[name=name]')).toHaveValue(name);
    await staff.locator('input[name=design]').setInputFiles({name:'final-sample.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7 fictional artwork')});
    await staff.getByRole('button',{name:'أضف للطلب'}).click();
    await expect(staff.locator('main fieldset.stack')).toContainText('final-sample.pdf');
    await staff.getByRole('button',{name:'راجع الإجمالي'}).click();
    await staff.locator('[name=confirmedTerms]').check();
    const submission=staff.waitForRequest(r=>r.url().endsWith('/api/v1/admin/orders')&&r.method()==='POST');
    await staff.getByRole('button',{name:/تأكيد الطلب/}).click();
    const data=(await submission).postDataJSON();
    await expect(staff.getByRole('heading',{name:/تم تسجيل الطلب/})).toBeVisible();
    const order=await staff.locator('main h2 bdi').innerText();
    const replay=await staff.request.post('/api/v1/admin/orders',{headers,data});
    expect((await replay.json()).existing).toBe(true);
    const guestAttempt=await page.request.post('/api/v1/orders',{headers,data});
    expect(guestAttempt.status()).toBe(403);
    await staff.reload();
    // Production filters live on the production screen, not home.
    await openWorkList(staff);
    await staff.locator('.work-filter select').selectOption('new');
    await staff.locator('.queue-filters input').fill(order);
    const row=staff.locator('[data-work-id]');
    await expect(row).toHaveCount(1);
    await row.press('Enter');
    await expect(staff.locator('.invoice h2')).toBeFocused();
    await expect(staff.locator('.invoice .next-step')).toContainText(number);
    await staff.getByRole('button',{name:'رجوع لقائمة العمل'}).click();
    await expect(row).toBeFocused();
    await expect(staff.locator('.work-filter select')).toHaveValue('new');
    await openQuote(staff, number);
    await expect(quote).toContainText(order);
    await expect(quote.getByRole('button',{name:/حوّل العرض/})).toHaveCount(0);
  } finally {await staff.close()}
});

for (const outcome of ['saved', 'unsent'] as const) {
  test(`recover ${outcome} quotation conversion without duplicating the order or exposing its code`, async ({ employee, page: buyer, baseURL }, info) => {
    const headers = { Origin: new URL(baseURL!).origin };
    const staff = await employee.newPage();
    try {
      const name = `Fictional interrupted ${outcome} ${randomUUID().slice(0, 8)}`;
      const brief = await buyer.request.post('/api/v1/quotations', { headers, data: {
        key: randomUUID(), name, phone: '01000000000', destination: 'Fictional Cairo street 123',
        items: [{ product: 'business-cards', quantity: 100, width: 90, height: 50, files: [], notes: 'One side, final file supplied separately', selectedChoices:await picks(buyer.request,'business-cards',{sides:'one-side'}) }],
      } });
      expect(brief.status()).toBe(201);
      const { number: quoteNumber, token: quoteToken } = await brief.json();
      const catalog = await (await buyer.request.get('/api/v1/catalog')).json();
      const pricing = await buyer.request.post('/api/v1/quote', { headers, data: {
        productId: 'business-cards', quantity: 100, sizeId: 'card', sides: 1, paperId: 'coated-350', finishingIds: [], selectedChoices:await picks(buyer.request,'business-cards',{sides:'one-side'}),
      } });
      expect(pricing.ok()).toBe(true);
      const { price } = await pricing.json();
      const shipping = catalog.shipping[0];
      const total = (Number(price) + Number(shipping.fee)).toFixed(2);
      expect((await staff.request.patch('/api/v1/admin/quotations', { headers, data: {
        number: quoteNumber, version: 1, message: 'Fictional approved terms with delivery', total, amounts: [price, shipping.fee],
      } })).ok()).toBe(true);
      expect((await buyer.request.patch('/api/v1/quotations', { headers, data: {
        number: quoteNumber, version: 2, decision: 'accepted',
      } })).ok()).toBe(true);

      await staff.goto('/admin');
      const quote = await openQuote(staff, quoteNumber);
      await quote.getByRole('button', { name: /حوّل العرض/ }).click();
      await expect(staff.locator('[name=name]')).toHaveValue(name);
      const artwork = Buffer.from(`%PDF-1.7 fictional conversion artwork ${randomUUID()}`);
      await staff.locator('[name=design]').setInputFiles({ name: 'final-conversion.pdf', mimeType: 'application/pdf', buffer: artwork });
      await staff.getByRole('button', { name: 'أضف للطلب' }).click();
      await staff.getByRole('button', { name: 'راجع الإجمالي' }).click();
      await staff.locator('[name=confirmedTerms]').check();

      let creates = 0, checks = 0, uploads = 0, previews = 0;
      let originalBody = '', orderNumber = '';
      staff.on('request', request => {
        if (request.url().endsWith('/api/v1/uploads')) uploads++;
        if (request.url().endsWith('/api/v1/orders/preview')) previews++;
      });
      await staff.route('**/api/v1/admin/orders', async route => {
        creates++;
        const body = route.request().postData()!;
        if (creates === 1) originalBody = body;
        else expect(body).toBe(originalBody);
        if (outcome === 'saved' || creates > 1) {
          const response = await route.fetch();
          expect(response.status()).toBe(201);
          orderNumber = (await response.json()).number;
          if (creates > 1) return route.fulfill({ response });
        }
        await route.abort('connectionreset');
      });
      await staff.route('**/api/v1/admin/orders/recover', async route => {
        expect(route.request().postData()).toBe(originalBody);
        if (++checks === 1) return route.abort();
        return route.continue();
      });
      await staff.getByRole('button', { name: /تأكيد الطلب/ }).click();
      const pending = staff.locator('.sale-outcome');
      await expect(pending).toContainText('final-conversion.pdf');
      const check = pending.getByRole('button', { name: 'تحقّق من تسجيل الطلب' });
      await check.click();
      await expect(pending.getByRole('alert')).toBeVisible();
      await expect(check).toBeEnabled();
      await expect(pending.getByRole('heading')).toBeFocused();
      await staff.evaluate(() => document.fonts.ready);
      await staff.screenshot({ path: info.outputPath('conversion-lookup-failed.png'), fullPage: true });
      await check.click();
      if (outcome === 'unsent') {
        await expect(pending.getByRole('status')).toBeVisible();
        await pending.getByRole('button', { name: 'إعادة إرسال نفس الطلب' }).click();
      }
      const heading = staff.locator('h2').filter({ hasText: /MT-/ });
      await expect(heading).toBeFocused();
      await expect(heading).toContainText(orderNumber);
      await expect(heading).toContainText(outcome === 'saved' ? 'الطلب مسجّل بالفعل' : 'تم تسجيل الطلب');
      const result = heading.locator('..');
      await expect(result.locator('code.token')).toHaveCount(outcome === 'saved' ? 0 : 1);
      if (outcome === 'saved') await expect(result).toContainText('راجع المسؤول لتنسيق اعتماد التصميم مع العميل');
      expect({ creates, checks, uploads, previews }).toEqual({ creates: outcome === 'saved' ? 1 : 2, checks: 2, uploads: 0, previews: 0 });
      const submission = JSON.parse(originalBody);
      expect(submission).toMatchObject({ sourceQuote: { number: quoteNumber }, confirmedTerms: true, customer: { name }, payment: 'whatsapp' });
      expect(Number(submission.expectedTotal)).toBe(Number(total));
      const queue = await (await staff.request.get('/api/v1/admin')).json();
      const matching = queue.orders.filter((order: { sourceQuote?: { number: string } }) => order.sourceQuote?.number === quoteNumber);
      expect(matching).toHaveLength(1);
      const [order] = matching;
      expect(order).toMatchObject({ number: orderNumber, sourceQuote: submission.sourceQuote, total: submission.expectedTotal, status: 'new', paymentVerified: false,
        customer: submission.customer, // The server names the paper behind the customer's choice.
        lines: [{ input: { ...submission.lines[0], paperId: expect.any(String) } }] });
      expect(order.proof).toBeUndefined();
      expect(order.history.map((entry: { status: string }) => entry.status)).toEqual(['new']);
      expect(queue.quotations.find((q: { number: string }) => q.number === quoteNumber).orderNumber).toBe(orderNumber);
      expect(queue.audit.filter((a: { action: string; details: string }) => a.action === 'order.created' && a.details === orderNumber)).toHaveLength(1);
      expect(queue.audit.filter((a: { action: string; details: string }) => a.action === 'quotation.converted' && a.details === `${quoteNumber} ${orderNumber}`)).toHaveLength(1);
      const file = await staff.request.get(`/api/v1/admin/files/${submission.lines[0].uploadId}`);
      expect(file.ok()).toBe(true);
      expect((await file.body()).equals(artwork)).toBe(true);
      expect((await buyer.request.get(`/api/v1/admin/files/${submission.lines[0].uploadId}`)).status()).toBe(401);
      const replay = await staff.request.post('/api/v1/admin/orders', { headers, data: submission });
      expect(replay.status()).toBe(201);
      const replayed = await replay.json();
      expect(replayed).toMatchObject({ number: orderNumber, existing: true });
      expect(replayed).not.toHaveProperty('token');
      const afterReplay = await (await staff.request.get('/api/v1/admin')).json();
      expect(afterReplay.orders.filter((entry: { sourceQuote?: { number: string } }) => entry.sourceQuote?.number === quoteNumber)).toHaveLength(1);
      expect(afterReplay.quotations.find((entry: { number: string }) => entry.number === quoteNumber).orderNumber).toBe(orderNumber);
      expect(afterReplay.audit.filter((entry: { action: string; details: string }) => entry.action === 'order.created' && entry.details === orderNumber)).toHaveLength(1);
      expect(afterReplay.audit.filter((entry: { action: string; details: string }) => entry.action === 'quotation.converted' && entry.details === `${quoteNumber} ${orderNumber}`)).toHaveLength(1);
      expect((await buyer.request.post('/api/v1/admin/orders/recover', { headers, data: submission })).status()).toBe(401);
      expect((await staff.request.post('/api/v1/admin/orders/recover', { headers, data: {
        ...submission, sourceQuote: { ...submission.sourceQuote, version: submission.sourceQuote.version + 1 },
      } })).status()).toBe(409);

      for (const token of ['', '0'.repeat(64)]) {
        expect((await buyer.request.post('/api/v1/tracking', { headers, data: { number: orderNumber, token } })).status()).toBe(404);
        expect((await staff.request.post('/api/v1/tracking', { headers, data: { number: orderNumber, token } })).status()).toBe(404);
      }
      if (outcome === 'unsent') {
        const token = await result.locator('code.token').innerText();
        await buyer.goto('/track');
        const tracking = buyer.locator('.tracking-wrap > form');
        await tracking.locator('input').first().fill(orderNumber);
        await tracking.getByRole('button', { name: /اكتب رمز التتبّع/ }).click();
        await tracking.locator('input').last().fill(token);
        await tracking.getByRole('button', { name: 'تتبّع الطلب' }).click();
        await expect(buyer.locator('.tracking-wrap section[aria-live] strong[dir=ltr]')).toHaveText(orderNumber);
      }
      // The original buyer's accepted-quotation capability completes handoff
      // without exposing or replacing the lost order tracking code.
      const linkedAccess = { number: orderNumber, token: '', sourceQuote: { number: quoteNumber, token: quoteToken } };
      const linkedResult = await buyer.request.post('/api/v1/tracking', { headers, data: linkedAccess });
      expect(linkedResult.ok()).toBe(true);
      expect(await linkedResult.json()).toMatchObject({ number: orderNumber });
      expect((await linkedResult.json()).token).toBeUndefined();
      expect((await staff.request.post('/api/v1/tracking', { headers, data: { ...linkedAccess, sourceQuote: { number: quoteNumber, token: '' } } })).status()).toBe(404);
      await buyer.goto('/track#quotes');
      await buyer.locator('[name=quoteNumber]').fill(quoteNumber);
      await buyer.locator('[name=quoteNumber]').locator('xpath=ancestor::form').getByRole('button', { name: 'راجع عرض السعر' }).click();
      expect(await buyer.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      await buyer.getByRole('button', { name: /متابعة الطلب المرتبط/ }).click();
      await expect(buyer.locator('.tracking-wrap section[aria-live] strong[dir=ltr]')).toHaveText(orderNumber);
      await staff.screenshot({ path: info.outputPath('conversion-recovered.png'), fullPage: true, mask: [result.locator('code.token')] });
      await openQuote(staff, quoteNumber);
      await expect(quote.getByRole('button', { name: /حوّل العرض/ })).toHaveCount(0);
      const linked = quote.getByRole('button', { name: /عرض الطلب المرتبط/ });
      await expect(linked).toContainText(orderNumber);
      await linked.press('Enter');
      await expect(staff.locator('.invoice h2')).toBeFocused();
      await expect(staff.locator('.invoice .next-step')).toContainText(quoteNumber);
      expect(await staff.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } finally {
      await staff.close();
    }
  });
}
