# خطة الإكمال والإطلاق — Matba3ty

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
آخر تحديث: 2026-11-05
الفرع: `main` — آخر commit: `df68cb5`
حالة Git: كل العمل الجديد **غير مُودَع** محلياً، ولم يتم push.

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
> هذه خطة عمل وليست وعداً بمواعيد. البنود المعلّمة بـ«مطلوب من المالك» لا يمكن للكود حلها، والبنود المعلّمة بـ«بيئة نشر» تحتاج سيرفراً حقيقياً.

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
## 1. أين نقف الآن؟

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
المشروع **تطبيق متجر ولوحة إدارة عامل**، لكنه ليس جاهزاً للبيع الفعلي بعد. الجزء البرمجي الأساسي مكتمل ومُختبر آلياً (81 اختبار وحدة/تكامل + 23 فحص HTTP + 66 اختبار متصفح)، بما فيها لوحة التحكم وسير العمليات في المرحلة D وصقل الواجهة الأمامية في المرحلة E، وقاعدة البيانات مُهيأة ببذر آمن (منتجات «عرض سعر» بلا أسعار). الناقص أساساً:

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
1. بيانات المالك الحقيقية: أسعار، أرقام تواصل، سياسات.
2. بيئة نشر دائمة مع نسخ احتياطي مُختبر.
3. فحص بشري كامل لرحلة الطلب والرفع والإدارة.
4. تحسينات أمان تشغيلية (تضييق CSP عبر nonces، توكن CSRF صريح، فحص ملفات، rate limit موزّع، reverse proxy موثوق) عند الحاجة.

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
## 2. المراحل

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
### المرحلة 0 — تثبيت الأساس (مكتملة في هذه الجلسة)

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
| البند | الحالة | الدليل |
| --- | --- | --- |
| ترقيات قاعدة البيانات بإصدارات (`user_version`) | ✅ | `lib/db.ts` |
| معاملات متداخلة عبر savepoints | ✅ | `lib/db.ts` |
| منع تكرار أرقام الطلبات/العروض | ✅ | `lib/orders.ts`, `lib/quotes.ts` |
| Idempotency للطلب مع إرجاع طلب جديد الرمز عند التكرار | ✅ | `lib/orders.ts` |
| رفض تغيّر السعر بين السلة والطلب (`PRICE_CHANGED`) | ✅ | `lib/orders.ts` |
| منع إعادة فتح طلب منتهٍ/ملغي | ✅ | `lib/orders.ts` |
| تقليل كشف الحسابات عبر زمن الاستجابة | ✅ | `lib/auth.ts` |
| Rate limit لكل IP ولكل بريد | ✅ | `app/admin/login/actions.ts` |
| HSTS في الإنتاج فقط | ✅ | `next.config.ts` |
| قائمة بيضاء لخيارات العميل وحدودها | ✅ | `lib/pricing/service.ts` |
| واجهة إدارة بيانات التسعير | ✅ | `app/admin/(dashboard)/pricing/data/` |
| شحن موحّد بين السلة والدفع والطلب | ✅ | `lib/settings.ts`, `lib/orders.ts` |
| عرض تعليمات الدفع للعميل | ✅ | `app/(store)/checkout/page.tsx`, `app/(store)/order/[number]/page.tsx` |
| تعديل القواعد المنشورة لحساب مدير فقط | ✅ | `app/admin/(dashboard)/pricing/actions.ts` |
| فحص أقوى لبيانات التسعير ومنع الصفوف المكررة | ✅ | `lib/pricing-admin.ts`, `lib/pricing/service.ts` |
| رابط تجاوز المحتوى + صفحات خطأ/تحميل | ✅ | `app/(store)/layout.tsx`, `app/error.tsx`, `app/(store)/loading.tsx` |
| منع فهرسة لوحة الإدارة | ✅ | `app/admin/(dashboard)/layout.tsx` |
| تهيئة قاعدة البيانات بالبذر الآمن | ✅ | `npm run db:seed` — 10 تصنيفات و11 منتجاً، إعادة التشغيل تضيف 0 |
| أداة فحص قاعدة للقراءة فقط | ✅ | `scripts/inspect-db.ts`, `npm run db:inspect` |
| فصل الصلاحيات التجارية للتسعير | ✅ | `lib/product-pricing.ts`، مدير فقط يغيّر `pricing_mode`/القاعدة |
| إدارة التصنيفات | ✅ | `app/admin/(dashboard)/categories/`، حذف مدير فقط ومحمي |
| عدم إعلان تصنيفات فارغة | ✅ | الرئيسية/التذييل/الـsitemap تعرض التصنيفات ذات المنتجات المنشورة فقط |
| حالة فراغ واضحة للتصنيف | ✅ | `app/(store)/products/page.tsx` |
| أيقونة المنتج من تصنيفه | ✅ | `lib/catalog.ts` (`category_icon`)، `components/product-card.tsx` |
| CSP إنتاجي مبدئي + منع كاش الصفحات الحساسة | ✅ | `next.config.ts` |
| فحص Origin/Referer لمسارات `/api/*` المُغيّرة | ✅ | `lib/request-origin.ts` + `lib/api-origin-guard.ts` (قائمة صريحة + `TRUSTED_ORIGINS`) |
| التحقق من متغيرات البيئة عند بدء التشغيل | ✅ | `instrumentation.ts` + `lib/env-check.ts` (أخطاء/تحذيرات دون تسريب القيم) |
| نقطة صحة `/api/health` | ✅ | `lib/health.ts` + `app/api/health/route.ts` (200/503، `no-store`، بدون أسرار/مسارات) |
| نسخ احتياطي/استعادة متسقة مع WAL | ✅ | `lib/backup.ts` + `scripts/backup-db.ts`، مُختبرة على ملفات معزولة |
| قالب Nginx المرجعي | ✅ | `deploy/nginx.conf.example` (Host/`X-Forwarded-Host`/`X-Forwarded-Proto` مضبوطة، حد رفع كافٍ) |
| دليل نشر إنجليزي كامل | ✅ | `docs/DEPLOYMENT.md` |
| دورة حياة الطلب: انتقالات صارمة + تحديث ذرّي + no-op للتكرار | ✅ | `lib/orders.ts` (`canTransitionOrderStatus`, `updateOrderStatus`) |
| دورة حياة العرض: سجل من الإنشاء + انتقالات + مبلغ إلزامي | ✅ | `lib/quotes.ts` (`updateQuote`, `listQuoteHistory`) |
| فصل رسالة العميل عن الملاحظة الداخلية (migration v4) | ✅ | `lib/db.ts` (`internal_note`)، صفحات الإدارة/العميل |
| تحويل عرض إلى طلب ذرّي/idempotent مع لقطة ثابتة | ✅ | `lib/quotes.ts` (`convertQuoteToOrder`, `idempotency_key = quote:<id>`) |
| حماية ضغط مزدوج في واجهة الإدارة | ✅ | `components/admin-submit-button.tsx` + idempotency خادمي |
| اختبارات المرحلة C وحدات + متصفح | ✅ | `tests/phase-c-lifecycle.test.ts`, `tests/migration-v4.test.ts`, `tests/browser/lifecycle.spec.ts` |
| المرحلة E: صقل المتجر (تنقل `/quote`، صور/شارات المنتج، دفع آمن، واتساب، وصول/SEO) | ✅ | `components/site-header.tsx`, `product-card.tsx`, `product-configurator.tsx`, `app/(store)/checkout/page.tsx`, `lib/settings.ts`, `app/layout.tsx`, `tests/browser/storefront.spec.ts` |
| المرحلة F: أداء/SEO/جودة تقنية (هيدر خادم + جزيرة موبايل، `optimizePackageImports`، AVIF/WebP، BreadcrumbList، OG حقيقي) | ✅ | `components/site-header.tsx`, `components/mobile-menu.tsx`, `components/nav-items.ts`, `next.config.ts`, `app/layout.tsx`, `app/(store)/products/[slug]/page.tsx`, `components/product-card.tsx` — قياس JS ‏694,203 → 692,124 بايت؛ EXPLAIN QUERY PLAN مؤكد عدم الحاجة لفهارس جديدة |
| المرحلة G: موثوقية/CI/نسخ احتياطي/استعادة/صحة — CI workflow، أمان restore، logger، اختبارات | ✅ | `.github/workflows/ci.yml`, `lib/backup.ts`, `lib/logger.ts`, `tests/backup.test.ts`, `tests/logger.test.ts`, `docs/DEPLOYMENT.md` |
| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
### المرحلة 1 — بيانات المالك (مطلوبة من المالك — لا يكفي الكود)

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
**الهدف:** تحويل المنتجات من «عرض سعر» إلى تسعير مباشر موثوق.

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
- [ ] إدخال أرقام التواصل الحقيقية (هاتف/واتساب/بريد) من `/admin/settings`.
- [ ] نشر منتجات للتصنيفات السبعة الفارغة أو إبقاؤها مخفية (لا تُعلن تلقائياً بلا منتجات).
- [ ] تأكيد سياسة الشحن: هل هي «يُحدد بعد المراجعة» أم سعر ثابت/محافظات؟
- [ ] تأكيد سياسة الدفع: تحويل يدوي فقط حالياً. أي بوابة دفع تحتاج قراراً وتكاملاً منفصلاً.
- [ ] تأكيد سياسة العربون إن وجدت (لا توجد حالياً).
- [ ] إدخال الورق وأنواعه ومقاساته وأسعاره الحقيقية.
- [ ] إدخال الماكينات وقواعد الطباعة والزنكات.
- [ ] إدخال التشطيبات وأسعارها وحدودها الدنيا.
- [ ] إدخال جداول الأسعار إن كانت مستخدمة.
- [ ] إنشاء قاعدة تسعير لمنتج واحد، فحصها، نشرها، ثم اختبار السعر يدوياً.
- [ ] نشر منتجات إضافية تدريجياً بعد التحقق.
- [ ] إخفاء/أرشفة بيانات `demo-*` قبل أي إطلاق.

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
**معيار القبول:** سعر منتج واحد على الأقل يطابق حساب المالك يدوياً، ورسالة «طلب عرض سعر» تظهر فقط عند نقص البيانات فعلاً.

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
> **تحذير:** لا تُنشر بيانات `demo-*` ولا أي سعر لم يؤكده المالك. الأسعار المنشورة التزام قانوني وتجاري.

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
### 1.1 المنتج الأول الموصى به

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
**بطاقات العمل (`business-cards`) بقاعدة «جدول أسعار» (`table`) وبسعر بيع إجمالي.**

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
**لماذا:** لا نضطر لاختراع تكاليف ورق أو ماكينات أو هوالك. سعر الجدول هو سعر البيع، والمحرك يبحث عن (الكمية + الخيار) ويُرجع السعر كما هو. هذا أبسط مسار يمكن التحقق منه يدوياً قبل النشر.

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
**المطلوب من المالك (قائمة بيانات):**

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
1. الخيارات التي ستُباع فعلاً (مقاس/خامة/وجه واحد أو وجهان) واسم كل `variant`.
2. الكميات المدعومة حرفياً لكل خيار (100/250/500/1000... إلخ).
3. سعر بيع إجمالي مؤكد لكل (كمية + خيار)، مع تحديد هل يشمل الشحن/الضريبة أم لا.
4. الحد الأدنى للطلب، ومدة التنفيذ إن أردت عرضها كنص.
5. تأكيد أن الأسعار نهائية للبيع وليست تكلفة.

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
**الخطوات والشاشات:**

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
1. `/admin/pricing/data/tables/new` → جدول `price_type=total`, `value_type=selling` + الصفوف.
2. `/admin/pricing/new` → قاعدة `strategy=table` وربط `tableId`، ثم فحص ونشر.
3. `/admin/products/new` أو `/admin/products/{id}` → `pricing_mode=direct` + ربط القاعدة + حقل واحد على الأقل في `options_json` (مثل `variant`).
4. اختبار صفحة المنتج لكل كمية/خيار، ثم إضافة للسلة والتأكد من الإجمالي.

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
**قيود يجب توثيقها للعميل:**

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
- الكميات المتاحة هي صفوف الجدول فقط؛ أي كمية أخرى لا تُسعَّر.
- لا توجد واجهة لإضافة تشطيب اختياري من المتجر؛ يجب دمج التشطيب في سعر الجدول أو تحويله لعرض سعر.
- المنتج يحتاج حقلاً واحداً على الأقل في `options_json` وإلا يظهر كطلب عرض سعر.
- تغيير الجدول لاحقاً لا يغيّر الطلبات القديمة (لقطة محفوظة).

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
### المرحلة 2 — النشر والبنية التحتية (بيئة نشر)

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
**الهدف:** تشغيل الموقع على عنوان حقيقي مع قرص دائم وHTTPS.

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
- [ ] اختيار VPS أو استضافة Node 24 تدعم قرصاً دائماً (وليس serverless).
- [ ] ضبط `DATABASE_PATH` و`UPLOAD_DIR` على قرص دائم.
- [ ] توليد `SESSION_SECRET` عشوائي 32+ بايت وعدم مشاركته.
- [ ] ضبط `NEXT_PUBLIC_SITE_URL` على النطاق النهائي.
- [ ] Nginx/Reverse proxy + شهادة SSL + إعادة توجيه HTTP إلى HTTPS.
- [ ] ضبط الـproxy ليعيد كتابة/تجاهل `X-Forwarded-For` حتى لا يزوّر العميل عنوانه.
- [ ] تشغيل `npm run build` ثم `npm start` تحت process manager (systemd/PM2) مع إعادة تشغيل تلقائي.
- [ ] صلاحيات ملفات ضيقة لمجلد الرفع وقاعدة البيانات.
- [ ] نسخ احتياطي دوري (قاعدة + ملفات) **مع اختبار استعادة فعلي**.
- [ ] مراقبة السجلات والأخطاء ومساحة القرص.

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
**معيار القبول:** طلب حقيقي كامل على النطاق، ثم استعادة نسخة احتياطية في بيئة تجريبية تثبت أن الطلب والملف موجودان.

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
### المرحلة 3 — فحص ما قبل الإطلاق (بشري + آلي)

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
- [ ] تشغيل `npm.cmd run typecheck`, `lint`, `test`, `test:e2e`.
- [ ] فحص رحلة المتجر من متصفح حقيقي على موبايل وسطح مكتب.
- [ ] فحص RTL والخطوط والتباين ولوحة المفاتيح وقارئ الشاشة الأساسي.
- [ ] فحص دخول الإدارة، الصلاحيات، وتسجيل الخروج.
- [ ] فحص رفع ملفات صحيحة وخاطئة (امتداد/حجم/بصمة).
- [ ] فحص عرض سعر بمرفق ورد الإدارة.
- [ ] فحص طلب برقم وهاتف، ثم فتحه من الإدارة وتغيير حالته.
- [ ] فحص محاولة فتح طلب/عرض بدون صلاحية.
- [ ] فحص أن السعر لا يتغير عند التلاعب بالطلب من المتصفح.
- [ ] مراجعة النسخ الاحتياطي والاستعادة مرة أخرى.
- [ ] مراجعة سياسة الخصوصية والشروط مقابل ما يجمعه الموقع فعلاً.

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
### المرحلة 4 — بعد الإطلاق (تحسينات)

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
- [ ] إضافة CI (Playwright موجود ويُشغّل محلياً).
- [ ] توسيع CSP بإزالة `'unsafe-inline'` عبر nonces بعد جرد كل المصادر الخارجية.
- [ ] فحص ملفات مرفوعة (Antivirus/ClamAV) أو خدمة فحص.
- [ ] Rate limiting موزّع إذا تعددت النسخ/السيرفرات.
- [ ] إشعارات بريد/واتساب للطلبات الجديدة (تحتاج مزوداً وموافقة).
- [ ] نسخ احتياطي آلي مجدول وتنبيه عند الفشل.
- [ ] مراجعة أداء الصور وقاعدة البيانات مع نمو البيانات.

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
## 3. ما لا يجب فعله

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
1. **لا تنشر على Vercel/serverless** مع SQLite ومجلد رفع محلي؛ ستفقد البيانات.
2. **لا تعتبر نجاح البناء دليلاً على جاهزية تجارية.**
3. **لا تعدّل معادلات التسعير** دون اختبار تطابق ومراجعة المالك.
4. **لا تنشر `demo-*`** أو أسعاراً غير مؤكدة.
5. **لا تستخدم قاعدة بيانات حقيقية** في اختبارات أو سكربتات تجريبية.
6. **لا تضع `SESSION_SECRET` في Git** أو في رسالة/لقطة شاشة.

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
## 4. المخاطر المفتوحة

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
| الخطر | الشدة | ما يلزم |
| --- | --- | --- |
| لا أسعار حقيقية | حرجة | إدخال المالك + مراجعة يدوية |
| لا بيانات تواصل | عالية | إدخال المالك |
| العربون غير موصول بالدفع | متوسطة | لا يُفعّل حتى يُطوّر؛ الواجهة توضح ذلك |
| تعليمات الدفع فارغة | متوسطة | إدخال نص مؤكد أو إبقاؤها فارغة |
| نشر خاطئ (serverless/قرص مؤقت) | حرجة | اختيار استضافة صحيحة |
| لا نسخ احتياطي مُختبر | حرجة | إعداد + تجربة استعادة |
| لا فحص بشري كامل | عالية | المرحلة 3 |
| Rate limit بنوافذ ثابتة | متوسطة | التخزين دائم/ذرّي في SQLite، لكن النافذة ثابتة؛ يلزم مراجعة معمارية عند تعدد النسخ/موازن الحمل |
| لا CSRF token صريح | متوسطة | الكوكيز `SameSite=Lax` + فحص Origin/Referer للمسارات العامة + فحص Next.js للـServer Actions (الطبقة مغطاة بـ74/74 و23/23 و46/46)؛ توكن صريح قرار تقني لاحق |
| reverse proxy غير مضبوط | متوسطة | يلزم Nginx موثوق يضبط `Host`/`X-Forwarded-*`/`X-Forwarded-For` |
| نوافذ rate limit ثابتة | متوسطة | التخزين دائم/ذرّي، لكن يلزم مراجعة معمارية لتعدد النسخ |
| لا CAPTCHA/MFA | متوسطة | لا كابتشا على النماذج العامة ولا MFA للإدارة |
| لا فحص فيروسات للملفات | متوسطة | فحص خارجي أو ClamAV |
| CSP بدون nonces | منخفضة | مطبّق مبدئياً؛ يلزم nonces لإزالة `'unsafe-inline'` |
| لا CI | منخفضة | Playwright موجود؛ يلزم ربطه بـCI |

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
## 5. تعريف «مكتمل»

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
يعتبر المشروع مكتملاً للإطلاق عندما تتحقق كل النقاط التالية:

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
- [ ] منتج واحد على الأقل له سعر مباشر مؤكد من المالك.
- [ ] بيانات تواصل وسياسات منشورة ومطابقة للواقع.
- [ ] طلب حقيقي تم من البداية للنهاية على النطاق.
- [ ] نسخة احتياطية واستعادة ناجحتان.
- [ ] كل فحوصات المرحلة 3 خضراء أو موثقة كاستثناء مقصود.
- [ ] لا بيانات تجريبية منشورة.
- [ ] المالك يعرف كيف يدير الأسعار والطلبات من الدليل.

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
## 6. الملفات المرتبطة

| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |
- `docs/PROJECT-STATUS.md` — الحالة الحالية.
- `docs/SECURITY-REVIEW.md` — مراجعة الأمان والقيود.
- `docs/TEST-REPORT.md` — نتائج الفحص.
- `docs/DEPLOYMENT-AR.md` — خطوات النشر.
- `docs/OWNER-MANUAL-AR.md` — دليل المالك.
- `docs/PRICING-ENGINE.md` — المحرك والتسعير.
