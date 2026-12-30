import {cache} from 'react';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {readFreshState} from '@/lib/storage';
import {publicCatalogForState} from '@/lib/pricing';
import {whatsappUrl} from '@/lib/whatsapp-order';
import {shellCatalog} from '@/lib/listing';
import {quantityOptions,startingPriceInfo} from '@/lib/discovery';
import {englishSize} from '@/lib/size-text';
import {productData,productInfo,translated} from '@/lib/discoverability';
import {Artwork,StoreFrame} from '@/components/v2/storefront';
import {WhatsAppLeadLink} from '@/components/whatsapp-lead-link';

// On-demand ISR, same as the Arabic product page: nothing prerenders at
// build time, pages refresh at most every 60s after first generation.
export const revalidate=60;
export const dynamicParams=true;
export function generateStaticParams(){return [];}
type Props={params:Promise<{slug:string}>};
const load=cache(async(slug:string)=>{
  const catalog=publicCatalogForState(await readFreshState());
  const direct = catalog.products.find(p=>p.slug===slug);
  const product=direct || catalog.inquiries.find(p=>p.slug===slug);
  if(!product || !translated(product))notFound();
  return {catalog,product,direct:catalog.checkoutOpen && direct,priced:product.saleMode!=='quote'};
});
export async function generateMetadata({params}:Props){
  const {product}=await load((await params).slug);
  return productInfo(product,product.englishDescription!,true);
}
export default async function EnglishProduct({params}:Props){
  const {catalog,product,direct,priced}=await load((await params).slug);
  const path=`/products/${product.slug}`;
  // The same starting price and quantities the Arabic page shows.
  const start=startingPriceInfo(product);
  const quantities=quantityOptions(product);
  const related=[...catalog.products,...catalog.inquiries]
    .filter(item=>item.id!==product.id && item.categoryId===product.categoryId && translated(item)).slice(0,6);
  return <StoreFrame catalog={shellCatalog(catalog)} locale="en">
    <article lang="en" dir="ltr" className="panel reading stack english-product">
      <script type="application/ld+json" dangerouslySetInnerHTML={productData(product,product.englishDescription!,true,undefined,catalog.settings.pricesVerified)}/>
      <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/en">Print ordering</Link> / {product.englishName}</nav>
      <h1 className="page-title">{product.englishName}</h1>
      {product.image && <Artwork size="main" priority focus={product.imageFocus} image={product.image} alt={product.englishName}/>}
      <p className="whitespace">{product.englishDescription}</p>
      {(start?.quantity || quantities.length>1 || product.pricedSize) && <ul>
        {start?.quantity && <li>From EGP {start.price} for {start.quantity} {start.quantity===1?'piece':'pieces'}, before shipping. The final price is confirmed on WhatsApp.</li>}
        {quantities.length>1 && <li>Quantities: {quantities.join(', ')} pieces.</li>}
        {product.pricedSize && <li>Size: {englishSize(product.pricedSize)}.</li>}
        {product.sizeUnconfirmed && <li>Size: we confirm it with you before printing.</li>}
      </ul>}
      {direct && !direct.listed && <p>Available quantities: {direct.quantities.join(', ')} pieces. Sides: {direct.sides.map(side => side === 2 ? 'double-sided' : 'single-sided').join(' or ')}.</p>}
      {catalog.requestsOpen && <p>{priced?'Check the current price in Egyptian pounds for your selection. Review shipping before confirming.':'Tell us the quantity and intended use for a written quote. You can send the brief without artwork.'} Ordering is completed in Arabic and confirmed on WhatsApp — there is no online payment and no cash on delivery.</p>}
      <div className="row">{catalog.requestsOpen ? <Link href={priced?path:`/quote?product=${product.id}`} className="button">{priced?'Choose options and check price (Arabic)':'Request a quote (Arabic form)'}</Link> : catalog.settings.whatsapp
          ? <WhatsAppLeadLink className="button whatsapp" href={whatsappUrl(catalog.settings.whatsapp, `Hello Matba3ty, I would like to order ${product.englishName}.`)} lead={{ origin: "product", productId: product.id, productName: product.name }}>Order on WhatsApp</WhatsAppLeadLink>
          : <Link className="button" href="/contact">Contact the print shop</Link>}
        <Link href={path} lang="ar" dir="rtl" className="text-link">المنتج بالعربي</Link></div>
      {related.length>0 && <section><h2>Related products</h2><ul>
        {related.map(item=><li key={item.id}><Link className="text-link" href={`/en/products/${item.slug}`}>{item.englishName}</Link></li>)}
      </ul></section>}
      <Link className="text-link" href="/en/guide">How to prepare your artwork file</Link>
    </article>
  </StoreFrame>;
}
