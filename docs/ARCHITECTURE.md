# معمارية المشروع — Matba3ty

آخر تحديث: 2026-11-01

## 1. نظرة عامة

```text
متصفح (React 19 / RTL)
   │  Server Components + Server Actions + مسارات API
   ▼
Next.js 16.4.3 (App Router, Node.js runtime)
   │
   ├── lib/pricing      محرك الحاسبة + خدمة التسعير على الخادم
   ├── lib/cart         سلة موقعة في كوكي
   ├── lib/orders       الطلبات والدفع والحالات
   ├── lib/quotes       عروض الأسعار والمرفقات
   ├── lib/auth         scrypt + جلسات + صلاحيات + تدقيق
   ├── lib/uploads      تخزين خاص وتحقق من الملفات
   └── lib/db.ts        SQLite (node:sqlite)
          │
          ├── var/matba3ty.db      (قاعدة البيانات)
          └── var/uploads/          (ملفات العملاء — خاصة)
```

لا توجد خدمة خارجية إلزامية. لا ORM ولا قاعدة بيانات مُدارة. هذا يبسّط التشغيل لكنه يفرض Node.js 24+ وقرصاً دائماً.

## 2. التقنيات

| الطبقة | التقنية |
| --- | --- |
| الإطار | Next.js 16.4.3 (App Router, Turbopack build) |
| الواجهة | React 19.2.8، Tailwind CSS 4، lucide-react |
| اللغة | TypeScript 5 |
| قاعدة البيانات | SQLite عبر `node:sqlite` (Node 24) |
| الحساب | `decimal.js@10.4.3` بدقة 50 خانة و`ROUND_HALF_UP` |
| الاختبارات | `node:test` عبر `tsx` |
| الهوية | خط IBM Plex Sans Arabic، RTL، توكنات `app/globals.css` |

## 3. بنية المجلدات

```text
app/
  (store)/                 واجهة المتجر (Layout عربي + هيدر/فوتر)
    page.tsx               الرئيسية
    products/              القائمة + صفحة المنتج
    search/                البحث
    cart/                  السلة + Server Actions
    checkout/              إتمام الطلب
    order/                 صفحة الطلب + lookup
    quote/                 نموذج عرض السعر + صفحة المتابعة
    about|design|business|contact|privacy|terms/
  admin/
    login/                 دخول مستقل
    (dashboard)/           محمي بواسطة requireUser
      orders|quotes|products|pricing|settings|audit/
  api/
    price|cart|orders|quotes|admin/attachments|orders/[number]/design/
components/                مكوّنات واجهة قابلة لإعادة الاستخدام
lib/                       منطق الخادم (لا يُستورد في Client إلا الأنواع/المال)
lib/pricing/               المحرك + الأنواع + الخدمة
scripts/                   migrate, seed, demo import, create-admin
tests/                     اختبارات العقد والتطابق
reference/                 الحاسبة الأصلية وبيانات الاستخراج
docs/                      التوثيق التشغيلي
var/                       بيانات محلية (مستثناة من Git)
```

## 4. حدود الخادم/العميل

- كل قراءة/كتابة حساسة تحدث في Server Components أو Server Actions أو Route Handlers.
- `components/product-configurator.tsx` عميل: يجمع الاختيارات ويرسلها إلى `/api/price` و`/api/cart`.
- لا يُقبل سعر من العميل. لا يوجد حقل سعر في السلة أو الطلب القادم من المتصفح.
- `manualPrice` و`paperPriceOverride` ممنوعة على مسار العميل عبر `sanitizeCustomerInput`، ومتاحة فقط لمسار الإدارة عند الحاجة.
- الأسعار تُخزَّن كأعداد صحيحة بالقرش (`*_cents`) مع نصوص عشرية دقيقة في لقطة التسعير.

## 5. نموذج البيانات

| الجدول | الغرض |
| --- | --- |
| `settings` | إعدادات الموقع والتواصل والشحن والدفع والعملة |
| `categories` | تصنيفات المتجر |
| `products` | المنتجات، الربط بقاعدة تسعير، `pricing_mode` |
| `pricing_rules` | إعدادات التسعير، الحالة (draft/published)، النسخة |
| `papers` + `paper_prices` | الورق وأسعاره بتاريخ سريان |
| `machines` | قواعد الزنكات والطباعة (JSON) |
| `finishing_ops` | التشطيبات والشرائح (JSON) |
| `price_tables` | جداول أسعار البيع/التكلفة حسب الكمية |
| `rounding_policies` | سياسات التقريب والشرائح |
| `orders` + `order_items` | الطلب، لقطة التسعير العامة والداخلية |
| `order_status_history` | سجل تغييرات الحالة |
| `payments` | مدفوعات يدوية (البنية موجودة؛ لا بوابة دفع) |
| `quote_requests` | عروض الأسعار وردود الإدارة |
| `attachments` | مرفقات الطلب/العرض مع SHA-256 |
| `users` + `sessions` | الإدارة والجلسات |
| `audit_log` | أفعال الإدارة الحساسة |

### ملاحظات على البيانات

- جميع التواريخ UTC بصيغة ISO.
- `PRAGMA journal_mode = WAL` و`foreign_keys = ON` و`busy_timeout = 5000`.
- الترقية الحالية `PRAGMA user_version = 1`؛ لا يوجد نظام migrations متعدد النسخ بعد. أي تغيير مخطط مستقبلي يحتاج مسار ترقية صريح.
- `attachments` يشير إلى `orders` أو `quote_requests`؛ لا حذف تلقائي للملف من القرص عند حذف السجل.

## 6. تدفقات رئيسية

### حساب سعر

