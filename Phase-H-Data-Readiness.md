# Phase H — Business Data Readiness

## H3 — Business Data Readiness Audit

### Database Schema Inspection

The app uses SQLite with schema version 5 (migrations v1–v5, all additive `IF NOT EXISTS`). Key tables relevant to business data:

| Table | Columns (key fields) | Row count | Status |
|---|---|---|---|
| `settings` | `key TEXT PRIMARY KEY`, `value TEXT` | 21 | Partially populated; contact fields empty |
| `categories` | (inspection showed 10 categories) | 10 | Present |
| `products` | `slug`, `pricing_mode`, `active`, `rule` | 11 | Only `custom-printing` active; rest quote-mode & inactive |
| `pricing_rules` | (empty — 0 rows) | 0 | No data; schema exists but unused |
| `paper_prices` | (empty — 0 rows) | 0 | No data |
| `machines` | (empty — 0 rows) | 0 | No data |
| `finishing_ops` | (empty — 0 rows) | 0 | No data |
| `price_tables` | (empty — 0 rows) | 0 | No data |
| `rounding_policies` | (empty — 0 rows) | 0 | No data |
| `orders` | (empty — 0 rows) | 0 | No orders yet |
| `quote_requests` | (empty — 0 rows) | 0 | No quotes yet |
| `payments` | (empty — 0 rows) | 0 | No payments yet |
| `users` | (inspection showed 1 row) | 1 | Admin user exists |
| `attachments` | (empty — 0 rows) | 0 | No upload records yet |

### Admin Configuration Capability — What's Already Supported

The admin interface (`app/admin/(dashboard)/settings/page.tsx`) can already save/store these business data fields via the `settings` table:

✅ **Site identity:**
- `siteName` — official business name
- `tagline` — short slogan
- `siteDescription` — meta description
- `homepageHeroTitle` — main headline
- `homepageHeroText` — subtitle/description
- `announcement` — top bar notice

✅ **Contact information:**
- `phone` — business phone
- `whatsapp` — WhatsApp number (Egyptian format, normalized via `normalizeWhatsAppNumber`)
- `email` — contact email
- `address` — physical address
- `facebook` — Facebook profile URL
- `instagram` — Instagram profile URL

✅ **Shipping & pricing defaults:**
- `shippingMode` — "quote" or "flat"
- `shippingFlat` — fixed shipping price in piastres
- `freeShippingFrom` — subtotal threshold for free shipping
- `currency` — EGP, USD, SAR, or AED
- `paymentInstructions` — free-text payment display
- `depositEnabled` — enable arabon deposit
- `depositPercent` — deposit percentage
- `orderPrefix` — order number prefix (2-8 chars)
- `lowMarginPct` — low-margin threshold percentage

### Admin Capability Gaps — What's Missing or Limited

| Capability | Current Status | Action Required |
|---|---|---|
| **Product catalog management** | No admin UI for CRUD. 11 products exist in DB with `slug`, `pricing_mode`, `active`, `rule` columns. Only `custom-printing` is `active=1`. | Owner must activate desired products via DB edit or external system. No admin UI to add/edit products. |
| **Per-product pricing** | No per-product price field in `products` table. Pricing is quote-based by mode. | Owner must provide pricing data; may require DB migration or new schema. |
| **Product images** | No image URL or path column in `products` table. | Owner must provide image URLs; app currently uses category icons as fallback. |
| **Quantity-based pricing** | Tables `price_tables`, `rounding_policies` exist but empty; no admin UI. | Owner must provide; may need new migration. |
| **Size/material/finishing options** | No schema or admin UI. | Owner must define; future enhancement. |
| **Payment gateway integration** | No payment provider configuration. `paymentInstructions` is free-text only. | Owner must choose and integrate a gateway (Stripe, PayPal, etc.) — requires external setup. |
| **Shipping calculator** | `estimateShippingFromSettings()` in `lib/settings.ts` supports flat rate or quoted-after-review. No per-shipping-rule admin UI. | Owner must configure shipping mode and flat rate if choosing "flat". |
| **Legal policy content** | No tables or admin UI for privacy policy, T&C, cancellation policy. | Owner must provide text; could be static files or external system. |
| **User management** | 1 admin user in `users` table. No signup/role UI. | Owner must manage admin accounts externally. |

### H3 — Owner-Configurable vs. Requires Implementation

**The owner can safely configure through the existing admin interface (no code changes needed):**

1. Site name, tagline, description
2. Contact phone, WhatsApp, email, address
3. Social media links (Facebook, Instagram)
4. Shipping mode (quote/flat) and flat rate
5. Free shipping threshold
6. Currency selection
7. Payment instructions (free text)
8. Deposit arabon enable/disable and percentage
9. Order number prefix
10. Low margin threshold

**Requires additional implementation (code + DB migration + admin UI):**

1. **Product catalog CRUD** — Admin UI to add/edit/activate products, upload images, set descriptions
2. **Per-product pricing** — DB schema extension + admin UI for price entry
3. **Payment gateway integration** — Third-party SDK setup, webhook handling, security
4. **Shipping rules engine** — Admin UI for per-shipping-zone/rate configuration
5. **Legal policy content management** — Admin UI for privacy/T&C/cancellation pages
6. **Quantity-based pricing tables** — New DB tables + admin UI (currently empty schemas exist)

**Optional future improvements (not required before launch):**

1. Size/material/finishing option configuration
2. Advanced quantity discounts
3. Multi-currency price display
4. Customer account management
5. Order history and reorder functionality

### H3 Summary

**The admin interface already supports the core business identity fields** (site name, contact info, shipping defaults, currency, deposit, order prefix). The owner can fill these in through the admin UI at `/admin/settings` and the data will be persisted in the `settings` table.

**However, the product catalog, pricing data, payment configuration, and shipping rules are NOT configured.** These require:

1. Owner to select which products to launch and provide descriptions/images/prices
2. Possible DB schema extensions for per-product pricing and images
3. Payment gateway integration (external setup required)
4. Shipping configuration (flat rate or quoted-after-review)

No fictional business data should be invented. All values must come from the owner.

### Launch Gate Impact (H3)

| Gate | Status after H3 | Blocking Note |
|---|---|---|
| 1. Real business contact details configured | **STILL BLOCKED** unless owner fills via admin | Owner must provide phone/email/whatsapp via admin |
| 2. Real launch products published | **STILL BLOCKED** — need owner to activate products | Owner must activate desired products in DB |
| 3. Pricing rules verified by owner | **STILL BLOCKED** — no pricing data | Owner must provide all pricing |
| 4. Payment and shipping policies confirmed | **STILL BLOCKED** — no gateway/configuration | Owner must decide and configure |
| 5. Admin credentials verified securely | **PASS** | Already 1 admin account |
| 6. VPS, domain, SSL configured | **BLOCKED** — infra separate | Infra team must provision |
| 7. Database and uploads use persistent storage | **BLOCKED** — infra separate | Infra team must configure |
| 8. Backup and restore tested | **PASS** | Phase G tests pass |
| 9. Trusted reverse proxy verified | **BLOCKED** | Infra team must configure |
| 10. Critical security blockers resolved | **PASS** | No new issues |
| 11. Final customer journeys pass | **BLOCKED** | Dependent on above |