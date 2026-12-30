import Link from "next/link";
import { findGuide, guidePath } from "@/lib/guides";
import type { Landing, PriceRange } from "@/lib/landing-pages";

const pounds = (value: number) => `${value.toLocaleString("en-EG")} جنيه`;

/** The advice under a list of products: plain text, so it costs the page
 * nothing and search engines read exactly what the visitor reads. */
export function LandingAdvice({ landing, range }: { landing: Landing; range?: PriceRange }) {
  return (
    <section className="landing-advice" aria-labelledby="advice-title">
      <h2 id="advice-title">{landing.heading}</h2>
      <p>{landing.intro}</p>
      <dl>
        {landing.choose.map((point) => <div key={point.title}><dt>{point.title}</dt><dd>{point.text}</dd></div>)}
      </dl>
      {range && (
        <p className="landing-price">
          {range.high
            ? <>أسعار البداية المعتمدة هنا من <strong>{pounds(range.low.price)}</strong> ({range.low.name}) لـ <strong>{pounds(range.high.price)}</strong> ({range.high.name}).</>
            : <>سعر البداية المعتمد: {range.low.name} <strong>{pounds(range.low.price)}</strong>{range.low.quantity ? ` لعدد ${range.low.quantity}` : ""}.</>}
          {" "}السعر بيتغيّر حسب الكمية والاختيارات.
        </p>
      )}
      <h2>أسئلة بتتسأل</h2>
      <div className="faq-list">
        {landing.faqs.map((item) => <details key={item.question}><summary>{item.question}</summary><p className="muted">{item.answer}</p></details>)}
      </div>
      <nav aria-label="اقرا أكتر">
        <h2>اقرا أكتر</h2>
        <ul>
          {landing.guides.flatMap((slug) => findGuide(slug) ?? []).map((guide) => (
            <li key={guide.slug}><Link className="text-link" href={guidePath(guide.slug)}>{guide.question}</Link></li>
          ))}
        </ul>
      </nav>
    </section>
  );
}