```text
ProductConfigurator
  → POST /api/price {productId, quantity, options}
  → rate limit
  → parsePricingOptions (مفاتيح مسموحة فقط)
  → calculateProductPrice
      → المنتج نشط؟ pricing_mode = direct؟
      → قاعدة منشورة مرتبطة؟
      → buildEngineConfig (settings + paper + machine + finishing + table + rounding)
      → sanitizeCustomerInput
      → pricingEngine.calculate
  → toPublicPrice (إخفاء أخطاء الإعداد كـ PRICING_INCOMPLETE)
```

### إضافة للسلة

`POST /api/cart` يتحقق أن المنتج `direct` وله قاعدة منشورة، يعيد الحساب، ثم يضيف `{productId, quantity, options}` فقط إلى كوكي `mtb_cart` موقّع HMAC.

### إتمام الطلب

```text
POST /api/orders
  → حد 6 محاولات / 10 دقائق
  → قراءة السلة الموقعة
  → priceCart (إعادة حساب كل سطر)
  → createOrder داخل transaction
      → شحن flat أو quote
      → لقطة public/internal pricing لكل سطر
      → access token عشوائي يُخزَّن SHA-256
  → grantOrderAccess (كوكي وصول)
```

### عرض السعر

`POST /api/quotes` (multipart) يتحقق من الحقول، يحفظ حتى 3 ملفات، ينشئ العرض، يربط المرفقات، ويمنح كوكي وصول. أي فشل بعد الحفظ ينظف الملفات.

### رفع تصميم لطلب

`POST /api/orders/[number]/design` يتطلب جلسة إدارة أو كوكي وصول مطابق. الملفات تُخزَّن باسم UUID في `var/uploads` وتُنزَّل عبر مسار مصرح فقط.

## 7. الأمان

| الجانب | الإجراء |
| --- | --- |
| كلمات المرور | `crypto.scrypt` (N=16384, r=8, p=1) + ملح عشوائي |
| الجلسات | رمز عشوائي 32 بايت، يُخزَّن SHA-256، صلاحية 7 أيام |
| كوكي الجلسة | `mtb_session`، HttpOnly، SameSite=Lax، Secure في الإنتاج |
| الصلاحيات | فحص في كل صفحة/إجراء خادم؛ `requireAdmin` للنشر والإعدادات |
| السلة/الوصول | HMAC-SHA256 عبر `SESSION_SECRET` |
| الرفع | امتداد + MIME + بصمة أول 8 بايت، اسم عشوائي، 0600 |
| الملفات | خارج `public/`، تنزيل عبر مسار يتحقق من الملكية/الجلسة |
| الهيدرز | nosniff، DENY frame، referrer policy، permissions policy |
| Rate limiting | في الذاكرة: السعر 90/دقيقة، السلة 40/دقيقة، الطلب 6/10د، العرض 5/10د |
| التدقيق | `audit_log` لتغييرات الطلبات/العروض/المنتجات/القواعد/الإعدادات |
| فهارس البحث | صفحات الإدارة `noindex`، الطلب/العرض `noindex` |

### قيود أمنية معروفة

- Rate limit في ذاكرة العملية الواحدة؛ مع عدة عمليات/خوادم يلزم حد على Nginx أو مخزن مشترك.
- لا CSRF token منفصل؛ يعتمد على SameSite=Lax + Server Actions. راجع قبل إضافة تكاملات خارجية.
- لا 2FA ولا إدارة جلسات/إبطال شامل من الواجهة.
- لا فحص فيروسات للملفات؛ الاعتماد على النوع والبصمة والحجم والتخزين الخاص.
- لا CSP صارمة بعد.
- النسخ الاحتياطي مسؤولية التشغيل.

## 8. التسعير: حدود المسؤولية

- `lib/pricing/engine.ts` لا يعرف قاعدة البيانات. مدخلات/مخرجات نقية.
- `lib/pricing/service.ts` يحمّل البيانات، يتحقق من النشر، ينقي مدخلات العميل، ويترجم الأخطاء.
- `lib/orders.ts` يعيد الحساب مرة أخرى عند الإنشاء، ويحفظ لقطة كاملة للسعر العام والداخلي والنسخة.
- تعديل قاعدة منشورة عبر الإدارة يعيدها `draft` ويزيد `version`، فلا يتغير سعر منتجات منشورة دون إجراء واعٍ.
- لا يوجد محرر رسومي للورق/الجداول بعد؛ تُدار عبر SQL/سكربتات ثم تُربط بالقاعدة.

## 9. الأداء والتشغيل

- كل صفحات المتجر والإدارة تقريباً ديناميكية (`force-dynamic`) لأنها تقرأ SQLite/الجلسات.
- SQLite مناسب لحجم مطبعة صغيرة/متوسطة مع WAL، لكنه ليس لتزامن كتابة عالٍ.
- البناء الإنتاجي قياسي ويُشغَّل بـ`npm start` (بدون `output: "standalone"`).
- لا caching عام للأسعار؛ `cache-control: no-store` على مسارات API.
- التخزين والنسخ الاحتياطي يشملان `var/` و`.data/` إن استُخدم سر الجلسة الاحتياطي.

## 10. قابلية التوسعة

- إضافة استيراد Excel حقيقي: اكتب سكربت تحقق/تحويل ثم أدخل الصفوف كـ `is_sample = 0` بعد مراجعة المالك.
- إضافة واجهات إدارة للورق/الجداول: استخدم نفس `mapPaper`/`validatePricingRule`.
- إضافة بوابة دفع: أنشئ تكامل خادم مستقل، ولا تعتمد على حالة دفع يرسلها العميل.
- إضافة S3: استبدل `lib/uploads.ts` بواجهة تخزين، مع الحفاظ على التحقق والمسار المصرح.
- إضافة بريد: أرسل إشعاراً بعد نجاح المعاملة، ولا تجعل فشل البريد يفشل الطلب.
