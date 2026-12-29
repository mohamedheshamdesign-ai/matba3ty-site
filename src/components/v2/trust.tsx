import Image from "next/image";
import Link from "next/link";
import { Clock3, PackageCheck, RotateCcw, Wallet } from "lucide-react";
import type { PublicCatalog } from "@/lib/pricing";
import { approvedTime, trustAnswers } from "@/lib/trust";
import { isolateRanges } from "@/lib/display-text";
import { imagePath } from "@/lib/product-image";

/** One answer to «how do I pay and get it?», the same on every page. */
export function PayAndDeliver({ catalog, page }: {
  catalog: Pick<PublicCatalog, "settings" | "shipping">;
  /** The policies page has its own part about mistakes, and is the link. */
  page?: "policies";
}) {
  const { pay, deliver, reprint } = trustAnswers(catalog.settings, catalog.shipping.length);
  return (
    <section className="pay-deliver" aria-labelledby="pay-deliver-title">
      <h2 id="pay-deliver-title">إزاي هتدفع وهتستلم؟</h2>
      <dl>
        <div><dt><Wallet size={20} aria-hidden="true" /> الدفع</dt><dd className="whitespace">{pay}</dd></div>
        <div><dt><PackageCheck size={20} aria-hidden="true" /> الاستلام</dt><dd className="whitespace">{deliver}</dd></div>
        {!page && <div><dt><RotateCcw size={20} aria-hidden="true" /> لو فيه مشكلة</dt><dd className="whitespace">{reprint}</dd></div>}
      </dl>
      {!page && <Link className="text-link" href="/policies">تفاصيل الشحن والسياسات</Link>}
    </section>
  );
}

/** The approved printing time of one product, or nothing. */
export function LeadTime({ product, categories }: {
  product: Parameters<typeof approvedTime>[0];
  categories: PublicCatalog["categories"];
}) {
  const time = approvedTime(product, categories.find((item) => item.id === product.categoryId));
  return time ? (
    <p className="lead-time"><Clock3 size={18} aria-hidden="true" /> <span>التنفيذ: <strong>{isolateRanges(time)}</strong> من اعتماد التصميم</span></p>
  ) : null;
}

/** Real jobs and what customers said, in one small block. It is not on the
 * page at all until the owner has added them in the dashboard. */
export function OurWork({ proof: { work, reviews }, slug }: { proof: Pick<PublicCatalog, "work" | "reviews">; slug?: string }) {
  if (!work.length && !reviews.length) return null;
  return (
    <section className="our-work" aria-labelledby="our-work-title">
      <h2 id="our-work-title">{work.length ? "من شغلنا" : "آراء عملائنا"}</h2>
      {work.length > 0 && (
        <ul className="our-work-photos">
          {work.map((item) => (
            <li key={item.id}>
              <figure>
                <Image unoptimized src={`${imagePath(item.photo)}?w=400`} alt={`${item.name}، من شغل مطبعتي`} width={400} height={300} loading="lazy" />
                <figcaption>
                  {item.slug && item.slug !== slug ? <Link className="text-link" href={`/products/${item.slug}`}>{item.name}</Link> : <strong>{item.name}</strong>}
                  {item.note && <small>{item.note}</small>}
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      )}
      {reviews.length > 0 && (
        <ul className="our-work-reviews">
          {reviews.map((item) => (
            <li key={item.id}>
              <blockquote className="whitespace">{item.text}</blockquote>
              <p><strong>{item.name}</strong> <small>من {item.source}</small></p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
