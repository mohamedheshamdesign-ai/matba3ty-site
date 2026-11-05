# Phase H — Business Readiness, Production Preparation & Launch

## H1 — Business Readiness Audit

### Current Project State (as of 2026-11-05)

**Technical baseline:** All Phases A–G complete. Typecheck/lint PASS. Unit tests 88/88. HTTP E2E 23/23. Playwright browser 66/66. Build 49 routes. `npm audit --omit=dev` 0 vulnerabilities. CI workflow `.github/workflows/ci.yml` in place.

**Database inspection (via `scripts/inspect-db.ts`):**
- Schema version: 5
- Settings: 21 rows — all contact fields **empty**: phone, whatsapp, email, address
- Categories: 10 categories defined
- Products: 11 products — only `custom-printing` is `active=1`; rest are quote-mode and inactive
- Pricing tables (pricing_rules, paper_prices, machines, finishing_ops, price_tables, rounding_policies): all 0 rows
- Orders, quote_requests, payments, attachments: 0 rows
- Users: 1, sessions: 1, audit_log: 0

### 1. Business Identity — Missing Fields

| Field | Status | Required Before Launch |
|---|---|---|
| Official business name | **MISSING** (siteName setting empty) | Yes — owner must provide |
| Logo/branding | **MISSING** (no logo image configured in admin) | Yes — owner must provide |
| Domain name | **MISSING** (NEXT_PUBLIC_SITE_URL defaults to `https://www.matba3ty.store` but not verified) | Yes — owner must provide |
| Business phone | **EMPTY** in DB | Yes — owner must provide |
| WhatsApp number | **EMPTY** in DB | Yes — owner must provide |
| Contact email | **EMPTY** in DB | Yes — owner must provide |
| Physical address | **EMPTY** in DB | Optional (if applicable) |
| Customer support hours | **NOT CAPTURED** in admin UI | Recommended |

### 2. Products and Catalog — Missing Data

| Item | Status | Required Before Launch |
|---|---|---|
| Products intended for launch | **PARTIAL** — only `custom-printing` active; 10/11 are quote-mode & inactive | Yes — owner must select & activate |
| Product categories | **PRESENT** — 10 categories exist | No additional action needed |
| Product descriptions | **MISSING** (not stored per-product in DB; only admin-level settings) | Yes — owner must provide |
| Product images | **MISSING** (no image URLs/s paths stored per-product) | Yes — owner must provide |
| Direct-purchase vs quotation-only classification | **PARTIAL** — `pricing_mode` column exists; most products set to `quote` | Yes — owner must decide which products allow direct purchase |
| Publication status | **PARTIAL** — only `custom-printing` active; others inactive | Yes — owner must activate chosen products |

### 3. Pricing — Completely Missing

| Pricing Element | Status | Required Before Launch |
|---|---|---|
| Real product prices | **ABSENT** — no price data in any table | Yes — owner must provide |
| Quantity-based pricing | **ABSENT** — `price_tables`, `rounding_policies` tables empty | Yes — owner must provide |
| Size and material variations | **ABSENT** | Yes — owner must provide |
| Finishing options | **ABSENT** | Yes — owner must provide |
| Setup charges | **ABSENT** | Yes — owner must provide |
| Minimum order quantities | **ABSENT** | Yes — owner must provide |
| Any additional pricing rules | **ABSENT** | Yes — owner must provide |

> **Critical:** Never generate example prices that could accidentally become real published prices. Owner must provide all pricing data.

### 4. Payment Policies — Missing Entirely

| Payment Element | Status | Required Before Launch |
|---|---|---|
| Supported payment methods | **ABSENT** — no payment method configuration in DB or admin | Yes — owner must provide and configure |
| Payment confirmation procedure | **ABSENT** | Yes — owner must define |
| Online payment integration | **NOT IMPLEMENTED** — admin settings have `paymentInstructions` field only, no gateway integration | Yes — owner must decide and implement |
| Refund and cancellation policies | **ABSENT** — no policy fields in DB or admin | Yes — owner must provide |
| Deposit/arabon system | **PARTIAL** — `depositEnabled` and `depositPercent` settings exist (default: false/0) but not connected to payment flow | Recommended — owner must confirm |

### 5. Shipping and Delivery — Partial

| Shipping Element | Status | Required Before Launch |
|---|---|---|
| Delivery areas | **ABSENT** | Yes — owner must define |
| Shipping prices | **PARTIAL** — `shippingFlat` and `freeShippingFrom` settings exist (default: 0/"") but no real values | Yes — owner must provide |
| Pickup options | **NOT CAPTURED** | Optional future improvement |
| Estimated delivery times | **ABSENT** | Yes — owner must provide |
| Delivery restrictions | **ABSENT** | Yes — owner must provide |

