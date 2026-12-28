import Link from 'next/link';
import {Artwork,StoreFrame} from './v2/storefront';
import type {PublicCatalog} from '@/lib/pricing';
import type {guideSamples} from '@/lib/listing';
import {structured,translated} from '@/lib/discoverability';
import {guidePath,guides} from '@/lib/guides';
import {ProductVideo} from './product-video';
import { SHOW_BUNDLED_MOTION } from '@/lib/product-video';

const answers = [
  ['إيه الورق المناسب للكارت؟','لو الكارت هيتكتب عليه، اسأل عن خامة تقبل الكتابة وجرّب القلم على عيّنة. لو فيه صورة كبيرة، قارن انعكاس الضوء على العيّنة قبل ما تختار التشطيب.',
    'Which stock works for a business card?','For appointment cards, try your pen on a sample of the finished surface. If a photograph fills the card, compare glare under the lighting where people will read it.'],
  ['يعني إيه 300 جرام؟','الجراماج هو وزن متر مربع من الورق. ورقتين وزن كل واحدة 300 جم/م² ممكن يختلفوا في السُمك والصلابة حسب الخامة. قارن عيّنتين بنفس المقاس.',
    'What does 300 GSM mean?','A square metre of this stock weighs 300 grams. Two stocks with the same weight can differ in thickness and stiffness. Compare samples cut to the same size.'],
  ['أختار سلوفان مط ولا لامع؟','المط بيقلّل الانعكاس، واللامع بيعكس ضوء أكتر. راجع التشطيبات المتاحة للمنتج، واسأل عن توافقها مع الطي والكتابة لو محتاجهم.',
    'Matte or gloss lamination?','Matte reduces glare. Gloss reflects more light. Check the finishes listed for your product and ask about folding or writing before choosing a film.'],
  ['أختار مقاس وكمية الفلاير إزاي؟','اطبع تجربة بالحجم الفعلي. لو العنوان ورقم التواصل مش واضحين، قلّل الكلام أو كبّر المقاس. احسب عدد نقاط التوزيع × النسخ لكل نقطة. مثلًا 5 أماكن × 50 نسخة = 250 فلاير. قارن بالكميات المتاحة.',
    'How big a flyer and how many copies?','Print a sample at actual size. If the headline or phone number is hard to read, cut copy or increase the size. Five locations taking 50 copies each need 250 flyers. Compare your count with the listed runs.'],
  ['إمتى أطلب عرض سعر؟','لو محتاج مقاس خاص أو تغليف، ابعت الاستخدام والكمية والأبعاد بعد التجميع. للعلب وضّح وزن المحتوى وطريقة الغلق. الفريق يراجع الخامة والتكلفة وموعد التسليم. قبول العرض لوحده ما بيسجّلش طلب؛ تأكيد الطلب بيتم مع خدمة العملاء على واتساب ومفيش دفع أونلاين.',
    'When should I ask for a quote?','For custom sizes or packaging, send the intended use, quantity and assembled dimensions. For boxes, add the contents’ weight and closure. Staff check materials, cost and timing. Accepting a quote alone creates no order or charge.'],
  ['إزاي أعرف التكلفة؟','للمنتجات المُسعّرة، اختار الخامة والمقاس والأوجه والكمية أو الباقة. هيظهر إجمالي الطباعة قبل الشحن، والشحن والسعر النهائي بيتأكدوا على واتساب قبل التنفيذ. لو عندك موعد ثابت، اتأكد من ميعاد التسليم مع الفريق الأول.',
    'How much will my print run cost?','Select the listed stock, size, sides and quantity or a pack. You will see the print total before shipping; shipping and the final price are confirmed on WhatsApp before production. Check a fixed deadline with the team first.'],
] as const;
const artwork = [
  ['ليه مقاس الملف أكبر من مقاس القص؟','زيادة القص هي امتداد الخلفية برّه المقاس النهائي عشان ما يظهرش طرف أبيض بعد القص. لو الكارت 90 × 50 مم والمطلوب 3 مم من كل ناحية، المساحة بالزيادة 96 × 56 مم. راجع أبعاد القص في الملف قبل ما تغيّر حجمه. اتأكد من الزيادة ومسافة الأمان مع المطبعة حسب المنتج.',
    'Why is my PDF larger than the finished piece?','Bleed extends the background past the cut to avoid white edges. A 90 × 50 mm card with 3 mm requested on each edge covers 96 × 56 mm. Check the trim box before resizing. Confirm the bleed and safe area for the job.'],
  ['أرفع التصميم بأي صيغة؟','يفضّل ملف PDF بخطوط مضمّنة وصفحة لكل وجه بالترتيب. بنقبل كمان PNG وJPG وPSD وملفات AI المتوافقة مع PDF أو PostScript. الحد الأقصى 20 ميجابايت للملف. اتأكد من جودة الصور بالحجم الفعلي واسأل عن إعدادات اللون قبل التصدير.',
    'Which file should I upload?','Use a PDF with embedded fonts and one page per side in print order. PNG, JPG, PSD and PDF or PostScript compatible AI designs are also supported, up to 20 MiB per file. Check image quality at final size and confirm colour settings before export.'],
  ['لو الضهر غلط أعمل إيه؟','صحّح الصفحة التانية وراجع الوجهين والكمية قبل ما تبعت. لو طلبك اتسجل من الموقع برقم طلب، تقدر تطلب تعديل النسخة من صفحة التتبّع قبل اعتمادها؛ ولو طلبت على واتساب، التعديل بيتم على واتساب قبل التنفيذ. ألوان الشاشة ممكن تختلف عن الطباعة.',
    'What if the back is wrong?','Before adding to the cart, correct page two, replace the complete file and check both sides and quantity again. After ordering, request a revision in tracking before approving the latest proof. Screen and print colours can differ.'],
  ['ينفع أكرّر الطلب؟','لو طلبك السابق اتسجل من الموقع برقم طلب، افتح التتبّع واختاره وراجع الملف والمواصفات والسعر الحالي. ولو طلبت على واتساب، ابعتلنا من نفس الرقم وهنراجع معاك تكرار نفس الطلب بسعر اليوم قبل التنفيذ.',
    'Can I reorder?','Open the previous job in tracking. If repeat ordering is available, check the file, specifications, current price and shipping. Approve the new proof even when the artwork is unchanged.'],
] as const;
/** The header link «إزاي تطلب؟» lands here, so ordering comes before paper. */
const orderSteps = [
  ['اختار المنتج','من «المطبوعات»، أو اكتب اسمه في البحث.'],
  ['حدّد الشكل والكمية','السعر بيتغيّر قدامك. ولو معندكش تصميم، اختار «محتاج مساعدة في التصميم».'],
  ['دوس «أكد على واتساب»','هتلاقي رسالة جاهزة بتفاصيل طلبك. ابعتها زي ما هي.'],
  ['نأكد معاك','بنراجع معاك السعر النهائي والتنفيذ قبل ما نبدأ.'],
] as const;
const pausedCatalogAr = [
  'لا توجد خامات معروضة حالياً. اسأل المطبعة عن عينة قبل الاختيار.',
  'وزن الخامات غير معروض حالياً لهذه المنتجات.',
  'لا توجد خيارات تشطيب معروضة حالياً.',
  'مقاسات المنتجات والكميات المتاحة غير معروضة حالياً.',
  'ابعت مواصفاتك على واتساب وهنأكد السعر والتنفيذ معاك.',
  'الأسعار والشحن والحد الأدنى للطلب غير معروضة حالياً.',
];
const pausedCatalogEn = [
  'No stock is currently listed. Ask the print shop to confirm a sample before choosing.',
  'Material weight is not currently listed for these products.',
  'No finishing options are currently listed.',
  'Product sizes and available quantities are not currently listed.',
  'Send your specifications on WhatsApp and we will confirm price and production with you.',
  'Prices, shipping and order minimums are not currently listed.',
];
const pausedArtworkAr = [
  'استقبال رفع الملفات متوقف حالياً. لا ترفع ملفاً إلى أن تتأكد من تفاصيل المنتج.',
  'المقاس والزيادة الآمنة وإعداد اللون تتحدد بعد تأكيد المنتج. احتفظ بملفك الأصلي.',
  'يمكنك مراجعة المعاينات الموجودة للطلبات السابقة من صفحة التتبّع.',
  'إعادة الطلب تنشئ طلب طباعة جديداً بسعر اليوم، ويُأكد على واتساب.',
];
const pausedArtworkEn = [
  'File uploads are currently paused. Keep your original file until the product details are confirmed.',
  'Dimensions, bleed and colour settings depend on the confirmed product. Keep your original working file.',
  'You can review existing proofs for previous requests in tracking.',
  'A reorder creates a new print request at today’s price, confirmed on WhatsApp.',
];

