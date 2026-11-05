# مراجعة الأمان — Matba3ty

آخر تحديث: 2026-11-05
النطاق: الكود الحالي في المستودع المحلي (بدون commit جديد)
الطريقة: مراجعة كود يدوية + اختبارات آلية + فحص HTTP فعلي على بناء إنتاجي وقاعدة بيانات مؤقتة.

> **مهم:** هذه مراجعة داخلية وليست اختبار اختراق (penetration test) ولا شهادة أمان. لا تُستخدم كبديل عن مراجعة مختص أو فحص خارجي قبل التعامل ببيانات حقيقية أو مدفوعات.

## 1. الملخص التنفيذي

الضوابط الأساسية موجودة: كلمات المرور مُهشّرة بـscrypt، الجلسات عشوائية ومخزنة كـSHA-256، الكوكيز HttpOnly، الصلاحيات تُفحص على الخادم، الأسعار تُحسب على الخادم فقط، والملفات المرفوعة خاصة، وحدود المعدل دائمة وذرّية في قاعدة البيانات. أُصلحت في هذه الجلسة ثغرات/نقاط ضعف محددة (انظر القسم 3).

لكن التطبيق **ليس جاهزاً بعد لبيئة عالية المخاطر** بسبب نقاط تشغيلية: CSP أولي يعتمد على `'unsafe-inline'`، لا توكن CSRF صريح، لا فحص فيروسات، نوافذ rate limit ثابتة تحتاج مراجعة عند تعدد النسخ، غياب CAPTCHA/MFA، ويلزم reverse proxy موثوق. هذه كلها موثقة أدناه مع التوصية.

> **ملحوظة حديثة (2026-11-05):** اكتملت المرحلة C (دورة حياة الطلب/العرض): انتقالات صارمة على الخادم، سجل حالات، فصل الملاحظات الداخلية عن رسائل العميل، وتحويل عرض إلى طلب ذرّي/idempotent مع لقطة ثابتة. لا تغيّر هذه المرحلة القيود الأمنية المتبقية أدناه.

> **ملحوظة حديثة (2026-11-05):** اكتملت المرحلة E (الواجهة الأمامية): لا منطق هيكلي جديد؛ إصلاحات واجهة فقط (لا كشف داخلي في صفحات العميل، دفع لا يعرض نموذجاً عند سلة غير صالحة، تطبيع واتساب، سطح هجوم بلا تغيير). التخزين/كوكيز/رفع/فحص المصدر كلها كما هي.

> **Phase F (English note, 2026-11-05):** No security control weakened. `next.config.ts` keeps CSP `img-src 'self'` with no `remotePatterns`; external `image_url` values fall back to category icon in `product-card.tsx`/product page, so CSP still holds. Images: `formats: ["image/avif","image/webp"]` only (same-origin). CSP `script-src 'self' 'unsafe-inline'` / `style-src 'self' 'unsafe-inline'` unchanged — removing `'unsafe-inline'` requires a nonce architecture (per-request nonce + `next/font`/`next/image` integration); not implemented in Phase F to avoid risky change. Headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS prod-only, `Cache-Control: private, no-store` for sensitive paths) unchanged. `audit --omit=dev` 0 vulnerabilities.

> **Phase G (English note, 2026-11-05):** No security control weakened in Phase G. CI workflow adds no runtime changes; backup hardening and structured logging (`lib/logger.ts`) carry no auth/CSRF/CSP surface; restore logic retains atomic verification semantics; health endpoint payload unchanged (no info disclosure, no-store). Full `npm audit` (dev included) shows only the known `minimatch` dev-only advisory chain (8 moderate; fix requires breaking `eslint-config-next` downgrade → deferred). Remaining security limitations (explicit CSRF token, CAPTCHA/MFA, fixed-window rate limits, antivirus scanning, CSP nonce) unchanged and documented.

## 2. الضوابط المطبّقة

### أ. المصادقة والجلسات

