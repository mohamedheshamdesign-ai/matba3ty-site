# دليل النشر — Matba3ty

آخر تحديث: 2026-11-01

## 1. المتطلبات

| المتطلب | الحد الأدنى | ملاحظات |
| --- | --- | --- |
| Node.js | **24+** | ضروري لـ`node:sqlite` المدمج |
| نظام التشغيل | Linux VPS موصى به | Windows يعمل للتطوير، لكن الإنتاج على Linux أسهل |
| القرص | قرص **دائم** | قاعدة البيانات + الملفات المرفوعة |
| الذاكرة | 1 GB+ | 2 GB مريح للبناء |
| Reverse proxy | Nginx/Caddy | HTTPS + حدود الرفع + client IP |
| SSL | شهادة صالحة | كوكي الجلسة `Secure` في الإنتاج |

### ما لا يصلح

- **Vercel / serverless ephemeral**: نظام الملفات غير دائم، وSQLite سيُفقد. لا تنشر هناك.
- **Docker بلا volume**: نفس المشكلة.
- **عدة نسخ/عمليات متزامنة** على نفس SQLite بكثافة كتابة عالية.

## 2. المتغيرات

انسخ `.env.example` إلى `.env` (إنتاج) أو `.env.local` (تطوير):

```env
# اختياري: المسار الافتراضي var/matba3ty.db داخل المشروع
DATABASE_PATH=/var/lib/matba3ty/matba3ty.db

# مطلوب: خارج public/ وعلى قرص دائم
UPLOAD_DIR=/var/lib/matba3ty/uploads

# مطلوب في الإنتاج: 32+ حرفاً عشوائياً وثابتاً
SESSION_SECRET=<64 hex chars>

NEXT_PUBLIC_SITE_URL=https://www.matba3ty.store

# أصول إضافية مسموح لها بإرسال طلبات تغيير (مفصولة بفواصل).
# NEXT_PUBLIC_SITE_URL موثوق تلقائياً. أضف كل نطاق يخدم الموقع فعلاً
# (مثل النطاق بدون www إذا كان الموقع يعمل عليه). مطلوب في الإنتاج،
# وبدونه ترفض مسارات الطلب/العرض/السلة/الرفع الطلبات بـ403.
TRUSTED_ORIGINS=

# اختياري عند أول seed فقط
ADMIN_EMAIL=
ADMIN_PASSWORD=
ADMIN_NAME=مدير المطبعة

# حد رفع الملف الواحد بالميجابايت (1–100، الافتراضي 15)
MAX_UPLOAD_MB=15
```

### توليد السر

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> إذا غيّرت `SESSION_SECRET` ستُلغى صلاحية السلال/كوكيات الوصول القديمة. إذا لم يُضبط، يُنشأ سر احتياطي في `.data/session-secret` — يجب نسخه احتياطياً وعدم فقده.

### قاعدة الفشل السريع (Startup Validation)

عند بدء التشغيل في الإنتاج (`instrumentation.ts` → `lib/env-check.ts`) يفحص
التطبيق البيئة ويطبع تنبيهات/أخطاء. قواعد عملية:

- **خطأ (يوقف التشغيل في الإنتاج):** `SESSION_SECRET` قصير جداً، أو `NEXT_PUBLIC_SITE_URL` غير صالح/غير HTTPS، أو قيمة `TRUSTED_ORIGINS` غير صالحة.
- **تحذير (يبدأ التشغيل):** `SESSION_SECRET`/`NEXT_PUBLIC_SITE_URL`/`TRUSTED_ORIGINS` غير مضبوطة، أو مسارات نسبية.

### توليد السر

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> إذا غيّرت `SESSION_SECRET` ستُلغى صلاحية السلال/كوكيات الوصول القديمة. إذا لم يُضبط، يُنشأ سر احتياطي في `.data/session-secret` — يجب نسخه احتياطياً وعدم فقده.

### أمان الأصل (Origin)

مسارات `POST` العامة (`/api/orders`, `/api/quotes`, `/api/cart`, ورفع التصميم) تتحقق من `Origin`، ثم من `Referer` عند غيابه، وتقارنه بقائمة صريحة مبنية من `NEXT_PUBLIC_SITE_URL` و`TRUSTED_ORIGINS`. لا تُستخدم قيمة `Host` أو `X-Forwarded-Host` القادمة من الطلب لتقرير الثقة.

