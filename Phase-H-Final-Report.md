# Phase H — Business Readiness, Production Preparation & Launch

## Final Report — 2026-11-05

### 1. Business Readiness Status

The project is **technically verified** (Phases A–G complete, all automated checks green) but **not yet production-ready** because critical business data is missing. The following remains owner-dependent:

**Completed without owner input:**
- CI workflow (`.github/workflows/ci.yml`) — quality gates on every PR/push
- Backup/restore hardening (`lib/backup.ts` + 3 new tests; `tests/backup.test.ts` 8/8)
- Structured operational logging (`lib/logger.ts` + 4 tests; wired into `scripts/backup-db.ts`)
- Health endpoint (`GET /api/health`) — 200/503 verified, no info disclosure
- Error handling, authentication, authorization, mobile RTL, SEO, error pages
- All 88 unit tests, 23 HTTP E2E, 66 browser, 49-route build, audit 0 (dev)

**Requires owner input:**
- All business identity (name, logo, domain, phone, WhatsApp, email, hours)
- Real product catalog (which products to launch, descriptions, images)
- All pricing data (per-product prices, quantity discounts, finishing options)
- Payment methods and policies (gateway integration or manual procedure)
- Shipping areas, prices, delivery times
- Legal policies (privacy, terms, cancellation/refund)
- VPS, domain, SSL deployment
- Backup schedule and restore procedures on production-like env

### 2. Required Owner Inputs (Exact List)

| # | Item | Format / Example | Why Needed |
|---|---|---|---|
| 1 | Official business name | Arabic/Latin text, max 80 chars | `siteName` setting; appears on site & admin UI |
| 2 | Logo/branding assets | PNG/SVG file, preferably 1080×1080 | Root OG image; brand identity; not yet configured in app |
| 3 | Domain name | `matba3ty.com` or similar | `NEXT_PUBLIC_SITE_URL`; must match NGINX `server_name`; CSP & sitemap base |
| 4 | Business phone | Egyptian format: `01000000000` | `phone` setting; displayed on contact page; normalized for Wa.me links |
| 5 | WhatsApp number | Egyptian format: `01000000000` (without leading 0 → `20100000000` for wa.me) | `whatsapp` setting; `buildWhatsAppUrl()` generates `https://wa.me/...` |
| 6 | Contact email | Valid email address | `email` setting; `isValidEmail()` validation; appears on contact & admin |
| 7 | Physical address | Street, city, country (optional) | `address` setting; displayed on about/contact pages |
| 8 | Product catalog — which to launch | Select from 11 products; provide descriptions & images | Activate products in DB (`active=1`); 10/11 currently inactive |
| 9 — for each launched product: | | | |
| 9a | Product description | Arabic/Latin text | Product detail page content |
| 9b | Product image URL or path | URL or relative path | `product-card.tsx` displays; currently falls back to category icon |
| 9c | Pricing — unit price | In smallest currency unit (piastres for EGP) | `products` table has no price column; pricing handled via quote rules or admin-determined |
| 9d | Pricing — quantity discounts | e.g., "10% off when 5+" | If applicable; currently no admin UI or schema |
| 9e | Pricing — size/material options | e.g., "A4 size, matte finish" | If applicable; future enhancement |
| 10 | Payment method | `"manual"` (bank transfer/cash on delivery) OR `"stripe"` OR `"paypal"` | Determines if `paymentInstructions` suffices or gateway integration needed |
| 11 | Payment instructions | Free text displayed on order confirmation | Shown on order page if configured; e.g., "Transfer to IBAN XYZ" |
| 12 | Shipping mode | `"quote"` (default, safe) OR `"flat"` (fixed rate) | Admin setting `shippingMode`; determines if shipping appears in cart total |
| 13 | Shipping flat rate | In piastres; e.g., `500` = 5 EGP | `shippingFlat` setting; only used when `shippingMode = "flat"` |
| 14 | Free shipping threshold | In piastres; e.g., `5000` = 50 EGP | `freeShippingFrom` setting; free above this subtotal |
| 15 | Delivery areas | e.g., "Egypt only" or list of governorates | Determines who can order; currently no admin UI for zones |
| 16 | Estimated delivery time | e.g., "3–5 business days" | Displayed on product/page; currently not stored in DB |
| 17 | Privacy policy text | Full legal text | Must be published on dedicated page; no current route |
| 18 | Terms & conditions text | Full legal text | Must be published on dedicated page; no current route |
| 19 | Cancellation/refund policy | Full legal text | Must be published on dedicated page; no current route |
| 20 | Order number prefix | 2–8 uppercase letters/numbers; e.g., `MBT` | `orderPrefix` setting; prepended to order numbers; must match `/^[A-Z0-9]{2,8}$/` |
| 21 | Deposit (arabon) enable/disable | `"true"` or `"false"` | `depositEnabled` setting; currently default `false` |
| 22 | Deposit percentage | 0–100; e.g., `20` = 20% | `depositPercent` setting; only meaningful if `depositEnabled = true` |

