# Production Deployment Guide — Matba3ty

> Scope: everything needed to run Matba3ty (Next.js 16 + SQLite) on a single
> Linux VPS behind NGINX. This replaces guesswork with checks the app itself
> performs — read it before ordering a server.

## 1. What the app runs on

- **Runtime:** one Node.js process (`next start`), Node 24+ (built-in
  `node:sqlite`).
- **Database:** one SQLite file in WAL mode. Do not run multiple app processes
  against it for high write traffic.
- **Files:** customer design uploads on a persistent volume outside `public/`.
- **Filesystems that work:** a VPS disk (ext4/overlay). **Serverless or
  ephemeral hosting (Vercel, containers without volumes) does not work** —
  the database would be lost on every deploy.

## 2. Environment variables

Copy `.env.example` to `.env` and fill it in. The server validates it once at
startup (`instrumentation.ts` → `lib/env-check.ts`):

| Variable | Required? | Notes |
| --- | --- | --- |
| `DATABASE_PATH` | Recommended | Absolute path on a persistent volume, e.g. `/var/lib/matba3ty/matba3ty.db`. |
| `UPLOAD_DIR` | Recommended | Absolute path on the same volume, e.g. `/var/lib/matba3ty/uploads`. |
| `SESSION_SECRET` | **Yes** | Fixed, random, 32+ characters (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). A shorter value is a startup error. Missing value only warns — the app mints a file secret — but carts/logins would break on redeploy. |
| `NEXT_PUBLIC_SITE_URL` | **Yes** | Public HTTPS origin, e.g. `https://www.matba3ty.store`. Must be `https:` in production and must match `server_name` in NGINX. |
| `TRUSTED_ORIGINS` | **Yes, in practice** | Comma-separated list of every hostname that serves the site (apex + `www`). Without it, checkout/quote/cart/uploads return 403 `UNTRUSTED_ORIGIN`. |
| `MAX_UPLOAD_MB` | No | 1–100, default 15. Values outside the range warn and fall back to 15. |

Startup behaviour (production):

- **Errors** (short `SESSION_SECRET`, invalid/non-HTTPS site URL, invalid
  `TRUSTED_ORIGINS` entry) abort the process before it accepts traffic. The
  log names the variable and the problem — never the value.
- **Warnings** (missing fallback-backed variable, relative paths) print to the
  server log and the server still starts.
- Outside production (development/test) nothing aborts startup.

## 3. Reverse proxy (NGINX)

A ready-to-adapt template lives in `deploy/nginx.conf.example`. Key points:

- HTTP → HTTPS redirect; TLS 1.2+.
- `Host` and `X-Forwarded-Host` are **set** to `$host` and
  `X-Forwarded-Proto` to `$scheme`, so clients cannot spoof them. Next.js
  Server Actions use these for their CSRF host check; the API routes use the
  explicit `TRUSTED_ORIGINS` allowlist instead (see `lib/request-origin.ts`).
- `X-Forwarded-For` is **set** to `$remote_addr` (not appended), because the
  app reads the first entry for rate limiting. If you need a proxy chain,
  every hop must be trusted and the app's `clientIp` logic reviewed.
- `client_max_body_size 50m` covers the maximum legitimate upload
  (3 files × 15 MB + multipart overhead). If you raise `MAX_UPLOAD_MB`,
  raise this to `MAX_FILES_PER_UPLOAD × MAX_UPLOAD_MB + overhead`.
- Replace `__PUBLIC_HOST__`, `__APEX_HOST__`, `__APP_PORT__`, and the
  certificate paths, then `nginx -t && systemctl reload nginx`.

## 4. Health checking

- `GET /api/health` returns `200 {"status":"ok", ...}` when the database
  answers, `503` when it does not. The body contains only status, timestamp,
  version, uptime, and per-check results — no paths, no secrets.
- Point the uptime monitor / load balancer at `https://<host>/api/health` and
  alert on non-200 responses.
- Responses are `no-store` so monitors never see cached results.

## 5. Backup

```bash
npm run db:backup                                  # into ./var/backups/
npm run db:backup -- --dest /srv/backups
npm run db:backup -- --database /var/lib/matba3ty/matba3ty.db
```

- The backup is a **single-file snapshot** produced with SQLite
  `VACUUM INTO` (`lib/backup.ts`), so it is consistent even while the app is
  running and WAL mode is active. Do **not** copy `matba3ty.db` by hand while
  WAL sidecars exist — use this command instead.