- في الإنتاج، اضبط `NEXT_PUBLIC_SITE_URL` على النطاق النهائي، وأضف أي نطاق بديل إلى `TRUSTED_ORIGINS`. بدون ذلك تُرفض طلبات الشراء/العرض/السلة/الرفع بـ`403 UNTRUSTED_ORIGIN`.
- في التطوير المحلي، عناوين loopback (`localhost`/`127.0.0.1`/`[::1]`) مسموحة تلقائياً.
- اجعل Nginx يمرّر `Host $host` ولا يثق بـ`X-Forwarded-Host` القادم من العميل. Server Actions في Next.js تفحص الأصل مقابل `Host`/`X-Forwarded-Host`، لذا سلامة هذين الرأسين شرط لأمانها أيضاً.

## 3. التثبيت والبناء

```bash
npm ci
npm run db:migrate
npm run db:seed       # أول مرة فقط: تصنيفات + منتجات عرض سعر
npm run admin:create  # تفاعلي، أو املأ ADMIN_* في البيئة
npm run build
```

- `db:seed` آمن التكرار لكنه لا يحدّث بيانات موجودة.
- `admin:create` يطلب البريد والاسم وكلمة مرور (10+ أحرف).
- لا تشغّل `db:demo` في الإنتاج إلا إذا أردت بيانات تجريبية بوضوح — وهي لا تُنشر.

### بدء التشغيل

```bash
NODE_ENV=production HOSTNAME=127.0.0.1 PORT=3000 npm start
```

- يتطلب وجود `node_modules` بعد `npm ci` والبناء.
- لا تستخدم `output: "standalone"` مع `next start`؛ المشروع لا يفعّلها.
- للتحقق السريع: `curl -I http://127.0.0.1:3000`.


## 4. systemd

`/etc/systemd/system/matba3ty.service`:

```ini
[Unit]
Description=Matba3ty store
After=network.target

[Service]
Type=simple
User=matba3ty
Group=matba3ty
WorkingDirectory=/opt/matba3ty
EnvironmentFile=/opt/matba3ty/.env
Environment=NODE_ENV=production
ExecStart=/usr/bin/node node_modules/next/dist/bin/next start -p 3000 -H 127.0.0.1
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ReadWritePaths=/var/lib/matba3ty /opt/matba3ty/.next/cache
UMask=0077

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now matba3ty
sudo systemctl status matba3ty
journalctl -u matba3ty -f
```

> لا تستخدم PM2 cluster أو عدة عمليات لنفس SQLite. عملية واحدة فقط. إن أردت التوفر، انقل قاعدة البيانات إلى Postgres أولاً.

## 5. Nginx + HTTPS

```nginx
server {
    listen 80;
    server_name www.matba3ty.store matba3ty.store;
    return 301 https://www.matba3ty.store$request_uri;
}

server {
    listen 443 ssl http2;
    server_name www.matba3ty.store;

    ssl_certificate     /etc/letsencrypt/live/www.matba3ty.store/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/www.matba3ty.store/privkey.pem;

    # 3 ملفات × 15MB + هامش
    client_max_body_size 50m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
```

```bash
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d www.matba3ty.store -d matba3ty.store
```

### مهم

- `X-Forwarded-For` يُضبط على `$remote_addr` (وليس `$proxy_add_x_forwarded_for`) حتى لا يزوّر العميل عنوانه؛ التطبيق يقرأ أول قيمة في الرأس.
- `client_max_body_size` يجب أن يغطي `MAX_UPLOAD_MB × 3`.
- لا تفعّل تخزين مؤقت عاماً للصفحات/الأسعار.
- `Secure` cookie يعمل تلقائياً لأن `NODE_ENV=production` — لا تستخدم HTTP للعملاء.

## 6. الأذونات

```bash
sudo useradd --system --home /opt/matba3ty --shell /usr/sbin/nologin matba3ty
sudo mkdir -p /var/lib/matba3ty/uploads
sudo chown -R matba3ty:matba3ty /opt/matba3ty /var/lib/matba3ty
sudo chmod 700 /var/lib/matba3ty /var/lib/matba3ty/uploads
```

