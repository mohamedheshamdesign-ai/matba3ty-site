# Matba3ty review and test report

## Complete in the local workspace

- Arabic RTL storefront with the Matba3ty logo and 23 photographed shop listings from ten public collections. Listed offers have separate bundle prices; paper-based products use the supplied unmodified decimal pricing engine on the server. Imported offers start closed because many retail prices do not provide a defensible production cost.
- Responsive product choice, live quotes, verified files, a browser cart, governorate fees, cash on delivery, reviewed manual transfer, private tracking, customer proof revisions and approval, current-price reorder, one-time owner setup, staff roles, counter orders, private file access, order workflow, proof tickets, commercial quotations and dashboards.
- Versioned JSON API, Supabase migration, database RLS, private Storage, origin checks, input schemas, rate limiting, server-only credentials and import/export validation.
- Verified public URL redirects for 23 products, ten collections and three pages. The old sitemap returned HTTP 500. The owner’s URL export is still required.
- There is no standalone saved quotation queue yet: printable quotations are generated from a saved order. There are no configurable taxes, rush pricing or customer notification service.
- English README, owner guide, deployment guide, API guide, design plan, design tokens, owner input list and this report.

## Local checks

The isolated release copy passed a clean install, lint, strict TypeScript checks, all 30 Vitest tests, all 10 Playwright cases and a production build. The browser suite ran in Chromium at 390 and 1440 CSS pixels. It included a dashboard paper edit, a storefront price check, an unchanged historical order, customer sign-off, reorder, an interrupted upload, sales desk printing, both local payment methods and all 36 redirects. Screenshots are under `.data/screenshots` in the working folder.

The SQL migration ran in PGlite with simulated Supabase roles and a local bucket table. Setup and payment tests used simulated provider responses. No live accounts or transactions were used. The calculator modules matched the supplied Pro 3.2 shared files byte for byte. The earlier HTML file was absent. The reference build notes describe a setup-cost difference between the old screen and the shared server, so please confirm the server version before opening orders.

Final review fixed conflicting guest cookies, blocked stale proof approval, isolated printed documents, and hid transfer instructions while checkout is paused. Duplicate payment notifications and a reversal arriving before payment confirmation are covered by tests.

## Not tested against outside services

- Live Supabase Auth, hosted PostgreSQL, production RLS, Storage permissions and signed links: no authorized test project.
- Paymob merchant sandbox, payment method availability, provider order matching, a real browser return and actual webhook delivery. Only unit simulations were run.
- Live email, SMS, WhatsApp, shipping carrier, tax invoices, virus scanning, cross-browser behaviour and production load.
- Recovery-email delivery. The email is saved on the Supabase user account; account recovery relies on the configured Supabase Auth email provider.

## Required before launch

1. Compare imported prices and variants against the owner’s live SKU and full legacy URL exports. Verify bundles, category membership, single listings, medical products and design services.
2. Add real paper, material, machine, finishing, waste, sizes, setup, overhead, margin, minimum order and tested governorate shipping data. Set contact and payment instructions. Review policy and artwork text.
3. Test restore and configure removal/retention for interrupted upload chunks. Test backups of Supabase Auth and private files. Define a notification channel for design approval requests.
4. Complete authorized Supabase and Paymob sandbox verification.
5. Use the verified application package under `release/` for private staging. A fresh Git checkout still includes the older root web app.

The Git working copy already contained 241 tracked deletions before application work. These deletions and unrelated changes remain unstaged pending owner approval. No paid service was opened and no deployment occurred.