export function PrintGuide({catalog,samples,en=false}:{catalog:PublicCatalog;samples:ReturnType<typeof guideSamples>;en?:boolean}) {
  const index=en?2:0;
  const faq = [answers, artwork].flatMap((group, i) => group.map((row, rowIndex) => ({
    '@type': 'Question',
    name: row[index],
    acceptedAnswer: {
      '@type': 'Answer',
      text: catalog.requestsOpen ? row[index + 1] : `${row[index + 1]} ${(i === 0 ? (en ? pausedCatalogEn : pausedCatalogAr) : (en ? pausedArtworkEn : pausedArtworkAr))[rowIndex]}`,
    },
  })));
  return <StoreFrame catalog={catalog} locale={en ? "en" : "ar"}>
    <script type="application/ld+json" dangerouslySetInnerHTML={structured({'@context':'https://schema.org','@type':'FAQPage',inLanguage:en?'en-EG':'ar-EG',mainEntity:faq})} />
    <article dir={en?'ltr':'rtl'} lang={en?'en':'ar'} className="print-guide">
      <div className="row between"><h1 className="page-title">{en?'Paper, print and artwork guide':'إزاي تطلب وتجهّز تصميمك؟'}</h1>
        <Link className="text-link" href={en?'/guide':'/en/guide'} lang={en?'ar':'en'} dir={en?'rtl':'ltr'}>{en?'العربية':'English'}</Link></div>
      {!en && <section className="stack guide-order" aria-label="خطوات الطلب">
        <ol className="steps">
          {orderSteps.map(([title,text],i)=><li key={title}><b aria-hidden="true">{i+1}</b><p><strong>{title}</strong><br />{text}</p></li>)}
        </ol>
        <Link className="button" href="/products">اختار المنتج</Link>
      </section>}
      {!en && <nav aria-label="أسئلة قبل الطباعة">
        <h2>أسئلة بتتسأل قبل الطباعة</h2>
        <ul className="guide-questions">
          {guides.map(guide=><li key={guide.slug}><Link className="text-link" href={guidePath(guide.slug)}>{guide.question}</Link></li>)}
        </ul>
      </nav>}
      <nav className="row" aria-label={en?'Guide sections':'أقسام الدليل'}><a className="button secondary" href="#choose">{en?'Stock and quantities':'الخامة والكمية'}</a><a className="button secondary" href="#artwork">{en?'Before printing':'قبل الطباعة'}</a></nav>
      <div className="guide-columns">
        <div>
          {[answers,artwork].map((group,i)=><section key={i}>
            <h2 id={i?'artwork':'choose'} tabIndex={-1}>{i?(en?'Before printing':'قبل الطباعة'):(en?'Stock and quantities':'الخامة والكمية')}</h2>
            {i===1 && !en && catalog.settings.artworkNote && <p className="notice whitespace">{catalog.settings.artworkNote}</p>}
              {group.map((row, rowIndex)=>{
                const paused = i===0 ? (en?pausedCatalogEn:pausedCatalogAr) : (en?pausedArtworkEn:pausedArtworkAr);
                return <section key={row[2]}><h3>{row[index]}</h3><p>{row[index+1]}{!catalog.requestsOpen && <> <strong>{paused[rowIndex]}</strong></>}</p></section>;
              })}
             {i===0?(catalog.requestsOpen?<Link className="text-link" href="/quote">{en?'Request a quote in Arabic':'اطلب عرض سعر'}</Link>:<p className="notice" role="status">{en?'Order on WhatsApp and we will confirm price and production with you.':'اطلب على واتساب وهنأكد السعر والتنفيذ معاك.'}</p>):<Link className="text-link" href="/track">{en?'Review existing requests in Arabic':'راجع طلباتك السابقة'}</Link>}
          </section>)}
        </div>
         <aside className="stack"><h2>{en?'From the catalog':'عيّنات من القائمة'}</h2>{!catalog.requestsOpen && <p className="notice">{en?'Original catalog images are for browsing and are not confirmed production samples.':'صور القائمة الأصلية للتصفح وليست عيّنات إنتاج مؤكدة.'}</p>}{samples.map(p=><Link key={p.id} href={`${en&&translated(p)?'/en':''}/products/${p.slug}`}>
          <Artwork image={p.image} kind={p.artwork} eager={p===samples[0]} alt={en?'':p.imageAlt}/><strong>{en?`${p.englishName || (p.id.includes('cards')?'Business cards':'Flyers')}${translated(p)?'':' (Arabic)'}`:p.name}</strong>
        </Link>)}<Link className="text-link" href="/#products">{en?'Browse all products in Arabic':'شوف كل المطبوعات'}</Link></aside>
      </div>
      {!en && SHOW_BUNDLED_MOTION && <section aria-label="شرح بالفيديو">
        <h2>شرح سريع بالفيديو</h2>
        <div className="explainer-grid">
          <ProductVideo productName="إزاي تطلب" video={{src:'/shop/motion/explainer-how-to-order.mp4',poster:'/shop/motion/explainer-how-to-order-poster.webp',alt:'فيديو شرح: إزاي تطلب من مطبعتي في خطوات بسيطة'}} />
          <ProductVideo productName="تجهيز ملف الطباعة" video={{src:'/shop/motion/explainer-prepare-file.mp4',poster:'/shop/motion/explainer-prepare-file-poster.webp',alt:'فيديو شرح: إزاي تجهز ملفك للطباعة'}} />
          <ProductVideo productName="الفرق بين التشطيبات" video={{src:'/shop/motion/explainer-finishing.mp4',poster:'/shop/motion/explainer-finishing-poster.webp',alt:'فيديو شرح: الفرق بين المطفي واللامع والسوفت تاتش'}} />
        </div>
      </section>}
    </article>
  </StoreFrame>;
}