- `var/uploads` و`var/matba3ty.db` **خارج** `public/` ومستثناة من Git.
- لا تخدم `/var/lib/matba3ty` عبر Nginx مطلقاً.
- الملفات تُكتب بصلاحية `0600` افتراضياً.

## 7. النسخ الاحتياطي والاستعادة

### ما يجب نسخه

1. قاعدة البيانات.
2. مجلد الرفع.
3. `.env` (أو سر الجلسة إن كان في `.data/`).

### SQLite بأمان مع WAL

لا تنسخ ملف `.db` يدوياً أثناء الكتابة — ملفات `-wal`/`-shm` قد تكون في الطريق. استخدم سكربت التطبيق (الذي يأخذ لقطة `VACUUM INTO` المتسقة مع WAL + فحص سلامة):

```bash
npm run db:backup                                  # ← ./var/backups/
npm run db:backup -- --dest /srv/backups           # ← وجهة مخصصة
npm run db:backup -- --database /var/lib/matba3ty/matba3ty.db

tar -czf /backups/uploads-$(date +%F-%H%M).tar.gz -C /var/lib/matba3ty uploads
```

أو إن وجد `sqlite3`:
```bash
sqlite3 /var/lib/matba3ty/matba3ty.db ".backup '/backups/matba3ty-$(date +%F-%H%M).db'"
```

> النسخ الاحتياطي لا يشمل مجلد الرفع تلقائياً — انسخه منفصلاً في كل نسخة، ثم أرسل كل شيء خارج الخادم.

### الاستعادة

1. **أوقف الخدمة أولاً** (SQLite لا تسمح بتبديل ساخن للملف).
2. استعد قاعدة البيانات والمرفقات:
   ```bash
   npm run db:restore -- --from ./var/backups/matba3ty-<date>.db
   ```
   يستبدل الملف ذرًّيًا + فحص سلامة قبل الإبلاغ بالنجاح.
3. تأكد من الملكية (`matba3ty:matba3ty`).
4. شغّل الخدمة، ثم:
   ```bash
   curl -f https://<domain>/api/health   # يجب أن يعيد status=ok
   ```
5. اختبر دخول الإدارة وصفحة طلب.

### جدول مقترح

- يومي: قاعدة + مرفقات.
- أسبوعي: نسخة خارج الخادم.
- اختبار استعادة شهري.
- احتفظ بنسخة قبل كل ترقية/استيراد.

## 7.1 مراقبة الصحة (Health)

- `GET /api/health` → `200 {"status":"ok", ...}` عند نجاح فحص قاعدة البيانات، `503` عند فشلها.
- لا يحتوي الرد على أسرار أو مسارات ملفات؛ الترويسة `cache-control: no-store`.
- وجّه أي مراقبة uptime/موازن حمل إلى `https://<domain>/api/health` وأنشئ تنبيهاً عند أي رد غير 200.
- الاستجابة هي `force-dynamic` فلا تُكاش من قبل CDN/Proxy أبداً.

## 8. الترقية

```bash
# نسخة احتياطية أولاً
git pull
npm ci
npm run db:migrate
npm run build
sudo systemctl restart matba3ty
```

- راجع `docs/TEST-REPORT.md` والاختبارات قبل النشر.
- لا تشغّل ترقيات قسرية (`--force`) أو تغييرات كبرى دون مراجعة.
- إذا تغيّر المخطط، أضف مسار ترقية صريحاً؛ لا تعتمد على `CREATE TABLE IF NOT EXISTS` وحده.

## 9. فحص بعد النشر

