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
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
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

- `X-Forwarded-For` ضروري لعمل `clientIp` وrate limit.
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

## 7. النسخ الاحتياطي

### ما يجب نسخه

1. قاعدة البيانات.
2. مجلد الرفع.
3. `.env` (أو سر الجلسة إن كان في `.data/`).

### SQLite بأمان

مع WAL لا تنسخ الملف أثناء الكتابة فقط. الأفضل:

```bash
sqlite3 /var/lib/matba3ty/matba3ty.db ".backup '/backups/matba3ty-$(date +%F-%H%M).db'"
tar -czf /backups/uploads-$(date +%F-%H%M).tar.gz -C /var/lib/matba3ty uploads
```

أو أوقف الخدمة مؤقتاً وانسخ `matba3ty.db` و`-wal` و`-shm` معاً.

### الاستعادة

1. أوقف الخدمة.
2. استعد قاعدة البيانات والمرفقات.
3. تأكد من الملكية (`matba3ty:matba3ty`).
4. شغّل الخدمة واختبر دخول الإدارة وصفحة طلب.

### جدول مقترح

- يومي: قاعدة + مرفقات.
- أسبوعي: نسخة خارج الخادم.
- اختبار استعادة شهري.
- احتفظ بنسخة قبل كل ترقية/استيراد.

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

- [ ] `curl -I https://<domain>` يعيد 200/308.
- [ ] الصفحة الرئيسية عربية RTL وتظهر الشعار.
- [ ] `/products` يعرض المنتجات المنشورة.
- [ ] `/admin/login` يعمل، والدخول ينشئ كوكي `Secure`.
- [ ] `/admin/settings` يحفظ ويظهر في المتجر.
- [ ] رفع ملف تجريبي يعمل، ثم يُنزَّل من الإدارة فقط.
- [ ] إنشاء عرض سعر تجريبي يظهر في `/admin/quotes`.
- [ ] `SESSION_SECRET` ثابت بعد إعادة التشغيل.
- [ ] نسخة احتياطية تجريبية نجحت واستُعيدت.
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