| الضابط | التنفيذ | الملف |
| --- | --- | --- |
| تخزين كلمة المرور | scrypt (`N=16384, r=8, p=1`, 64 بايت) مع salt عشوائي | `lib/auth.ts` |
| مقارنة كلمة المرور | `timingSafeEqual` بعد اشتقاق بنفس الطول | `lib/auth.ts` |
| كشف الحسابات بالتوقيت | التحقق من `DUMMY_HASH` عند بريد غير موجود | `lib/auth.ts` |
| هاش تالف/مصطنع | يُرفض بأمان دون كشف تفاصيل | `lib/auth.ts` |
| جلسة | توكن عشوائي 32 بايت، يُخزَّن SHA-256 فقط | `lib/auth.ts` |
| كوكي الجلسة | `HttpOnly`, `SameSite=Lax`, `Secure` في الإنتاج، `Path=/`, 7 أيام | `lib/auth.ts` |
| انتهاء الجلسة | يُفحص `expires_at` عند كل طلب | `lib/auth.ts` |
| تسجيل الخروج | يحذف الجلسة من القاعدة ويمسح الكوكي | `lib/auth.ts` |
| الصلاحيات | `requireUser` / `requireAdmin` على الخادم؛ ليست إخفاء واجهة فقط | `lib/auth.ts` |
| فصل الصلاحيات التجارية | تغيير `pricing_mode`/`pricing_rule_id` عبر `requireAdmin` + `resolveProductPricing`، وليس بإخفاء الحقول فقط | `lib/product-pricing.ts`, `app/admin/(dashboard)/products/actions.ts` |
| حذف التصنيفات | `requireAdmin` + منع حذف تصنيف مرتبط بمنتجات | `app/admin/(dashboard)/categories/actions.ts` |
| Rate limit للدخول | 30/15 دقيقة لكل IP + 8/15 دقيقة لكل IP+بريد | `app/admin/login/actions.ts` |

### ب. الطلبات والأسعار

| الضابط | التنفيذ |
| --- | --- |
| السعر من الخادم فقط | `lib/pricing/service.ts` يحمّل القاعدة/الورق/الماكينة/التشطيب ويحسب |
| تجاهل أسعار المتصفح | `sanitizeCustomerInput` يحذف `manualPrice` و`paperPriceOverride` |
| قائمة خيارات بيضاء | `validateCustomerOptions` يرفض أي خيار غير معلن أو خارج المدى/الخطوة |
| إعادة التحقق عند الطلب | `lib/orders.ts` يعيد الحساب ويرفض `PRICE_CHANGED` عند اختلاف السعر |
| لقطة السعر | تُحفظ نتيجة التسعير وإعدادات القاعدة داخل الطلب |
| idempotency | نفس المفتاح يعيد الطلب الأصلي ولا ينشئ طلباً مكرراً |
| منع حالات نهائية | لا يمكن إعادة فتح طلب `completed`/`cancelled` |
| انتقالات دورة الحياة | `canTransitionOrderStatus`/`canTransitionQuoteStatus` تُفحص على الخادم قبل أي كتابة؛ الواجهة تعرض المسموح فقط |
| فصل صلاحيات الإدارة | كل Server Action إداري يبدأ بـ`requireUser`؛ صفحات الإدارة محمية في `layout.tsx` |
| منع الكتابة فوق تغيير متزامن | `UPDATE ... WHERE id = ? AND status = ?` مع `STATUS_CONFLICT` عند التعارض |
| تكرار الحركات | نفس الحالة no-op بلا صف سجل؛ تحويل العرض idempotent بمفتاح فريد |
| خصوصية الملاحظات | `internal_note` لا يُعرض في أي صفحة عميل؛ `note` هو المرئي فقط |
| أرقام فريدة | إعادة محاولة عند تصادم رقم الطلب/العرض |

### ج. الملفات المرفوعة