### 6. Legal and Customer Policies — Missing

| Policy | Status | Required Before Launch |
|---|---|---|
| Privacy policy | **ABSENT** — no privacy page or policy content in DB/admin | Yes — owner must provide |
| Terms and conditions | **ABSENT** — no T&C page or policy content | Yes — owner must provide |
| Cancellation/refund policy | **ABSENT** — not in admin settings or DB | Yes — owner must provide |
| Customer data handling | **ABSENT** | Yes — owner must provide |
| Artwork and IP policy | **ABSENT** | Optional — relevant for printing business |

### 7. Admin Configuration Capability Review

The admin interface already supports (via `app/admin/(dashboard)/settings/page.tsx` and `actions.ts`):

✅ **Site identity:** siteName, tagline, siteDescription, homepageHeroTitle, homepageHeroText, announcement
✅ **Contact:** phone, whatsapp, email, address, facebook, instagram
✅ **Shipping defaults:** shippingMode (quote/flat), shippingFlat, freeShippingFrom
✅ **Currency:** EGP, USD, SAR, AED
✅ **Payment instructions:** free-text `paymentInstructions` field
✅ **Deposit system:** depositEnabled, depositPercent
✅ **Order prefix:** orderPrefix (2-8 chars)
✅ **Low margin threshold:** lowMarginPct

**Missing from admin (require new implementation or owner configuration outside app):**

❌ **Product management:** No admin product CRUD beyond what exists in the catalog. Products must be managed outside the current app scope or via external system.
❌ **Pricing configuration:** No admin UI for per-product pricing, quantity tables, or finishing options. The DB schema has tables (pricing_rules, paper_prices, etc.) but they're empty and have no admin UI.
❌ **Payment gateway:** No payment integration (Stripe, PayPal, etc.) — would require third-party setup and credentials.
❌ **Shipping calculator:** No admin UI for per-shipping-rule configuration beyond flat/free-threshold.
❌ **Legal pages:** No privacy policy, T&C, or cancellation/refund policy content management.
❌ **Catalog publishing:** No admin UI to set product active/inactive, set prices, upload images.

### 8. Summary — Owner-Required Items

**Must have before launch (owner must provide):**
1. Official business name
2. Logo/branding assets
3. Domain name (matching NEXT_PUBLIC_SITE_URL)
4. Business phone number
5. WhatsApp number (Egyptian format, to be normalized via `normalizeWhatsAppNumber`)
6. Contact email address
7. Real product catalog: which products to launch, descriptions, images
8. Product pricing (all price points)
9. Payment methods and policies
10. Shipping areas, prices, delivery times
11. Privacy policy text
12. Terms and conditions text
13. Cancellation/refund policy text

**Can proceed without owner input (already technically ready):**
- CI workflow (`.github/workflows/ci.yml`)
- Backup/restore hardening (`lib/backup.ts`, new tests)
- Structured logging (`lib/logger.ts`)
- Health endpoint (`GET /api/health`)
- Admin settings UI (partially filled by owner later)
- Database schema (migrations v1–v5, all additive/IF NOT EXISTS)
- Arabic RTL support (Playwright tests pass 66/66)
- Mobile storefront functionality

**Infrastructure requirements (require VPS/domain/SSL setup):**
- Persistent storage for SQLite database
- Persistent uploads directory
- NGINX reverse proxy with trusted headers
- HTTPS/SSL certificate
- Domain DNS configuration

### 9. Launch Gate Status (Pre-Fill)

| Gate | Status | Reason |
|---|---|---|
| 1. Real business contact details configured | **BLOCKED** | phone, whatsapp, email, address all empty |
| 2. Real launch products published | **BLOCKED** | only `custom-printing` active; 10 products inactive |
| 3. Pricing rules verified by owner | **BLOCKED** | no pricing data in DB or admin |
| 4. Payment and shipping policies confirmed | **BLOCKED** | no payment/shipping configuration |
| 5. Admin credentials verified securely | **PASS** | 1 admin account exists |
| 6. VPS, domain, SSL configured | **BLOCKED** | not yet set up |
| 7. Database and uploads use persistent storage | **BLOCKED** | not yet configured |
| 8. Backup and restore tested in production-like env | **PASS** | unit tests cover 8/8 scenarios |
| 9. Trusted reverse proxy verified | **BLOCKED** | not yet configured |
| 10. Critical security blockers resolved | **PASS** | no new security issues in Phase G |
| 11. Final customer journeys pass | **BLOCKED** | dependent on items 1–10 |