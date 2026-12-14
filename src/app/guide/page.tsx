import { StoreFrame } from "@/components/store";
import { publicCatalog } from "@/lib/pricing";
import { readState } from "@/lib/storage";
export const dynamic = "force-dynamic";
export const metadata = { title: "تجهيز ملفات الطباعة" };
export default async function Guide() {
  const catalog = publicCatalog((await readState()).config);
  return (
    <StoreFrame catalog={catalog}>
      <article className="reading panel">
        <h1 className="page-title">ملف مظبوط. نتيجة أحلى.</h1>
        {catalog.settings.artworkNote && (
          <p className="whitespace">{catalog.settings.artworkNote}</p>
        )}
        <h2>قبل ما ترفع التصميم</h2>
        <ul>
          <li>
            جهّز التصميم بالمقاس الفعلي المختار، وسيب ٣ مم زيادة قص من كل ناحية.
          </li>
          <li>خلّي الكلام والشعار بعيد عن حواف القص ٥ مم على الأقل.</li>
          <li>استخدم صور بجودة ٣٠٠ نقطة في البوصة، وألوان CMYK.</li>
          <li>حوّل الخطوط لمسارات أو ضمّنها جوّه ملف PDF.</li>
          <li>لو الطباعة وش وضهر، ارفع الوجهين في ملف واحد.</li>
        </ul>
        <h2>الصيغ المقبولة</h2>
        <p>
          PDF وAI وPSD وPNG وJPG. بحد أقصى ٢٠ ميجا للملف. PDF هو الاختيار
          المفضّل. ملفات Illustrator لازم تكون محفوظة بتوافق PDF أو PostScript.
        </p>
        <h2>المراجعة قبل التنفيذ</h2>
        <p>
          بنراجع الملف قبل دخول الطباعة. لو فيه مشكلة في المقاس أو الجودة،
          هنتواصل معاك للمراجعة. ألوان الشاشة ممكن تختلف عن المطبوع.
        </p>
      </article>
    </StoreFrame>
  );
}
