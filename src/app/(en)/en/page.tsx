import Link from "next/link";
import { StoreFrame } from "@/components/v2/storefront";
import { readState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
import { shellCatalog } from "@/lib/listing";
export const dynamic = "force-dynamic";
import {pageData,pageInfo,translated} from '@/lib/discoverability';
import {categoryNamesEn} from '@/lib/categories';
const about='Business cards, flyers, stickers, packaging and banners printed in Egypt. Browse Matba3ty in English, then confirm price and production on WhatsApp.';
export const metadata = {...pageInfo('/en','Online printing in Egypt',about,true),alternates:{canonical:'/en',languages:{'ar-EG':'/','en-EG':'/en','x-default':'/'}}};
export default async function EnglishGuide() {
  const catalog = publicCatalogForState(await readState());
  const products = [...catalog.products, ...catalog.inquiries].filter(translated);
  const groups = [...catalog.categories.map((category) => category.id).filter((id) => categoryNamesEn[id]), ""]
    .map((id) => ({
      name: categoryNamesEn[id] ?? "More products",
      items: products.filter((item) => id ? item.categoryId === id : !categoryNamesEn[item.categoryId]),
    }))
    .filter((group) => group.items.length);
  return (
    <StoreFrame catalog={shellCatalog(catalog)} locale="en">
      <script type="application/ld+json" dangerouslySetInnerHTML={pageData("CollectionPage","/en","Online printing in Egypt",about,true,
        products.map((item) => ({ name: item.englishName!, path: `/en/products/${item.slug}` })))} />
      <article lang="en" dir="ltr" className="panel reading stack">
        <div className="row between">
          <h1 className="page-title">{catalog.settings.home?.englishHeading || "Ordering print in Egypt"}</h1>
          <Link className="text-link" href="/" lang="ar" dir="rtl">العربية</Link>
        </div>
        {catalog.settings.home?.announce && catalog.settings.home.announcementEn && <p className="notice">{catalog.settings.home.announcementEn}</p>}
        {catalog.demo && (
          <p className="notice">Demo store. Use fictional details only.</p>
        )}
        {!catalog.requestsOpen && <p className="notice" role="status">Order on WhatsApp and we will confirm the price and production with you there. You can also track an existing request.</p>}
        {catalog.requestsOpen && <><p>
          These English pages are a guide only. Browsing, product options,
          the cart and ordering are completed in Arabic, and every order is
          confirmed with the team on WhatsApp — there is no online payment
          and no cash on delivery. All amounts are in Egyptian pounds.
        </p>
        <div className="row">
          <Link className="button" href="/?q=flyer#products">
            Find flyers (Arabic)
          </Link>
          <Link
            className="button secondary"
            href="/?q=business%20card#products"
          >
            Business cards (Arabic)
          </Link>
        </div>
        </>}
        {groups.length > 0 && (
          <section className="english-groups">
            <h2>Products</h2>
            {groups.map((group) => (
              <details key={group.name}>
                <summary>{group.name} ({group.items.length})</summary>
                <ul>
                  {group.items.map((item) => (
                    <li key={item.id}><Link href={`/en/products/${item.slug}`} className="text-link">{item.englishName}</Link></li>
                  ))}
                </ul>
              </details>
            ))}
          </section>
        )}
        {catalog.requestsOpen && <><h2>How ordering works</h2><p>
          For a priced product, select size, paper, sides and quantity on
          the Arabic product page. You will see the print total before
          shipping; shipping and the final price are confirmed on WhatsApp
          before production. For custom work, send
          your brief with quantity, optional dimensions in centimetres and a
          mobile number. You can include multiple items. Accepting a quote lets
          the team follow up about production on WhatsApp. There is no online payment.
        </p>
        <Link className="text-link" href="/quote">
          Request a quote (Arabic form)
        </Link>
        </>}
        {catalog.requestsOpen ? <><h2>Prepare your artwork</h2>
        <Link className="text-link" href="/en/guide">Compare paper, finishes and artwork sizes</Link><p>
          Use one PDF for both sides. Confirm the bleed and safe area for your job.
          Embed fonts. Check the proof before{" "}
          {catalog.prelaunch ? "requesting changes" : "approving production"}. Uploads support PDF, AI, PSD, PNG and JPG up to
          20 MiB each.
        </p></> : <section className="stack" aria-labelledby="artwork-paused"><h2 id="artwork-paused">Artwork preparation</h2><p>File uploads are paused. Product dimensions, bleed, colour settings and accepted formats have not been confirmed. Keep your working file and check this guide after requests reopen.</p><Link className="text-link" href="/en/guide">Read the artwork guide</Link></section>}
        <h2>{catalog.requestsOpen ? "After submitting" : "Track an existing request"}</h2>
        <p>
          {catalog.requestsOpen ? <>Save the reference and private code. Use them on a different device to
          check your quote, review a proof or {catalog.prelaunch ? "add the same files to a cart for a fresh estimate. Orders are confirmed with customer service on WhatsApp; there is no online payment" : "repeat an order at today’s price"}.</> : "Use the tracking page to review requests you have already submitted, or order on WhatsApp."}
        </p>
        <Link className="text-link" href="/track">
          Track existing requests (Arabic)
        </Link>
        {catalog.settings.home?.faq.some(item=>item.questionEn && item.answerEn) && (
          <section>
            <h2>Frequently asked questions</h2>
            {catalog.settings.home.faq.map((item,i)=>item.questionEn && item.answerEn && <section key={i}><h3>{item.questionEn}</h3><p>{item.answerEn}</p></section>)}
          </section>
        )}
      </article>
    </StoreFrame>
  );
}
