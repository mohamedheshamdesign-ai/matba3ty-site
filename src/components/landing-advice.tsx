import Link from "next/link";
import { findGuide, guidePath } from "@/lib/guides";
import type { Landing, PriceRange, StartPrice } from "@/lib/landing-pages";

const pounds = (value: number) => `${value.toLocaleString("en-EG")} جنيه`;

/** A price always says what it buys. */
const Start = ({ of }: { of: StartPrice }) => <>{of.name} <strong>{pounds(of.price)}</strong> ({of.amount})</>;

/** How to choose, above the products where it helps before the first press. */
export function LandingTips({ landing, intro = true }: { landing: Landing; intro?: boolean }) {
  return (
    <section className="landing-tips" aria-labelledby="tips-title">
      <h2 id="tips-title">{landing.heading}</h2>
      {intro && <p>{landing.intro}</p>}
      <dl>
        {landing.choose.map((point) => <div key={point.title}><dt>{point.title}</dt><dd>{point.text}</dd></div>)}
      </dl>
    </section>
  );
}

/** The advice under a list of products: plain text, so it costs the page
 * nothing and search engines read exactly what the visitor reads. */
export function LandingAdvice({ landing, range, tipsAbove = false }: { landing: Landing; range?: PriceRange; tipsAbove?: boolean }) {
  return (
    <section className="landing-advice" aria-labelledby={tipsAbove ? "advice-questions" : "advice-title"}>
      {!tipsAbove && <>
        <h2 id="advice-title">{landing.heading}</h2>
        <p>{landing.intro}</p>
        <dl>
          {landing.choose.map((point) => <div key={point.title}><dt>{point.title}</dt><dd>{point.text}</dd></div>)}
        </dl>
      </>}
      {range && (
        <p className="landing-price">
          {range.high ? "أسعار بداية مؤكدة: " : "سعر بداية مؤكد: "}
          <Start of={range.low} />{range.high && <>، و<Start of={range.high} /></>}.
          {" "}السعر بيتغيّر حسب الكمية والاختيارات.
        </p>
      )}
      <h2 id="advice-questions">أسئلة بتتسأل</h2>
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
