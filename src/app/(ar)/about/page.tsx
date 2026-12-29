import Link from "next/link";
import { StoreFrame } from "@/components/v2/storefront";
import { OurWork } from "@/components/v2/trust";
import { publicCatalogForState } from "@/lib/pricing";
import { shellCatalog } from "@/lib/listing";
import { proofFor } from "@/lib/proof";
import { readState } from "@/lib/storage";
export const dynamic = "force-dynamic";
import {pageData,pageInfo} from '@/lib/discoverability';
const about = 'مطبعتي مطبعة أونلاين في مصر: اختار المطبوعات والمواصفات من الموقع، وراجع التصميم معانا، والسعر والتنفيذ بيتأكدوا على واتساب قبل ما نبدأ.';
export const metadata = pageInfo('/about','إحنا مين وإزاي بنطبع طلبك',about);
export default async function About() {
  const full = publicCatalogForState(await readState());
  const catalog = shellCatalog(full);
  return (
    <StoreFrame catalog={catalog}>
      <script type="application/ld+json" dangerouslySetInnerHTML={pageData('AboutPage','/about','عن مطبعتي',about)} />
      <article className="panel reading stack">
        <h1 className="page-title">عن {catalog.settings.shopName}</h1>
        <p className="whitespace">
          {catalog.settings.about || catalog.settings.description}
        </p>
        <p>في مطبعتي تقدر تختار مطبوعات لشغلك في مصر وتراجع المواصفات قبل التنفيذ. المنتجات إما بسعر جاهز حسب اختيارك، أو بسعر بعد مراجعة التفاصيل لو المقاس أو الخامة محتاجين مراجعة — ابعت تفاصيل الشغل حتى لو التصميم لسه مش جاهز.</p>
        <h2>بعد ما تطلب</h2>
        <p>احفظ رقم الطلب ورمز التتبّع. راجع نسخة الطباعة، واطلب التعديل لو فيه حاجة محتاجة تتغيّر قبل الاعتماد. اتأكد من موعد التسليم مع الفريق خصوصًا لو عندك فعالية.</p>
        <Link className="text-link" href="/policies">الشحن وسياسة الطلبات</Link>
        <Link className="text-link" href="/guide">
          إزاي تجهّز تصميمك للطباعة؟
        </Link>
        <div className="row">
          <Link className="button" href="/products">
            تصفّح المطبوعات
          </Link>
        </div>
      </article>
      <OurWork proof={proofFor(full)} />
    </StoreFrame>
  );
}
