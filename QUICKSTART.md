# Matba3ty — Quickstart

Online print shop (Arabic RTL storefront + owner dashboard), Next.js + Supabase, deployed on Vercel from `main` (www.matba3ty.store is primary). Ordering is WhatsApp-only; there is no online payment or cash on delivery.

## Run locally
- `npm install`, then `npm run dev`. Use fake/demo data only; never point local runs at production data or secrets.
- Checks: `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build` (production build only with owner approval).

## Owner model
- The owner controls customer choices from the dashboard choice-group library; a group shows only if attached to the product. Technical mapping (paper, grammage, finishing) stays behind plain-language choices.
- Standard products are priced per combination; special work is quote-request only. Prices are automatic (Print Calc-style) or fixed by the owner. Preliminary prices are labelled in the cart only and never published as confirmed in structured data.
- Every WhatsApp entry point records complete follow-up in Orders before opening WhatsApp. The WhatsApp number comes from dashboard settings, never hardcoded.

## Publish
Branch + preview first, owner verdict, then merge to `main` for one production deploy. See OPERATIONS.md and RELEASE-CHECKLIST.md.
