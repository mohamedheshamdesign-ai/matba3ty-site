import { test, expect } from "@playwright/test";
import redirects from "../../redirects.json";
test('the phone menu releases the first shop action when keyboard focus leaves the header', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  const toggle = page.locator('.menu-button');
  await toggle.click();
  await expect(page.locator('#shop-menu a').first()).toBeFocused();
  await toggle.focus();
  await page.keyboard.press('Tab');
  // Every stop is visible, and leaving the header closes the menu.
  const visible = () => page.evaluate(() => {
    const el = document.activeElement!;
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.left + r.width/2, r.top + r.height/2));
  });
  const inHeader = () => page.evaluate(() => Boolean(document.activeElement?.closest('header')));
  for (let stop = 0; stop < 12 && await inHeader(); stop++) {
    expect(await visible()).toBe(true);
    await page.keyboard.press('Tab');
  }
  expect(await inHeader()).toBe(false);
  await expect(toggle).toHaveAttribute('aria-expanded','false');
  expect(await visible()).toBe(true);
});
test("legacy links reach their own destinations and product pages fit the screen", async ({
  request,
  page,
}, info) => {
  test.setTimeout(90000);
  for (const { source, destination } of redirects) {
    const redirected = await request.get(source, { maxRedirects: 0 });
    expect(redirected.status(), source).toBe(301);
    const target = new URL(redirected.headers().location, redirected.url());
    expect(target.pathname + target.search + target.hash).toBe(destination);
    expect((await request.get(destination)).status()).toBe(200);
  }
  await page.goto("/products/business-cards");
  await expect(page.locator(".price")).toBeVisible();
  await page.evaluate(()=>document.fonts.ready);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath(`product-${info.project.name}.png`),
    fullPage: true,
  });
});

test('discovery suggests a supported quantity and restores focus',async({page},info)=>{
  await page.goto('/');
  const search=page.locator('input[type=search]');
  await search.fill('كروت شخصية ٥٠٠');
  const card=page.locator('.catalog-search a[href="/products/business-cards?qty=500"]');
  await expect(card).toBeVisible();
  await search.press('ArrowDown');
  await expect(card).toBeFocused();
  await page.screenshot({path:info.outputPath('suggestions.png')});
  await card.press('Escape');
  await expect(search).toBeFocused();
  await expect(card).toHaveCount(0);
  await search.fill('business cards 500');
  await search.press('Enter');
  const result=page.locator('main a[href="/products/business-cards?qty=500"]').first();
  await expect(result).toBeVisible();
  await expect(page.locator('meta[name=robots]').first()).toHaveAttribute('content',/noindex/);
  await result.click();
  await expect(page.getByRole('button', { name: 'اختيار كمية 500', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('ملخص السعر والطلب')).toContainText('500');
});

test('guides link both languages and public product data avoids speculative offers',async({page,baseURL})=>{
  for(const path of ['/guide','/en/guide','/products/business-cards','/products/shop-printing-stickers']){
    await page.goto(path);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href',`${baseURL}${path}`);
    if(path.endsWith('guide')){
      for(const [lang,target] of [['ar-EG','/guide'],['en-EG','/en/guide']])await expect(page.locator(`link[hreflang="${lang}"]`)).toHaveAttribute('href',`${baseURL}${target}`);
      await expect(page.locator('article')).toHaveAttribute('dir',path.startsWith('/en')?'ltr':'rtl');
    }else{
      const data=JSON.parse(await page.locator('script[type="application/ld+json"]').innerText());
      expect(data['@graph'][0]).toMatchObject({'@type':'Product',name:await page.locator('h1').innerText()});
      // Only a price the owner approved may be published as an offer.
      const { offers } = data['@graph'][0];
      if (path.endsWith('stickers')) expect(offers).toBeUndefined();
      else if (offers) await expect(page.locator('.quantity-table')).toContainText(String(offers.price));
      expect(data['@graph'][1]['@type']).toBe('BreadcrumbList');
    }
  }
});
