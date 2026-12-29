import { plainDigits } from "@/lib/display-text";
import { resolvedChoices } from "./options";
import type { ProductDetails } from "@/lib/schema";

type DetailedProduct = {
  name: string;
  details?: ProductDetails;
  customerChoices?: unknown;
  /** Finished size behind an automatic price, e.g. «A5 (14.8 × 21 سم)». */
  pricedSize?: string;
};

/**
 * Rich per-product detail sections below the order area: about, specs
 * (derived live from the assigned choice groups so they always match the
 * real options, plus an optional owner note), what's included, design
 * requirements, and FAQs. Empty owner fields hide their section.
 */
export function ProductDetailsSection({ product }: { product: DetailedProduct }) {
  const details = product.details;
  const groups = resolvedChoices(product);
  const about = plainDigits(details?.about);
  const specsNote = plainDigits(details?.specs);
  const included = plainDigits(details?.included);
  const design = plainDigits(details?.designRequirements);
  const faqs = (details?.faqs ?? []).filter(
    (faq) => faq.question.trim() && faq.answer.trim(),
  );
  if (!about && !groups.length && !specsNote && !included && !design && !faqs.length)
    return null;
  return (
    <section className="product-details" aria-label={`تفاصيل ${product.name}`}>
      {about && (
        <div className="product-details-block">
          <h2>عن {product.name}</h2>
          {about.split(/\n+/).map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
        </div>
      )}
      {(groups.length > 0 || specsNote) && (
        <details className="product-details-block product-specs-details">
          <summary><h2>المواصفات والاختيارات</h2></summary>
          {groups.length > 0 && (
            <dl className="product-specs">
              {product.pricedSize && <div><dt>المقاس</dt><dd>{product.pricedSize}</dd></div>}
              {groups.map((group) => (
                <div key={group.groupId}>
                  <dt>{group.name}</dt>
                  <dd>
                    {group.values
                      .map((value) =>
                        value.hint ? `${value.label} (${value.hint})` : value.label,
                      )
                      .join("، ")}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {specsNote &&
            specsNote.split(/\n+/).map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
        </details>
      )}
      {included && (
        <div className="product-details-block">
          <h2>إيه اللي هيوصلك</h2>
          {included.split(/\n+/).map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
        </div>
      )}
      {design && (
        <details className="product-details-block product-specs-details">
          <summary><h2>عندك تصميم جاهز؟ جهّز الملف كده</h2></summary>
          {design.split(/\n+/).map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
        </details>
      )}
      {faqs.length > 0 && (
        <div className="product-details-block">
          <h2>أسئلة شائعة عن {product.name}</h2>
          {faqs.map((faq, index) => (
            <details key={index} className="product-faq">
              <summary>{faq.question}</summary>
              <p>{plainDigits(faq.answer)}</p>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