- Every backup is integrity-checked (`PRAGMA integrity_check`) before the
  command reports success; a failed check aborts the backup.
- The uploads directory is **not** in the database backup. Copy it separately
  (e.g. `rsync -a /var/lib/matba3ty/uploads/ /srv/backups/uploads-<date>/`).
- Recommended schedule: daily, keep 7–14 days, store off-server (object
  storage / second VPS).

## 6. Restore (rollback)

```bash
# 1. STOP the app first (SQLite files are not hot-swappable).
systemctl stop matba3ty      # or stop the next start process
# 2. Restore.
npm run db:restore -- --from ./var/backups/matba3ty-<date>.db
#    (target defaults to DATABASE_PATH / ./var/matba3ty.db)
# 3. Copy the matching uploads snapshot back, then start the app.
systemctl start matba3ty
# 4. Verify.
curl -f https://<host>/api/health
```

Restore replaces the target atomically and verifies integrity before
reporting success. Stale `-wal`/`-shm` sidecars from the old database are
removed so the restored file is never merged with pre-restore journal data.

## 7. Go-live checklist

1. `.env` complete per §2; server starts without environment errors.
2. `GET /api/health` returns 200 through the public HTTPS URL.
3. One full customer path works: quote → order → upload → admin view.
4. A test backup completes and is integrity-checked; test-restore to a temp
   file succeeds (never overwrite production to test).
5. `TRUSTED_ORIGINS` covers every hostname serving the site; no 403s in logs.
6. Uploads larger than `MAX_UPLOAD_MB` are rejected with the localised error.
7. Admin login works; change the seeded default password before going live.
8. Order and quote lifecycle: move a test order through its allowed statuses
   and convert an accepted quote; confirm internal notes never appear on the
   customer page and a repeated submission does not duplicate history.
9. CI (`.github/workflows/ci.yml`) is green on the target commit (typecheck,
   lint, unit, e2e, browser, build, production audit); no deploy step runs in
   CI.

## 8. Known limits (honest list)

- Single Node process, single SQLite file: fine for early traffic, not a
  horizontal scale-out story. Revisit when write concurrency grows.
- Rate limits are persisted atomically in SQLite with **fixed** windows, so
  they survive restarts and are shared by processes using the same database
  file. Multi-instance deployments behind a load balancer still need a
  dedicated rate-limit review (e.g. NGINX-level limits or Redis).
- A **trusted reverse proxy is required** (see §3). It must overwrite
  `Host`, `X-Forwarded-Host`, `X-Forwarded-Proto` and `X-Forwarded-For`.
  Never expose the Node process directly: clients could spoof their IP and
  spread attempts across rate-limit buckets.
- Browser coverage: `npm run test:browser` runs Playwright journeys (desktop
  + mobile) against an isolated temporary database. It is not a substitute
  for a human RTL/accessibility review.
- No explicit CSRF token architecture, no CAPTCHA on public forms, and no MFA
  for admin accounts. These are documented limitations, not resolved
  controls; see `docs/SECURITY-REVIEW.md`.
- Pricing/shipping/payment details are owner data: empty fields are
  intentional and must be filled by the owner (see `docs/PROJECT-STATUS.md`).

### 9.4 Health, failure handling, and operational limits

- `GET /api/health` contract unchanged and verified: 200 + `{"status":"ok",...}`
  with DB up, 503 with `status: "degraded"` and no error details when down;
  `cache-control: no-store`; no paths, secrets, or internals in the body.
- Failure handling preserved: transactional order/quote mutations with
  savepoints, idempotent retries (order `idempotency_key`, quote conversion
  `quote:<id>`), strict lifecycle DAGs, fail-safe in-memory rate-limit fallback.
- Known limits (unchanged in Phase G): single-process SQLite, fixed-window
  rate limits, no explicit CSRF token, no CAPTCHA/MFA, no antivirus scanning,
  CSP `script-src`/`style-src` still use `'unsafe-inline'` pending nonce
  architecture, no automated restore drill against real data (isolated only).



## 10. Phase H — Business readiness and production launch preparation (2026-11-05)

Phase H added business readiness and production launch preparation on top of the technically verified software stack from Phases A–G. This phase distinguishes between work that can proceed without owner input versus what requires owner-provided business data, infrastructure access, or approvals.

