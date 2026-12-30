import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GuidePicture } from "@/components/guide-picture";
import { StoreFrame } from "@/components/v2/storefront";
import { pageInfo, previewOnly, site, structured } from "@/lib/discoverability";
import { findGuide, guidePath, GUIDES_UPDATED } from "@/lib/guides";
import { shellCatalog } from "@/lib/listing";
import { publicCatalogForState } from "@/lib/pricing";
import { readState } from "@/lib/storage";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const guide = findGuide((await params).slug);
  if (!guide) return { title: "الصفحة مش موجودة", robots: { index: false } };
  return {
    ...pageInfo(guidePath(guide.slug), guide.title, guide.description),
    robots: previewOnly ? { index: false } : undefined,
  };
}

export default async function GuidePage({ params }: Props) {
  const guide = findGuide((await params).slug);
  if (!guide) notFound();
  const catalog = publicCatalogForState(await readState());
  const open = [...catalog.products, ...catalog.inquiries];
  const products = guide.products.flatMap((id) => open.find((product) => product.id === id) ?? []);
  const url = new URL(guidePath(guide.slug), site).href;
  const shop = { "@type": "Organization", "@id": `${site.origin}/#organization`, name: "مطبعتي", url: site.origin };
  return (
    <StoreFrame catalog={shellCatalog(catalog)}>
      <script type="application/ld+json" dangerouslySetInnerHTML={structured({
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "Article", headline: guide.title, description: guide.description, abstract: guide.answer,
            url, mainEntityOfPage: url, inLanguage: "ar-EG", dateModified: GUIDES_UPDATED,
            image: `${site.origin}/opengraph-image`, author: shop, publisher: shop,
          },
          {
            "@type": "FAQPage",
            mainEntity: [{ "@type": "Question", name: guide.question, acceptedAnswer: { "@type": "Answer", text: guide.answer } }],
          },
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "الدليل", item: new URL("/guide", site).href },
              { "@type": "ListItem", position: 2, name: guide.question, item: url },
            ],
          },
        ],
      })} />
      <article className="reading stack guide-page">
        <Link className="text-link" href="/guide">الدليل</Link>
        <h1 className="page-title">{guide.question}</h1>
        <p className="guide-answer">{guide.answer}</p>
        <GuidePicture slug={guide.slug} />
        {guide.table && (
          <table>
            <thead><tr>{guide.table.head.map((cell, i) => <th key={i} scope="col">{cell || <span className="sr-only">المقارنة</span>}</th>)}</tr></thead>
            <tbody>
              {guide.table.rows.map((row) => (
                <tr key={row[0]}><th scope="row">{row[0]}</th>{row.slice(1).map((cell, i) => <td key={i}>{cell}</td>)}</tr>
              ))}
            </tbody>
          </table>
        )}
        {guide.sections.map((section) => (
          <section key={section.heading}>
            <h2>{section.heading}</h2>
            {section.text.map((text) => <p key={text}>{text}</p>)}
          </section>
        ))}
        {products.length > 0 && (
          <nav aria-label="منتجات مناسبة">
            <h2>شوف السعر واختار</h2>
            <p className="guide-links">
              {products.map((product) => (
                <Link key={product.id} className="button secondary" href={`/products/${product.slug}`}>{product.name}</Link>
              ))}
            </p>
          </nav>
        )}
        <nav aria-label="أسئلة تانية">
          <h2>أسئلة تانية</h2>
          <ul>
            {guide.related.flatMap((slug) => findGuide(slug) ?? []).map((item) => (
              <li key={item.slug}><Link className="text-link" href={guidePath(item.slug)}>{item.question}</Link></li>
            ))}
          </ul>
        </nav>
      </article>
    </StoreFrame>
  );
}
