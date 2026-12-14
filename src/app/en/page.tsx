import Link from "next/link";
import { StoreFrame } from "@/components/store";
import { readState } from "@/lib/storage";
import { publicCatalog } from "@/lib/pricing";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Print ordering in Egypt | Matba3ty",
  description:
    "Choose a print product, request a custom quote and prepare artwork for proof approval. Prices are in Egyptian pounds.",
  alternates: { canonical: "/en" },
};
export default async function EnglishGuide() {
  const catalog = publicCatalog((await readState()).config);
  return (
    <StoreFrame catalog={catalog}>
      <article lang="en" dir="ltr" className="panel reading stack">
        <h1 className="page-title">Ordering print in Egypt</h1>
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
        <h2>Choose a route</h2>
        <p>
          For a priced product, select size, paper, sides and quantity. Review
          delivery and the final total before confirming. For custom work, send
          your brief with quantity, optional dimensions in millimetres and a
          mobile number. You can include multiple items. Accepting a quote lets
          the team follow up about production and payment.
        </p>
        <Link className="text-link" href="/quote">
          Request a quote
        </Link>
        <h2>Prepare your artwork</h2>
        <p>
          Use one PDF for both sides. Leave 3 mm of bleed around the trim and
          keep text at least 5 mm inside. Embed fonts. Check the proof before
          approving production. Uploads support PDF, AI, PSD, PNG and JPG up to
          20 MiB each.
        </p>
        <h2>After submitting</h2>
        <p>
          Save the reference and private code. Use them on a different device to
          check your quote, review a proof or repeat an order at today’s price.
        </p>
        <Link className="text-link" href="/track">
          Track orders and quotes
        </Link>
      </article>
    </StoreFrame>
  );
}