- تُخزَّن خارج `public/` في `var/uploads` أو `UPLOAD_DIR`.
- اسم عشوائي UUID + امتداد أصلي فقط، وليس اسم العميل.
- فحص الامتداد + MIME + بصمة البايتات الأولى.
- حد للحجم (افتراضي 15MB، قابل للضبط 1–100) وحد 3 ملفات.
- كتابة بصلاحيات `0600` قدر الإمكان.
- التنزيل فقط عبر مسار مصرح:
  - `/api/orders/[number]/design/[id]` يتحقق من صلاحية الطلب.
  - `/api/admin/attachments/[id]` يتطلب جلسة إدارة.
- لا يوجد مسار ثابت عام لمجلد الرفع.

### د. الشبكة والرؤوس

| الرأس | القيمة | ملاحظة |
| --- | --- | --- |
| `X-Content-Type-Options` | `nosniff` | يمنع تخمين النوع |
| `X-Frame-Options` | `DENY` | يمنع التأطير |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | يقلل تسريب المسارات |
| `Permissions-Policy` | تعطيل camera/mic/geolocation | |
| `Strict-Transport-Security` | سنة + includeSubDomains | **الإنتاج فقط** |
| `Content-Security-Policy` | `default-src 'self'`، منع الإطارات والكائنات، `form-action 'self'` | **الإنتاج فقط**؛ السكربت/الستايل يسمحان بـ`'unsafe-inline'` مؤقتاً |
| `Cache-Control` | `private, no-store` للإدارة والطلب والعرض والسلة والدفع | يمنع التخزين في وسيط مشترك |
| `poweredByHeader` | معطّل | لا يكشف Next.js |

### هـ. قاعدة البيانات والمدخلات

- استعلامات SQL بمعاملات (prepared-like) وليست تركيب نصوص من المستخدم.
- تحقق حقول محدود الطول قبل الكتابة.
- معاملات (transactions) مع savepoints للعمليات المركبة.
- أخطاء عامة للعميل، والتفاصيل في السجل/التدقيق.
- سجل تدقيق لتغييرات الإدارة الحساسة (منتجات، أسعار، إعدادات، حالات).

### و. الخصوصية

- صفحات الطلب/العرض لا تُفهرس (`noindex`).
- الوصول للطلب يحتاج كوكي وصول موقّع + رقم الطلب/الهاتف للمتابعة.
- الطلب/العرض لا يُعرضان لزائر عادي حتى لو عرف الرقم.
- لوحة الإدارة `noindex` بالكامل.

### ز. CSRF / Origin

| المسار | الحماية | ملاحظة |
| --- | --- | --- |
| `/api/orders`, `/api/quotes`, `/api/cart`, رفع التصميم | فحص `Origin` ثم `Referer` عبر `lib/request-origin.ts` + حارس `lib/api-origin-guard.ts`، رفض 403 `UNTRUSTED_ORIGIN` | قائمة صريحة من `TRUSTED_ORIGINS` + `NEXT_PUBLIC_SITE_URL` فقط؛ لا تُستخدم `Host`/`X-Forwarded-Host` القادمة من الطلب |
| Server Actions (سلة، طلب، دخول، إدارة) | فحص Next.js الأصلي: `Origin` مقابل `Host` (+ `X-Forwarded-Host`) | يعتمد على أن الـproxy يمرر `Host` الصحيح ويعيد كتابة `X-Forwarded-*` |
| `/api/price` | لا توجد طبقة Origin (قراءة فقط، غير مُغيّرة) + rate limit | لا يُنشئ بيانات ولا يعدّل حالة |
| غير POST/PUT/PATCH/DELETE | تُتجاوز الطبقة | القراءة لا تحتاج فحص CSRF |