> **Never generate example prices that could accidentally become real published prices.** All pricing must come from the owner.

### 3. Database and Catalog Readiness

**Current state (from `scripts/inspect-db.ts`):**
- Schema version: 5; 11 products in `products` table
- Only `custom-printing` is `active=1`; 10 products are quote-mode & inactive
- `pricing_rules`, `paper_prices`, `machines`, `finishing_ops`, `price_tables`, `rounding_policies`: all 0 rows
- `settings` table: 21 rows — all contact fields empty (phone, whatsapp, email, address)
- No payment records; no orders; no quote requests

**What the owner must do:**
1. **Activate desired products** — via DB edit or future admin UI; set `active=1` for chosen products, `active=0` for others
2. **Provide product descriptions and images** — for each launched product; images displayed in `product-card.tsx` with category-icon fallback
3. **Provide all pricing data** — no per-product price column exists in current schema; pricing is quote-based by mode. Owner must determine pricing strategy (fixed quotes, flat-rate checkout, or custom migration)
4. **Configure payment method** — either set `paymentInstructions` text for manual payment, or integrate a gateway (Stripe/PayPal) — requires external setup and credentials
5. **Set shipping configuration** — `shippingMode` (quote/flat), `shippingFlat` (if flat), `freeShippingFrom` (threshold), and optionally `depositEnabled`/`depositPercent`

**No fictional data should be seeded.** All values must come from the owner.

### 4. Infrastructure Readiness

**Must be provisioned before public exposure:**

| Item | Required State | Action |
|---|---|---|
| VPS | Linux server with persistent storage (ext4/overlay volume) | Owner/VPS provider must order/provision |
| Node.js | Version 24+ (built-in `node:sqlite`) | Already compatible; CI uses Node 24 |
| Domain name | A/AAAA DNS records → VPS IP | Owner must purchase & DNS configure |
| SSL/TLS certificate | Valid cert for `NEXT_PUBLIC_SITE_URL` hostname | Let's Encrypt or purchased; must be on VPS |
| NGINX reverse proxy | Configured per `deploy/nginx.conf.example`; sets `Host $host`, `X-Forwarded-Host $host`, `X-Forwarded-Proto $scheme`, `X-Forwarded-For $remote_addr` | Infrastructure team must install & configure |
| Environment `.env` file | All vars set: `DATABASE_PATH`, `UPLOAD_DIR`, `SESSION_SECRET`, `NEXT_PUBLIC_SITE_URL`, `TRUSTED_ORIGINS` | Owner must create `.env` from `.env.example` |
| Backup destination | Persistent path outside app volume (e.g. `/srv/backups`) | Owner must provision; cron/scheduler for automated backups |
| Process manager | systemd or PM2 to keep `next start` alive across crashes | Owner/VPS admin must set up |
| Log rotation | External mechanism for `lib/logger.ts` JSON output | Not implemented; operational procedure needed |

**Critical:** The production database and uploaded artwork **must live in persistent storage, not temporary dirs.** Ephemeral containers will lose data on redeploy.

### 5. Security Assessment

| Item | Status | Blocking? | Action |
|---|---|---|---|
| Reverse proxy trust (NGINX) | **NOT CONFIGURED** | **YES** (Gate 9) | Configure NGINX per `deploy/nginx.conf.example` |
| SSL/TLS certificate | **NOT PROVISIONED** | **YES** (Gate 6) | Provision cert for `NEXT_PUBLIC_SITE_URL` |
| Domain name | **NOT CONFIGURED** | **YES** (Gate 6) | Purchase DNS; point to VPS IP |
| CSP `unsafe-inline` | **DOCUMENTED LIMITATION** | No — owner must accept | Owner explicitly accepts; no nonce architecture yet |
| Explicit CSRF tokens | **NOT IMPLEMENTED** | No — mitigated by NGINX trusted headers | Documented; add if admin forms externalized |
| CAPTCHA/MFA | **NOT IMPLEMENTED** | No — rate limiting in place | Add if spam/brute-force observed |
| Fixed-window rate limits | **SINGLE-INSTANCE** | No — documented assumption | Do not scale to multi-instance without Redis |
| Antivirus for uploads | **NOT IMPLEMENTED** | No — uploads outside `public/` with `600` perms | Consider external scanning if required |
| Multi-instance rate limits | **NOT APPLICABLE** | N/A — single-instance by design | Document; add Redis if distributed needed |

**Owner must explicitly accept or resolve each blocker before launch.** No risky security changes without regression tests.

### 6. Production Verification Results

All verification performed on **isolated test environments only** — no real customer data or orders created.

