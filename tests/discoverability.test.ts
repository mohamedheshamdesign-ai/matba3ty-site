import {it,expect} from 'vitest';
import {demoConfig} from '../src/lib/seed';
import {publicCatalog} from '../src/lib/pricing';
import {publicPaths,productInfo,productData} from '../src/lib/discoverability';

it('keeps the sitemap limited to available content with complete translations',()=>{
  const shop=structuredClone(demoConfig);
  const product=shop.products[0];
  shop.products=[product];
  product.englishName='Example cards';
  const ar=`/products/${product.slug}`;
  expect(publicPaths(shop)).toContain(ar);
  expect(publicPaths(shop)).not.toContain(`/en${ar}`);
  product.englishDescription='Cards for fictional events';
  product.active=false;
  product.inquiries=true;
  const paths=publicPaths(shop);
  expect(paths).toContain(`/en${ar}`);
  expect(paths).toContain(`/categories/${product.categoryId}`);
  expect(new Set(paths).size).toBe(paths.length);
  expect(paths.join(' ')).not.toMatch(/\/admin|\/cart|\/track|\/api|\?q=|\/quote\?/);
  product.inquiries=false;
  expect(publicPaths(shop).join(' ')).not.toMatch(/\/products\/|\/categories\//);
});

it('uses reciprocal product URLs and escapes markup without asserting a price',()=>{
  const item=publicCatalog(demoConfig).products[0];
  item.englishName='Sample';item.englishDescription='Test only';
  const ar=productInfo(item,item.description),en=productInfo(item,item.englishDescription,true);
  expect(ar.alternates?.languages).toEqual(en.alternates?.languages);
  expect(ar.alternates?.canonical).not.toBe(en.alternates?.canonical);
  const json=productData(item,'Example </script> sample').__html;
  expect(json).not.toContain('<');
  const [data,breadcrumb]=JSON.parse(json)['@graph'];
  expect(data.description).toBe('Example </script> sample');
  // Demo cards carry no priced default line, so no offer is invented:
  // the anchor price derives from product data only (one source).
  expect(data.offers).toBeUndefined();
  const priced={...item,startingPrice:'200',startingPriceUnit:'100 قطعة'};
  const pricedData=JSON.parse(productData(priced,'x').__html)['@graph'][0];
  expect(pricedData.offers).toMatchObject({price:200,priceCurrency:'EGP',
    eligibleQuantity:{minValue:100,maxValue:100}});
  expect(breadcrumb.itemListElement[1].item).toBe(data.url);
});