**قواعد الطبقة:**
- `Origin` غير صالح أو `null` → رفض. `Origin` خارج القائمة → رفض.
- `Referer` يُستخدم فقط عندما يغيب `Origin`.
- غياب الاثنين → رفض (فشل آمن).
- loopback (`localhost`/`127.0.0.1`/`[::1]`) يُسمح به في التطوير فقط؛ في الإنتاج يجب إدراجه صراحة إن لزم.
- ترتيب الفحص قبل rate limit والتحقق: الرفض لا يستهلك حصّة ولا يلمس قاعدة البيانات.
- لا توكن CSRF صريح مُطبّق؛ الحماية تعتمد على Origin/Referer + `SameSite=Lax`.

### ح. التحقق من البيئة (Startup)

- عند بدء التشغيل (`instrumentation.ts` → `lib/env-check.ts`) يفحص التطبيق المتغيرات الحساسة في الإنتاج، ويمنع تشغيل نسخة خاطئة الصياغة:
  - `SESSION_SECRET` قصير أو `NEXT_PUBLIC_SITE_URL` غير صالح/غير HTTPS أو قيمة `TRUSTED_ORIGINS` غير صالحة → **خطأ يوقف الخادم**.
  - متغيرات ناقصة ببدائل موثقة → تحذير فقط.
- لا تُسجَّل أي قيمة البيئة. الخطأ يحدّد اسم المتغير ونوع المشكلة فقط.
- النتيجة: لا يمكن أن يبدأ إنتاج بسيئ الصياغة يضعف الثقة بالأصول بصمت.
  - متغيرات ناقصة ببدائل موثقة → تحذير فقط.
- لا تُسجَّل أي قيمة البيئة. الخطأ يحدّد اسم المتغير ونوع المشكلة فقط.
- النتيجة: لا يمكن أن يبدأ إنتاج بسيئ الصياغة يضعف الثقة بالأصول بصمت.
  - `SESSION_SECRET` قصير أو `NEXT_PUBLIC_SITE_URL` غير صالح/غير HTTPS أو قيمة `TRUSTED_ORIGINS` غير صالحة → **خطأ يوقف الخادم**.
  - متغيرات ناقصة ببدائل موثقة → تحذير فقط.
- لا تُسجَّل أي قيمة البيئة. الخطأ يحدّد اسم المتغير ونوع المشكلة فقط.
- النتيجة: لا يمكن أن يبدأ إنتاج بسيئ الصياغة يضعف الثقة بالأصول بصمت.

## 3. ما أُصلح في هذه الجلسة