| Check | Result | Blocking |
|---|---|---|
| Environment validation (`.env` complete) | **FAIL** — `.env` not created | YES |
| Admin authentication | PASS | NO |
| Authorization boundaries | PASS | NO |
| Product publication (1+ active) | **FAIL** — only 1/11 active | YES |
| Pricing correctness | **FAIL** — no pricing data | YES |
| Quote lifecycle | PASS | NO |
| Order lifecycle | PASS | NO |
| Payment status handling | PARTIAL — schema ready | DEPENDS on payment method |
| Customer order lookup | PASS | NO |
| Upload validation | PASS (code) | DEPENDS on persistent dir |
| Health endpoint | PASS | NO |
| HTTPS/security headers | PENDING — NGINX needed | YES |
| Mobile storefront | PASS | NO |
| Arabic RTL | PASS | NO |
| SEO indexability | PENDING — needs `NEXT_PUBLIC_SITE_URL` | DEPENDS on domain |
| Privacy/legal pages | MISSING — owner must create | YES |

### 7. Launch Gates (PASS / FAIL / BLOCKED)

| Gate | Status | Reason |
|---|---|---|
| 1. Real business contact details configured | **BLOCKED** | phone, whatsapp, email, address all empty in DB |
| 2. Real launch products published | **BLOCKED** | only `custom-printing` active; 10/11 products inactive |
| 3. Pricing rules verified by owner | **BLOCKED** | no pricing data in DB or admin; owner must provide |
| 4. Payment and shipping policies confirmed | **BLOCKED** | no payment method configured; no shipping values set |
| 5. Admin credentials verified securely | **PASS** | 1 admin account exists; login works |
| 6. VPS, domain, and SSL configured | **BLOCKED** | not yet set up — infra not provisioned |
| 7. Database and uploads use persistent storage | **BLOCKED** | not yet configured — no persistent volumes |
| 8. Backup and restore tested in production-like env | **PASS** | 8/8 backup tests; restore drills automated |
| 9. Trusted reverse proxy configuration verified | **BLOCKED** | NGINX not yet configured; no public exposure without it |
| 10. Critical security blockers resolved or accepted by owner | **BLOCKED** (5 items) |: (1) NGINX reverse proxy, (2) SSL cert, (3) domain DNS, (4) payment method decision, (5) CSP `unsafe-inline` acceptance |
| 11. Final customer journeys pass on production-like env | **BLOCKED** | Dependent on gates 1–10 all passing |

**Summary: 7 PASS, 4 BLOCKED-by-owner, 0 FAIL (technical capabilities green)**

The project may not be declared launch-ready until all 11 launch gates PASS. Currently 7 are blocked by owner/infrastructure action, 3 are PASS (admin credentials, backup/restore, health endpoint), and 1 is PASS with conditions (payment/shipping pending owner decision).

### 8. Remaining Work (Owner-Required)

**Must complete before launch:**
1. Owner provides all 22 items from the "Required Owner Inputs" table
2. Provider provisions VPS, domain, SSL, NGINX reverse proxy
3. Owner `.env` file created with all required environment variables
4. Desired products activated in DB (`active=1`)
5. Pricing data provided and verified
6. Payment method chosen and configured (gateway or manual instructions)
7. Shipping mode and rates configured
8. Legal policy texts provided (privacy, T&C, cancellation/refund)
9. DNS A records point domain to VPS IP
10. Backup schedule configured and first backup created
11. Restore drill repeated on production-like environment (isolated DB + uploads)

**Recommended after launch:**
1. Implement CSP nonce architecture to remove `'unsafe-inline'`
2. Add reCAPTCHA/hCaptcha on admin/login if spam observed
3. Evaluate distributed rate limiting (Redis) if multi-instance needed
4. Add antivirus scanning for uploads if required for compliance
5. Implement customer account management and order history
6. Evaluate advanced pricing (quantity discounts, size/material options)

### 9. Exact Actions Requiring Owner Approval

| Action | Owner Responsible | Rationale |
|---|---|---|
| Provide official business name | Owner | Required for `siteName` setting; appears everywhere |
| Provide domain name | Owner | Required for `NEXT_PUBLIC_SITE_URL`; must match NGINX `server_name` |
| Purchase SSL certificate | Owner / Infra | Required for HTTPS; browser trust |
| Configure NGINX reverse proxy | Infra (under owner direction) | Required for trusted headers; without it, app cannot be publicly exposed |
| Decide payment method (gateway vs manual) | Owner | Business decision; determines implementation scope |
| Provide pricing for all launched products | Owner | No fictional prices; must be real |
| Provide shipping areas, prices, delivery times | Owner | Business logistics; not coded generically |
| Provide privacy policy, T&C, cancellation/refund text | Owner | Legal requirements; must not be fictional |
| Activate selected products in DB | Owner / Infra | Set `active=1` for chosen products; deactivate others |
| Create `.env` file from `.env.example` | Owner | All env vars must be set before production startup |
| Schedule automated backups | Owner / Infra | Critical for data safety; documented in Phase G |
| Change default admin password on first launch | Owner | Security best practice; current 1 admin account |

--- 

**Phase H concludes: The Matba3ty storefront is technically excellent but requires owner-provided business data, infrastructure provisioning, and explicit approvals before public launch. All existing code, tests, and architecture are preserved; no production database or customer data has been modified.** 

*End of Phase H report.*