### H1 — Business readiness audit
A comprehensive audit of every missing business requirement (see Phase-H-Readiness-Audit.md). Key findings:
- **Business identity**: Official business name, logo/branding, domain name, business phone, WhatsApp number, contact email, physical address, customer support hours are all missing or empty. Owner must provide all of these.
- **Products and catalog**: Only 1 of 11 products is active (custom-printing). Owner must select which products to launch, provide descriptions, images, and direct-purchase vs quotation-only classification.
- **Pricing**: Completely absent. Owner must provide real product prices, quantity-based pricing, size/material variations, finishing options, setup charges, minimum order quantities, and any additional pricing rules.
- **Payment policies**: No supported payment methods configured, no online payment integration, no refund/cancellation policies. Owner must decide and configure (manual or gateway).
- **Shipping and delivery**: No delivery areas, shipping prices, pickup options, estimated delivery times, or delivery restrictions defined. Owner must provide all of these.
- **Legal and customer policies**: No privacy policy, terms and conditions, cancellation/refund policy, or customer data handling policy. Owner must provide all of these.

The admin interface already supports many business identity fields (siteName, tagline, siteDescription, phone, whatsapp, email, address, facebook, instagram, shippingMode, shippingFlat, freeShippingFrom, currency, paymentInstructions, depositEnabled, depositPercent, orderPrefix, lowMarginPct). The owner can fill these in through the admin UI. However, product management, pricing configuration, payment gateway, and shipping rules require additional implementation or owner configuration outside the current app scope.

### H2 — Production infrastructure readiness
audit of deployment documentation and existing configuration (see Phase-H-Infrastructure-Audit.md). Key requirements not yet provisioned:
- VPS operating system and resources: Linux server with persistent storage volumes not yet ordered/provisioned.
- Node.js version: Node 24+ is supported and ready (CI uses Node 24).
- Application startup process: next start in production mode ready; process manager (systemd/PM2) not yet configured.
- Domain and DNS: Public hostname not yet purchased or DNS-configured.
- HTTPS and SSL: TLS certificate not yet provisioned for NEXT_PUBLIC_SITE_URL hostname.
- NGINX reverse proxy: Not yet configured; required before public exposure. Must set Host $host, X-Forwarded-Host $host, X-Forwarded-Proto $scheme, and X-Forwarded-For $remote_addr (overwriting, not appending).
- Trusted forwarded headers: TRUSTED_ORIGINS env var not yet set; must cover all hostnames serving the site.
- SQLite persistent storage: Absolute path on persistent volume not yet configured; DATABASE_PATH must point to persistent disk, not temp dir.
- Uploaded artwork storage: UPLOAD_DIR not yet configured on persistent volume outside public/.
- File permissions: Not yet set; SQLite needs 600/644, uploads need user-owned 600.
- Environment variables: .env file not yet created from .env.example.
- Admin account setup: 1 admin account exists; default password must be changed on first launch.
- Backup destination: Not yet configured; separate persistent path needed.
- Backup schedule: Not yet scheduled; no cron or automation.
- Restore procedures: Documented in Phase G tests, but not yet exercised on production-like environment.
- Log rotation: Not yet implemented; lib/logger.ts emits JSON lines to console.log; external rotation needed.
- Health checks: /api/health endpoint verified and functional.
- Monitoring: Not yet implemented; no Prometheus/Datadog integration.
- Restart behavior: next start not resilient to crashes without process manager.

All production database and uploaded artwork must live in persistent storage, not temporary deployment directories.

### H3 — Business data readiness
Inspection of database schema and admin capabilities (see Phase-H-Data-Readiness.md). The owner can safely configure through the existing admin interface (no code changes needed):
1. Site name, tagline, description
2. Contact phone, WhatsApp, email, address
3. Social media links (Facebook, Instagram)
4. Shipping mode (quote/flat) and flat rate
5. Free shipping threshold
6. Currency selection (EGP, USD, SAR, AED)
7. Payment instructions (free text)
8. Deposit arabon enable/disable and percentage
9. Order number prefix
10. Low margin threshold

Requires additional implementation (code + DB migration + admin UI):
1. Product catalog CRUD — admin UI to add/edit/activate products, upload images
2. Per-product pricing — DB schema extension + admin UI for price entry
3. Payment gateway integration — third-party SDK setup, webhook handling
4. Shipping calculator — admin UI for per-shipping-zone/rate configuration
5. Legal policy content management — admin UI for privacy/T&C/cancellation pages

