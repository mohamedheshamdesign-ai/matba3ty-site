import Link from "next/link";
import { StoreFrame } from "@/components/store";
import { readState } from "@/lib/storage";
import { publicCatalog } from "@/lib/pricing";
export const dynamic = "force-dynamic";
import {pageInfo} from '@/lib/discoverability';
import {translated} from '@/lib/discoverability';
export const metadata = pageInfo('/en','Print ordering in Egypt','Choose a print product, request a custom quote and prepare artwork for proof approval. Prices are in Egyptian pounds.',true);
export default async function EnglishGuide() {
  const catalog = publicCatalog((await readState()).config);
  return (
    <StoreFrame catalog={catalog}>
      <article lang="en" dir="ltr" className="panel reading stack">
        <h1 className="page-title">{catalog.settings.home?.englishHeading || "Ordering print in Egypt"}</h1>
        {catalog.settings.home?.announce && catalog.settings.home.announcementEn && <p>{catalog.settings.home.announcementEn}</p>}
        {catalog.demo && (
          <p className="notice">Demo store. Use fictional details only.</p>
        )}
        <p>
          Browse by product or search in English. The product controls and
          checkout are in Arabic. All amounts are in Egyptian pounds.
        </p>
        <div className="row">
          <Link className="button" href="/?q=flyer#products">
            Find flyers
          </Link>
          <Link
            className="button secondary"
            href="/?q=business%20card#products"
          >
            Business cards
          </Link>
        </div>
        {[...catalog.products,...catalog.inquiries].filter(translated).map(item=><Link key={item.id} href={`/en/products/${item.slug}`} className="text-link">{item.englishName}</Link>)}
        <h2>Choose a route</h2>
        <p>
          For a priced product, select size, paper, sides and quantity. Review
          delivery and the {catalog.prelaunch ? "estimated total before sending a request for owner review" : "final total before confirming"}. For custom work, send
          your brief with quantity, optional dimensions in millimetres and a
          mobile number. You can include multiple items. Accepting a quote lets
          the team follow up about production and payment.
        </p>
        <Link className="text-link" href="/quote">
          Request a quote
        </Link>
        <h2>Prepare your artwork</h2>
        <Link className="text-link" href="/en/guide">Compare paper, finishes and artwork sizes</Link>
        <p>
          Use one PDF for both sides. Confirm the bleed and safe area for your job.
          Embed fonts. Check the proof before
          {catalog.prelaunch ? "requesting changes. Production approval is unavailable during pre-launch" : "approving production"}. Uploads support PDF, AI, PSD, PNG and JPG up to
          20 MiB each.
        </p>
        <h2>After submitting</h2>
        <p>
          Save the reference and private code. Use them on a different device to
          check your quote, review a proof or {catalog.prelaunch ? "add the same files to a cart for a fresh estimate. Requests require owner confirmation and start no production, payment or shipping" : "repeat an order at today’s price"}.
        </p>
        <Link className="text-link" href="/track">
          Track orders and quotes
        </Link>
        {catalog.settings.home?.faq.map((item,i)=>item.questionEn && item.answerEn && <section key={i}><h2>{item.questionEn}</h2><p>{item.answerEn}</p></section>)}
      </article>
    </StoreFrame>
  );
}