| المشكلة | قبل | بعد |
| --- | --- | --- |
| كشف الحسابات عبر فرق التوقيت | بريد غير موجود يرجع فوراً | تحقق وهمي بنفس التكلفة تقريباً |
| هاش كلمة مرور تالف قد يرمي استثناء | قد يكسر تسجيل الدخول | يُرفض كفشل مصادقة |
| تخمين كلمة المرور بتدوير البريد | حد لكل IP+بريد فقط | حد إضافي لكل IP |
| HSTS غير موجود | لا إجبار HTTPS | HSTS في الإنتاج فقط |
| خيارات تسعير غير معلنة | قد تصل للمحرك | قائمة بيضاء + حدود + خطوة |
| تغيّر السعر بين السلة والطلب | قد يُنشأ طلب بسعر قديم | `PRICE_CHANGED` |
| تكرار الطلب عند إعادة المحاولة | خطأ/تكرار محتمل | idempotency آمن |
| إعادة فتح طلب منتهٍ | ممكن | ممنوع بخريطة انتقالات |
| تعديل بيانات التسعير من SQL فقط | خطر أخطاء تشغيل | واجهة إدارة + تحقق + تدقيق |
| رقم طلب/عرض مكرر | فشل عشوائي | إعادة محاولة |
| ترقيات DB يدوية | خطر عدم تطابق | `PRAGMA user_version` + migrations |
| رسائل خطأ الحالة النهائية | عامة | رسالة عربية محددة |
| إعادة توجيه الإدارة مع loading boundary عام | `/admin` بدون جلسة كان يرجع 200 + شل تحميل | صفحة التحميل في `app/(store)/` فقط؛ `/admin` يرجع 307 |
| JSON-LD غير آمن | `JSON.stringify` قد يسمح بـ`</script>` داخل اسم منتج | استبدال `<` بـ`\u003c` قبل الحقن |
| موظف قادر على تغيير تسعير منتج | قد يكشف سعراً لم يعتمده المدير | `resolveProductPricing` على الخادم: تغيير طريقة التسعير أو ربط/فك القاعدة للمدير فقط |
| حذف تصنيف مرتبط بمنتجات | قد يترك منتجات بلا تصنيف أو يفقد التصفية | `requireAdmin` + رفض الحذف عند وجود منتجات |
| لا CSP | تقليل أثر XSS إن حدث | CSP إنتاجي مبدئي: لا مصادر خارجية، لا تأطير، لا كائنات، `form-action 'self'` |
| صفحات العميل تُخزَّن مؤقتاً | ظهور بيانات طلب في كاش مشترك/رجوع | `Cache-Control: private, no-store` على الإدارة والطلب والعرض والسلة والدفع |
| لا فحص أصل لمسارات `/api/*` العامة | موقع خبيث قد يخضع متصفح ضحية لإنشاء عروض/طلبات/رفع | طبقة `Origin`/`Referer` صريحة على 4 مسارات مُغيّرة (`UNTRUSTED_ORIGIN`) |
| الثقة برأس `X-Forwarded-Host` القادم من الطلب | تزوير hostname لمنح الثقة | الحارس لا يقرأ `Host`/`X-Forwarded-Host` أبداً؛ القائمة من البيئة فقط |
| حقن عبر فلاتر/ترتيب/صفحات اللوحة (المرحلة D) | قد يقرأ الترتيب/الفترة من مدخلات الاستعلام كسلسلة SQL | الترتيب من خريطة بيضاء ثابتة في الكود؛ التاريخ يُتحقق بصيغة `YYYY-MM-DD` وقاموس صارم قبل ربطه؛ الحدود معسورة عددية؛ counts تستخدم نفس الفلتر المقيد |
| تسرب ملاحظات داخلية في النشاط الأخير (المرحلة D) | عرض `internal_note`/`note` في لوحة مكشوفة لموظفين | استعلام النشاط لا يختار أي عمود ملاحظة؛ اختبار آلي يؤكد المفاتيح لا تتضمن note شيء |
| رواتب مالية مُخترعة على اللوحة (المرحلة D) | عرض قيم طلبات/عروض غير مدفوعة على أنها إيرادات | الإيراد من `payments.status = 'confirmed'` فقط؛ القيم الأخرى مُعلمة «ليست إيرادات»؛ غياب سجلات الدفع معلن |

## 4. المخاطر المتبقية

### عالية

| الخطر | التفصيل | التوصية |
| --- | --- | --- |
| نشر على serverless/قرص مؤقت | فقدان قاعدة البيانات والملفات = فقدان طلبات | VPS/Node 24 + قرص دائم فقط |
| لا نسخ احتياطي مُختبر على سيرفر حي | فقدان بيانات لا يمكن استرجاعه | إجراءات `npm run db:backup`/`db:restore` مُنفَّذة ومُختبرة على ملفات معزولة؛ يلزم تمرين استعادة على VPS قبل الإطلاق |
| بيانات/أسعار غير مؤكدة | التزام تجاري/قانوني | إدخال المالك ومراجعته قبل النشر |
| `SESSION_SECRET` غير مضبوط | سقوط إلى ملف محلي؛ تعدد النسخ يفشل | ضبط سر 32+ بايت في البيئة، وعدم مشاركته |

### متوسطة

