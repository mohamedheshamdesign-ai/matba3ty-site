import Link from "next/link";
import { StoreFrame } from "@/components/v2/storefront";
import { publicCatalogForState } from "@/lib/pricing";
import { shellCatalog } from "@/lib/listing";
import { readState } from "@/lib/storage";
export const dynamic = "force-dynamic";
import {pageInfo} from '@/lib/discoverability';
export const metadata = pageInfo('/about','عن مطبعتي','اتعرّف على مطبعتي في مصر وطريقة اختيار المطبوعات وطلب التسعير ومراجعة التصميم.');
export default async function About() {
  const catalog = shellCatalog(publicCatalogForState(await readState()));
  return (
    <StoreFrame catalog={catalog}>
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
          <Link className="button" href="/#products">
            تصفّح المطبوعات
          </Link>
        </div>
      </article>
    </StoreFrame>
  );
}