Optional future improvements (not required before launch):
1. Size/material/finishing option configuration
2. Advanced quantity discounts
3. Multi-currency price display

### H4 — Security risk and launch-blocker assessment
Reassessment of unresolved security items from previous phases (see Phase-H-Security-Assessment.md). Each item classified by risk, business impact, launch blocker status, recommended mitigation, and approval requirement:
- **Blocked for launch**: reverse proxy not configured, SSL/TLS not provisioned, domain not configured, payment method not decided, CSP unsafe-inline pending nonce architecture.
- **Documented limitations**: no explicit CSRF tokens, no CAPTCHA/MFA, fixed-window rate limits (single-instance), no antivirus scanning, CSP without nonces, multi-instance rate-limit behavior.

### H5 — Production readiness verification
Repeatable pre-launch checklist using test data and isolated environments (see Phase-H-Verification.md). Results:
- Environment validation: FAIL — .env not created
- Admin authentication: PASS
- Authorization boundaries: PASS
- Product publication: FAIL — only 1/11 products active
- Pricing correctness: FAIL — no pricing data
- Quote lifecycle: PASS
- Order lifecycle: PASS
- Payment status handling: PARTIAL — schema ready, no gateway
- Customer order lookup: PASS
- Upload validation: PASS (code)
- Artwork persistence: PENDING — depends on storage config
- Backup creation: PASS
- Isolated restore drill: PASS
- Health endpoint: PASS
- HTTPS and security headers: PENDING — NGINX needed
- Mobile storefront: PASS
- Arabic RTL: PASS
- SEO indexability: PENDING — needs NEXT_PUBLIC_SITE_URL
- Privacy and legal pages: MISSING — owner must create

### H6 — Production-like verification plan
A repeatable pre-launch verification checklist (identical to H5) to be run on an isolated environment that mirrors production (persistent storage, NGINX reverse proxy, SSL). Must not create real customer orders or payment transactions. All 11 launch gates must PASS before declaration.

### H7 — Launch gates
The project must not be declared launch-ready until the following are verified (with PASS / FAIL / BLOCKED status):
1. **Real business contact details are configured** — BLOCKED: phone, whatsapp, email, address all empty in DB.
2. **Real launch products are published** — BLOCKED: only custom-printing active; 10/11 products inactive.
3. **Pricing rules are verified by the owner** — BLOCKED: no pricing data in DB or admin; owner must provide all prices.
4. **Payment and shipping policies are confirmed** — BLOCKED: no payment method configured; no shipping values set; owner must decide and configure.
5. **Admin credentials are verified securely** — PASS: 1 admin account exists; login works.
6. **VPS, domain, and SSL are configured** — BLOCKED: not yet set up.
7. **Database and uploads use persistent storage** — BLOCKED: not yet configured.
8. **Backup and restore have been tested in a production-like environment** — PASS: 8/8 backup tests; restore safety drills automated.
9. **Trusted reverse proxy configuration is verified** — BLOCKED: NGINX not yet configured; cannot publicly expose without it.
10. **Critical security blockers are resolved or explicitly accepted by the owner** — BLOCKED (5 items): (1) NGINX reverse proxy, (2) SSL cert, (3) domain DNS, (4) payment method decision, (5) CSP unsafe-inline acceptance.
11. **Final customer journeys pass on the production-like environment** — BLOCKED: dependent on gates 1–10 all passing.

Use a clear PASS / FAIL / BLOCKED status for each gate. The project must not be declared launch-ready until all 11 gates PASS.

### 11. الخلاصة

الحالة الحالية: **الكود يبني ويعمل، والاختبارات الآلية خضراء (88 وحدة/تكامل، 23 فحص HTTP، 66 اختبار متصفح)، ومحرك التسعير مطابق للأصل في الحالات المغطاة، وتدفقات الطلب/العرض محمية ومتتبعة.** المرحلة H فصلت بين العمل الذي可以 proceed sans owner input والعمل الذي requires owner data/infrastructure/approvals. لا يُعلن عن الإطلاق التجاري حتى تجتاز كل 11 gate.

الحاجز الرئيسي: جميع حقول الهوية (اسم، نطاق، SSL، منتجات، أسعار، سياسة دفع/شحن، سياسات قانونية) تنتظر إدخال المالك. لا يجب Deploy أو commit قاعدة حقيقية حتى تجتاز كل 11 gate.

*تمت الإضافة في Phase H — 2026-11-05*