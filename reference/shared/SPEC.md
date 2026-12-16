# Print Calc Pro — Shared Package Spec (READ FIRST)

All three builders (portable app, LAN server, vendor admin tool) must follow this spec exactly so the pieces interoperate. The vendor is the user (Mohamed Hesham). The product name is **Print Calc Pro**. All money is Egyptian pounds (جنيه) only — NEVER show piastres (قروش) anywhere in any UI. NEVER mention the name "OneClick" anywhere in any file. No AI-generated visuals. No invented prices — paper/material prices start EMPTY and are entered manually with an effective date.

## Shared files (already in ~/workspace/print-calc-pro-package/shared/)
- `decimal.js` — Decimal.js v10.4.3 (MIT). Inline a copy into each HTML file that needs exact money math. Configure `Decimal.set({ precision: 50, rounding: Decimal.ROUND_HALF_UP })`. Money math: sum costs unrounded with Decimal, round ONCE at the end (half-up), then apply minimum price, then manual override. Display whole pounds only.
- `paper-catalog.json` — the 130 paper items VERBATIM from the old program's CAT list: array of {group, name, gsm, ref, unit}. Copy all 130 into the app's Master Data as the standard catalog (names + GSM only, no prices). Do not rename, reword, or drop any item.
- `vendor-ed25519-public.json` — the vendor Ed25519 PUBLIC key JWK: {"kty":"OKP","crv":"Ed25519","x":"Mtu_MMPWWubuGMqVFgFsRnKRqEFJzr6_cpqzCuNTLJ0"}. Embed this exact public key in the portable app AND in the LAN server for license verification. It is public — safe to embed.
- `VENDOR-PRIVATE-KEY.json` — the matching Ed25519 PRIVATE key JWK (pkcs8). THIS FILE IS FOR THE ADMIN-TOOL BUILDER ONLY. Embed its contents ONLY inside Print-Calc-Pro-Admin.html (the vendor-only tool). NEVER put it in the portable app, NEVER in the server, NEVER in any README, NEVER print it in any report or chat output. After the build, this shared file should be DELETED from the package (the admin tool becomes the only place holding the key).

## 2026-12-01 — key custody note
The shared vendor private-key file was deleted after the build was verified (the admin tool embeds the exact key — verified by deriving the public key from the embedded private key and matching it to vendor-ed25519-public.json). The private key now lives ONLY inside Print-Calc-Pro-Admin.html. The vendor must use the admin tool's Export function to keep a backup of it.

## 2026-12-02 — key custody note (Phase 4, v3.0.0)
The above is superseded: the old plaintext admin tool was migrated on
2026-12-02 and then DELETED. The private key now lives ONLY inside the
passphrase-encrypted keystore `vendor-keystore.enc.json` (AES-256-GCM,
PBKDF2 310k), used by the rebuilt vendor tool
`Print-Calc-Pro-Vendor.html` in `~/workspace/print-calc-pro-vendor/`.
The keypair was NOT rotated — the migrated key is the same one, so all
already-sold licenses keep working (public-x match verified against
`vendor-ed25519-public.json`; see `MIGRATION-RECEIPT.md` in the vendor
folder). The key is never displayed, never logged, never in any export
except the encrypted keystore. No P-256 private key was ever embedded
in the old tool — PC1 issuance needs a P-256 key imported into the new
tool. The vendor tool, the keystore and the passphrase file must NEVER
appear in the customer package.

## License key formats (must match exactly)
- **PF2 (current, Ed25519):** `PF2.<base64url(JSON payload)>.<base64url(signature)>`. Sign the exact ASCII string `PF2.<base64url(payload)>` with Ed25519 (pure Ed25519, no pre-hash). Payload JSON: `{"v":2,"id":"<license id e.g. PCP-2026-0001>","name":"<customer/shop name>","contact":"<phone/email or ''>","edition":"pro","features":["customers","production","inventory"],"maxUsers":0,"iat":"2026-12-01","exp":"" ,"bind":"<device id or ''>","seq":1}`. `exp:""` = lifetime (dائم). `bind:""` = not device-bound. `maxUsers:0` = unlimited.
- **PC1 (legacy, ECDSA P-256 + SHA-256):** `PC1.<base64url(JSON payload)>.<base64url(signature)>` — identical payload shape with `"v":1`, signed over `PC1.<base64url(payload)>`. Verification code for PC1 must be present in the app (same logic as ~/workspace/printflow-old/src/license.js `verify()`), BUT the old vendor's P-256 public key is NOT in the package (it lives in the user's old admin tool, not in the files provided). So: the app's Settings must have a "legacy vendor public key" field where the vendor can paste his old P-256 public JWK (x,y) to enable PC1 verification; until set, PC1 keys report "legacy vendor key not configured". The admin tool must ALSO be able to generate a fresh P-256 keypair and sign PC1 keys (for completeness), and to import an existing P-256 private JWK.
- **Verification (app + server):** use WebCrypto `crypto.subtle` (browser) / Node `crypto` (server). Import public keys with usages `["verify"]` ONLY. NEVER include `subtle.sign`, `generateKeyPair`, `sign`, or any private-key material in the app or server. Verification result: ok / format error / signature error / device-bind error / expired (with daysLeft). Expired keys: 14-day grace period — app keeps working with a visible warning for 14 days past `exp`, then read-only + export (never lock the data).
- **Trial:** 30-day device-bound trial, stored locally (trial start date + device id), no signing involved. Device id: random install id persisted in localStorage/IndexedDB (portable) or in the server DB (LAN), shown in Settings as "رمز الجهاز" so the vendor can issue a device-bound key.
- **Price display:** Settings/license screen shows: trial status + days left with progress bar; paid edition: **5,000 جنيه مصري — دفعة واحدة — مدى الحياة — مش اشتراك**.

## Pricing-math verification test (must pass)
0.15 + 0.15 + 0.15 with 10% overhead and 10% markup, rounded once at the end half-up = **0.54** (NOT 0.55). Use Decimal throughout; never JS floats for money.

## Data model (shared by app and server)
Collections: products, papers, machines, finishing, customers, quotes, orders, stockItems, stockMovements, treasuryEntries, employees, salaryPayments, suppliers, settings, auditLog. A paper: {id, name, group, gsm, sizeCm:"70x100", sheetsPerReam, unit:"sheet|ream|kg", prices:[{effectiveDate, pricePerUnit}], minStock}. Stock: available = onHand - reserved. Quotes hold a frozen pricing snapshot and are re-verified by recomputation. Money stored as Decimal strings or integer minor units internally; DISPLAYED as whole pounds only.

## Roles
owner (everything), salesperson (Sales Mode + clients + quotations only, NEVER costs/margins/inventory prices/treasury/payroll/settings), production (orders + job sheets + stock quantities only, no prices), accountant (treasury + reports + clients, no settings/license).

## Branding / language
Arabic RTL first, English LTR toggle. Product name "Print Calc Pro" everywhere. No OneClick name anywhere. Fonts: IBM Plex Sans Arabic embedded as base64 @font-face inside every printed document (offline, no download — source woff2 files + OFL licence in branding/fonts/, regenerated by tools/embed-font.js into shared/quote-lifecycle.js; the app UI itself keeps the system-ui stack) — NO external CDN/font downloads (offline first).