| الخطر | التفصيل | التوصية |
| --- | --- | --- |
| CSP | تقليل أثر XSS إن حدث | **مطبّق مبدئياً**؛ الخطوة التالية: nonces وإزالة `'unsafe-inline'` من `script-src` |
| لا توكن CSRF صريح | الطبقة الجديدة تغطي 4 مسارات `/api/*`، لكن Server Actions تعتمد على فحص Next.js (`Origin` مقابل `Host`) | اعتماد إيجابي على ترويسة `Host` الصحيحة من الـproxy؛ توكن صريح قرار تقني لاحق |
| Rate limit بنوافذ ثابتة | التخزين دائم/ذرّي في SQLite، لكن النافذة ثابتة وليست منزلقة | مراجعة معمارية عند تعدد النسخ/موازن الحمل (Redis أو حد على الـproxy) |
| `X-Forwarded-For` قابل للتزوير | إذا لم يعيد الـproxy كتابته | **يلزم reverse proxy موثوق** يضع عنوان العميل الحقيقي ويتجاهل القادم؛ لا تعرض التطبيق مباشرة |
| لا CAPTCHA/MFA | لا كابتشا على النماذج العامة ولا مصادقة متعددة العوامل للإدارة | أضف CAPTCHA عند التعرض لإساءة استخدام واسعة، وMFA للحسابات الإدارية قبل التعامل ببيانات حساسة |
| لا فحص فيروسات | ملفات العملاء قد تحمل برمجيات خبيثة | ClamAV أو خدمة فحص قبل التنزيل/المعالجة |
| مدة جلسة 7 أيام | لا تدوير دوري | تقصير المدة أو تدوير عند تغيير الصلاحية |
| لا إبطال جماعي للجلسات | تغيير كلمة المرور لا يبطل الجلسات القديمة | حذف جلسات المستخدم عند تغيير كلمة المرور |
| سجل تدقيق محدود | لا يغطي كل قراءة/تصدير | توسيعه حسب متطلبات الامتثال |

### منخفضة

| الخطر | التفصيل | التوصية |
| --- | --- | --- |
| 8 تنبيهات `moderate` في أدوات ESLint | سلسلة `minimatch` تطويرية فقط؛ `npm audit --omit=dev` = 0 | ترقية عند توفر إصلاح غير كاسر (لا تُفرض ترقية كاسرة) |
| لا CI | الفحوصات يدوية | GitHub Actions أو مشابه؛ Playwright موجود ويُشغّل محلياً |
| ملف سر محلي `.data/session-secret` | صلاحيات نظام الملفات | تأكد من `0600` ومن عدم نسخه في Git |
| سجلات قد تحتوي بيانات عميل | أسماء/هواتف في أخطاء | تقليل السجلات الحساسة وتدويرها |

## 5. ما تم التحقق منه فعلياً