- [ ] `curl -f https://<domain>/api/health` يعيد `200` و`"status":"ok"` (وبدون أسرار/مسارات).
- [ ] `curl -I https://<domain>` يعيد 200/308.
- [ ] الصفحة الرئيسية عربية RTL وتظهر الشعار.
- [ ] `/products` يعرض المنتجات المنشورة.
- [ ] `/admin/login` يعمل، والدخول ينشئ كوكي `Secure`.
- [ ] `/admin/settings` يحفظ ويظهر في المتجر.
- [ ] رفع ملف تجريبي يعمل، ثم يُنزَّل من الإدارة فقط.
- [ ] إنشاء عرض سعر تجريبي يظهر في `/admin/quotes`.
- [ ] `SESSION_SECRET` ثابت بعد إعادة التشغيل.
- [ ] نسخة احتياطية تجريبية نجحت واستُعيدت (يدوياً أو عبر `npm run db:backup` / `db:restore`).
- [ ] لا تظهر صفحات `/admin` أو `/order` في البحث (`noindex`).

## 10. قائمة أمان قبل الإطلاق

- [ ] HTTPS إجباري وHSTS (إن أمكن).
- [ ] `SESSION_SECRET` عشوائي 32+ بايت، غير مكرر.
- [ ] كلمة مرور مدير قوية، وحساب واحد على الأقل.
- [ ] `UPLOAD_DIR` و`DATABASE_PATH` خارج `public/`.
- [ ] صلاحيات الملفات 600/700.
- [ ] Nginx يمرر `X-Forwarded-For`.
- [ ] Firewall يغلق كل المنافذ عدا 80/443/SSH.
- [ ] SSH بمفاتيح فقط، وتعطيل root إن أمكن.
- [ ] نسخ احتياطي آلي + اختبار استعادة.
- [ ] مراجعة البيانات التجريبية وحذفها/إخفاؤها.
- [ ] أرقام التواصل وسياسات الشحن/الدفع مؤكدة من المالك.
- [ ] اختبار رحلة طلب كاملة وحذف بيانات الاختبار.

## 11. استكشاف الأخطاء

| العرض | السبب المحتمل | الحل |
| --- | --- | --- |
| `Cannot find module 'node:sqlite'` | Node أقدم من 24 | رقّ إلى Node 24+ |
| `SQLITE_BUSY` | كتابة متزامنة/عمليات متعددة | عملية واحدة، WAL، `busy_timeout` |
| فقدان الطلبات بعد إعادة النشر | مسار قاعدة غير دائم | مسار مطلق على قرص دائم |
| الكوكي لا يعمل | HTTP في الإنتاج | استخدم HTTPS |
| رفع الملفات يفشل بحجم كبير | Nginx `client_max_body_size` | ارفعه إلى 50m+ |
| كل المستخدمين يظهرون بنفس IP | غياب `X-Forwarded-For` | اضبط الهيدر في Nginx |
| `/admin` يعيد توجيه دائماً | سر جلسة تغيّر/كوكي محذوف | ثبّت `SESSION_SECRET` وسجّل الدخول |
| الأسعار لا تظهر | قاعدة غير منشورة/ناقصة | راجع `/admin/pricing` والفحص |
| الملفات لا تُنزَّل | كوكي وصول/جلسة مفقودة | سجّل الدخول أو ابحث عن الطلب بالهاتف |

---

# Phase G — Reliability, CI, Backup, Restore, Monitoring (English add-on, 2026-11-05)

Phase G delivered production-reliability engineering without changing any
business logic, security control, or customer workflow.

- **CI:** New GitHub Actions workflow at `.github/workflows/ci.yml` (push to
  `main` + pull requests). Runs on `ubuntu-latest` with Node 24: checkout,
  setup-node, `npm ci`, typecheck, lint, unit tests, production build,
  HTTP E2E (`npx tsx scripts/e2e.ts`), browser tests (Chromium via
  `npx playwright install --with-deps chromium`, then `npx playwright test`),
  and `npm audit --omit=dev`. No deploy step; isolated test databases only.
- **Backup/restore hardening:** `lib/backup.ts` now cleans up temporary files
  on failure during backup and restore; automated tests cover missing backup
  refusal, failed-restore safety, and stale WAL/SHM sidecar removal.
- **Structured logging:** new `lib/logger.ts` emits single-line JSON events;
  wired into `scripts/backup-db.ts`.
- **Health/failure handling:** contract verified and unchanged; failure
  guarantees (idempotency, transactions, fail-safe rate limits) preserved.

Full Phase G final report: delivered in English with baseline findings,
implementations, exact test results, and remaining operational requirements.
