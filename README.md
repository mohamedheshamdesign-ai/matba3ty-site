# مطبعتي — Matba3ty

متجر طباعة عربي (RTL-first) مبني على Next.js 16 وSQLite، مع تسعير يُحسب على الخادم أو يتحول إلى طلب عرض سعر عند نقص البيانات.

> **الحالة:** تطبيق عامل للاختبار الداخلي. لا توجد أسعار حقيقية منشورة، ولا بيانات تواصل مؤكدة. راجع [`docs/PROJECT-STATUS.md`](docs/PROJECT-STATUS.md) قبل أي إطلاق.

## المتطلبات

- **Node.js 24+** (يستخدم `node:sqlite` المدمج)
- قرص دائم في الإنتاج (قاعدة البيانات + الملفات)
- npm

## تشغيل سريع

```bash
npm ci
cp .env.example .env.local   # عدّل القيم
npm run db:migrate
npm run db:seed
npm run admin:create
npm run dev
```

على Windows/PowerShell استخدم `npm.cmd`:

```powershell
npm.cmd run dev
```

- المتجر: <http://localhost:3000>
- الإدارة: <http://localhost:3000/admin>
- إن لم يوجد حساب مدير، تظهر تعليمات `npm run admin:create` في صفحة الدخول.

## المتغيرات

انسخ `.env.example`. أهمها:

| المتغير | الوصف |
| --- | --- |
| `DATABASE_PATH` | مسار SQLite (افتراضي `var/matba3ty.db`) |
| `UPLOAD_DIR` | مجلد الرفع الخاص (افتراضي `var/uploads`) |
| `SESSION_SECRET` | سر توقيع الكوكيات، 32+ بايت، **مطلوب في الإنتاج** |
| `NEXT_PUBLIC_SITE_URL` | رابط الموقع للـsitemap/canonical |
| `MAX_UPLOAD_MB` | حد الملف الواحد (1–100، افتراضي 15) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | اختياري لأول `db:seed` فقط |

## الأوامر

| الأمر | الوظيفة |
| --- | --- |
| `npm run dev` | تطوير |
| `npm run build` | بناء إنتاجي |
| `npm start` | تشغيل البناء |
| `npm run typecheck` | فحص TypeScript |
| `npm run lint` | ESLint |
| `npm test` | اختبارات `node:test` |
| `npm run test:e2e` | بناء + فحص HTTP شامل على قاعدة مؤقتة |
| `npm run test:browser` | بناء + اختبارات متصفح حقيقية (Playwright، سطح مكتب + جوال) |
| `npm run db:migrate` | إنشاء/تهيئة قاعدة البيانات |
| `npm run db:seed` | تصنيفات + منتجات أساسية (عرض سعر) |
| `npm run db:demo` | بيانات تجريبية غير منشورة (`demo-*`) |
| `npm run db:backup` | لقطة متسقة مع WAL + فحص سلامة (`./var/backups/`) |
| `npm run db:restore -- --from <ملف>` | استعادة نسخة بعد إيقاف الخادم (مع فحص سلامة) |
| `npm run admin:create` | إنشاء مدير تفاعلياً |

## البنية

```text
app/(store)/     المتجر: الرئيسية، المنتجات، السلة، الطلب، العروض، الصفحات
app/admin/       الدخول ولوحة الإدارة
app/api/         health, price, cart, orders, quotes, uploads/downloads
lib/pricing/     محرك الحاسبة + خدمة التسعير
lib/             DB، auth، cart، orders، quotes، uploads، settings، money، env-check، health، backup
instrumentation.ts  التحقق من البيئة عند بدء التشغيل
deploy/          قالب Nginx المرجعي (`nginx.conf.example`)
scripts/         migrate, seed, demo import, create-admin, inspect-db, backup-db, e2e
tests/           تطابق المحرك + المال + auth + طلبات + تسعير + رفع + صلاحيات + تصنيفات + Origin/CSRF + البيئة + الصحة + النسخ الاحتياطي + حدود المعدل وقفل الدخول + دورة حياة الطلب/العرض (وحدات + متصفح)
reference/       الحاسبة الأصلية وملفات Excel (مرجع ثابت)
docs/            التوثيق الكامل
```

## قواعد مهمة

1. **لا أسعار من العميل.** كل سعر يُحسب على الخادم ويعاد التحقق عند الطلب.
2. **لا بيانات تجريبية منشورة.** `demo-product` و`demo-rule` مسودات/عينة.
3. **منتج بلا تسعير مكتمل = عرض سعر**، وليس سعر صفر أو «يبدأ من».
4. **الحاسبة الأصلية مرجع.** `reference/Print-Calc.html` لا يُعدّل؛ `tests/engine-parity.test.ts` يثبت التطابق.
5. **لا ترفع `var/` أو `.env` إلى Git.**
6. **الإنتاج يحتاج قرصاً دائماً.** Vercel/serverless غير مناسب.
7. **بيانات التسعير تُدار من `/admin/pricing/data`** (admin فقط، مع تدقيق)، لا بتعديل SQL يدوي.
8. **طريقة تسعير المنتج قرار مدير.** الموظف يعدّل بيانات المنتج، لكن `pricing_mode` وربط القاعدة للمدير فقط.
9. **التصنيف الفارغ لا يُعلن.** الرئيسية/التذييل/الـsitemap تعرض التصنيفات ذات المنتجات المنشورة فقط.
10. **مسارات التغيير العامة تفحص الأصل.** `/api/orders`, `/api/quotes`, `/api/cart`, والرفع ترفض غير الموثوق بـ403؛ اضبط `TRUSTED_ORIGINS` في الإنتاج.
11. **دورة حياة صارمة.** انتقالات الطلب/العرض تُفحص على الخادم، والملاحظة الداخلية لا تظهر للعميل، وتحويل العرض إلى طلب idempotent ولقطته السعرية ثابتة.

## التوثيق

- [مراجعة المشروع](docs/PROJECT-AUDIT.md)
- [الخطة](docs/PROJECT-PLAN.md)
- [الحالة](docs/PROJECT-STATUS.md)
- [خطة الإكمال](docs/COMPLETION-PLAN.md)
- [دليل النشر (بالعربية)](docs/DEPLOYMENT-AR.md) · [بالإنجليزية](docs/DEPLOYMENT.md)
- [القرارات](docs/DECISIONS.md)
- [المعمارية](docs/ARCHITECTURE.md)
- [محرك التسعير](docs/PRICING-ENGINE.md)
- [مراجعة الأمان](docs/SECURITY-REVIEW.md)
- [استيراد البيانات](docs/DATA-IMPORT.md)
- [النشر](docs/DEPLOYMENT-AR.md)
- [دليل المالك](docs/OWNER-MANUAL-AR.md)
- [تقرير الاختبارات](docs/TEST-REPORT.md)

## التحقق

```bash
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run test:browser
npm run build
```

النتيجة الحالية: كلها ناجحة (74/74 اختبار وحدة/تكامل، 23/23 فحص HTTP، 46/46 اختبار متصفح، بناء 49 مساراً). التفاصيل في تقرير الاختبارات.

## الترخيص

خاص — جميع الحقوق محفوظة لمالك المشروع.