| الفحص | النتيجة |
| --- | --- |
| `npm.cmd run typecheck` | ✅ |
| `npm.cmd run lint` | ✅ |
| `npm.cmd test` | ✅ 74/74 (يشمل auth، طلبات، رفع، تحقق تسعير، شحن، صلاحيات تسعير المنتج، التصنيفات، Origin/CSRF، دورة حياة الطلب/العرض، ترقية v4) |
| `npm.cmd run test:e2e` | ✅ 23/23 على بناء إنتاجي وقاعدة مؤقتة |
| `npm.cmd run test:browser` | ✅ 46/46 (Playwright، سطح مكتب + جوال، بما فيها دورة حياة المرحلة C) |
| `npm.cmd audit --omit=dev` | ✅ 0 ثغرات في حزم الإنتاج |
| `npm.cmd audit` | ⚠️ 8 تنبيهات `moderate` في أدوات التطوير (ESLint/minimatch) |
| `/admin` بدون جلسة | إعادة توجيه إلى الدخول |
| `/order/[number]` بدون كوكي وصول | لا يعرض التفاصيل |
| رفع تصميم بدون صلاحية | 403 |
| مرفق إداري بدون جلسة | 403 |
| خيار تسعير غير معلن | `INVALID_INPUT` |
| طلب JSON تالف | 400 دون كشف تفاصيل |
| إعادة الطلب بنفس المفتاح | نفس الرقم، لا تكرار |
| دخول بحساب موظف وتغيير التسعير | مرفوض على الخادم؛ الحقول للقراءة فقط |
| حذف تصنيف مرتبط بمنتجات | مرفوض برسالة عربية |
| رؤوس CSP على صفحة إنتاجية | ✅ `default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'` |
| `Cache-Control` لصفحات الإدارة/الطلب/العرض/السلة/الدفع | ✅ `no-store` |
| طلب عرض من `https://evil.example` | ✅ 403 `UNTRUSTED_ORIGIN`، لا يُنشأ عرض |
| طلب طلب من أصل غريب | ✅ 403 `UNTRUSTED_ORIGIN` |
| تعديل سلة من أصل غريب | ✅ 403 `UNTRUSTED_ORIGIN` |
| رفع تصميم من أصل غريب (حتى بكوكي مدير) | ✅ 403 `UNTRUSTED_ORIGIN` |
| `Origin: null` | ✅ 403 |
| غياب `Origin` و`Referer` | ✅ 403 (فشل آمن) |
| عرض سعر بـ`Referer` موثوق فقط | ✅ 201 |
| تزوير `X-Forwarded-Host` في الطلب | ✅ لا يغيّر القرار |
| تغيير حالة طلب غير مسموح من الواجهة/الخادم | ✅ `INVALID_TRANSITION`، لا كتابة |
| إعادة إرسال نفس حالة الطلب | ✅ no-op، لا صف سجل مكرر |
| الوصول لملاحظة داخلية من صفحة العميل | ✅ غير معروضة |
| تحويل عرض غير مقبول | ✅ `QUOTE_NOT_ACCEPTED` |
| تحويل نفس العرض مرتين | ✅ نفس الطلب، لا طلب/سجل مكرر |
| تعديل الإعدادات بعد التحويل | ✅ لقطة الطلب لا تتغير |

## 6. متطلبات إلزامية قبل الإنتاج

- [ ] HTTPS إجباري + HSTS (مطبّق في الإنتاج، يحتاج نطاقاً حقيقياً).
- [ ] `SESSION_SECRET` عشوائي 32+ بايت من مدير الأسرار.
- [ ] قاعدة البيانات ومجلد الرفع على قرص دائم.
- [ ] الـproxy يعيد كتابة `X-Forwarded-For` و`X-Forwarded-Host`/`Host` ولا يثق بقيم العميل.
- [ ] نشر خلف reverse proxy موثوق فقط؛ لا تعرض التطبيق مباشرة على الإنترنت.
- [ ] توكن CSRF صريح إن قرر الفريق ذلك بعد مراجعة معمارية.
- [ ] نسخ احتياطي دوري + استعادة مُختبرة.
- [ ] صلاحيات ملفات/مجلدات مقيدة.
- [ ] إزالة `'unsafe-inline'` في `script-src` و`style-src` عبر nonces، بعد جرد كل مصدر ضروري.
- [ ] فحص ملفات المرفوعات أو قبول المخاطرة كتابياً.
- [ ] مراجعة بشرية لسياسة الخصوصية والشروط.
- [ ] ضبط `TRUSTED_ORIGINS` (إن كانت هناك نطاقات بديلة) حتى لا تُرفض طلبات الشراء/العرض بـ403.
- [ ] عدم نشر أي بيانات `demo-*` أو أسعار غير مؤكدة.

## 7. Gate-Based Security Assessment (Phase H)

Each unresolved security item from previous phases is classified by risk, business impact, launch blocker status, recommended mitigation, and approval requirement:

| Item | Risk | Business Impact | Blocker? | Mitigation | Approval |
|---|---|---|---|---|---|
| Explicit CSRF token architecture | Medium | Attacker from trusted origin could forge form submissions | No — NGINX trusted headers + same-origin reduce risk | Add CSRF tokens for admin forms and external POST endpoints; defer until external integrations | Infrastructure (NGINX) + Owner |
| CAPTCHA and MFA | Medium | Brute-force on admin login; spam on public forms | No — rate limiting (dual-bucket) in place | Add reCAPTCHA/hCaptcha on admin/login forms if spam observed | Owner |
| Fixed-window rate limits | Medium | Limited to single-instance; distributed deployment needs Redis | No — app designed for single-instance | Document single-instance assumption; add Redis if multi-instance needed | Infrastructure |
| Multi-instance rate limiting | High | No cross-instance sharing; rate limits per-VPS | Yes — for distributed deployments | Document single-instance only; add Redis-backed rate limiting before scaling | Owner (for scaling plans) |
| Antivirus scanning for customer uploads | Medium | Malicious files could be uploaded if MIME/sig checks bypassed | Not blocking if uploads outside `public/` with `600` perms | Run uploads outside `public/`, set strict permissions; consider external virus-scanning service | Both |
| CSP `unsafe-inline` | High | Without nonce, CSP offers limited XSS protection | Yes — for strict CSP compliance; owner must accept | Document as known limitation; do not remove `'unsafe-inline'` without nonce architecture | Owner |
| Reverse proxy trust | High | No proxy → rate-limit bypass via IP spoofing; origin validation failures (403); session/CSRF issues | **YES** (Gate 9) | NGINX must be configured before public exposure per `deploy/nginx.conf.example` | Infrastructure |
| Session/rate-limit persistence | Medium | Survives restarts within one instance; no distributed sharing | No — single-instance by design | Document assumption; add Redis if multi-instance ever needed | Infrastructure |

### Launch-Blocking Security Items

The following items **block launch** until resolved or explicitly accepted by the owner:

1. **Reverse proxy not configured** — Application cannot be publicly exposed without NGINX proxy with trusted headers. (P0 — Infrastructure)
2. **No SSL/TLS certificate** — HTTPS is required for production; without a cert, the site cannot serve over HTTPS. (P0 — Owner/Infra)
3. **No domain configured** — `NEXT_PUBLIC_SITE_URL` must point to a real hostname with DNS records. (P0 — Owner)
4. **No payment gateway integrated** — If online payments required, a provider must be integrated. If manual only, owner must define payment instructions. (P1 — Owner)
5. **CSP `unsafe-inline` pending nonce architecture** — Owner must explicitly accept this as a known limitation before launch. (P1 — Owner)

### Non-Blockers (Documented Limitations)

- No explicit CSRF tokens — mitigated by NGINX trusted headers + same-origin policy.
- No CAPTCHA/MFA — rate limiting + admin session protection in place; add if spam/brute-force observed.
- Fixed-window rate limits — documented single-instance assumption; Redis needed for multi-instance.
- Multi-instance rate-limit behavior — not applicable until distributed deployment.

### H Summary

All security limitations are documented and classified. No new risky architectural changes were implemented without regression tests. The project defers non-trivial changes (nonce architecture, distributed rate limiting, CSRF tokens) to post-launch phases. Owner must explicitly accept or resolve each blocker before declaring launch-ready.

---

## 8. خلاصة

الأساس الأمني **معقول لتطبيق صغير يديره المالك على سيرفر واحد**، بشرط الالتزام بمتطلبات القسم 7 (فحص Gate-based Security Assessment - Phase H). لا يُعلن عن الإطلاق التجاري إلا بعد حل أو قبول owner لكل Gate blocking item (reverse proxy، SSL، domain، payment method، CSP nonces). لا sollten أي تغييرات أمنية خطيرة دون اختبارات回归. ينبغي التعامل معه كمنصة عالية المخاطر أو استقبال مدفوعات إلكترونية قبل معالجة المخاطر المتوسطة وإجراء مراجعة/فحص مستقل.
