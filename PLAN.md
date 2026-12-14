# Matba3ty implementation plan - 2026-12-14

Preserve pre-existing owner changes and tracked deletions. Stage only task-owned paths. Use the supplied Print Calc Pro 3.2 shared pricing engine and commercial rules as the authoritative baseline. Its logo is not the shop logo. Use a typographic shop identity and its licensed Arabic font.

1. Foundation: Next App Router, strict TypeScript, Tailwind, Supabase, Zod, Decimal, server pricing adapter and fictional development fixtures. Acceptance: parity tests, protected costs, lint, typecheck, tests and build.
2. Ordering: Arabic RTL catalog, product options, live server quotes, private checked uploads, cart, guest checkout, governorate shipping, COD/manual transfer and token-protected tracking. Acceptance: browser checkout, server recalculation, immutable snapshots and invalid input rejection.
3. Administration: authenticated dashboard, shared pricing resources, simulator, bulk edits, validated Excel exchange, history, order lifecycle, customers, invoices, reports, staff permissions, audit, backup and content. Acceptance: server permissions, dependent price propagation and old snapshot preservation.
4. Production handoff includes SQL migrations, RLS on all tables, private Storage, atomic checkout, rate limiting, origin checks, SEO, redirects and English guides. All local checks must pass and external verification gaps must be recorded.

## Continuation after the master brief

The App Router renders Arabic pages. Versioned route handlers call server-only domain modules. Public responses use allowlists. Supabase Auth identifies staff. Postgres stores a revisioned shop document with config, staff, orders, uploads, audit and price history. The save RPC compares revisions. Limits live in a separate RLS table. Private Storage holds bytes. Local tests use isolated file storage.

5. Close the order loop. Require the customer to approve a specific proof version before production. Reject stale proofs. Reorder using current quotes and private copies of the original artwork. Resume interrupted uploads. Verify both payment paths and staff sales on mobile and desktop.
6. Finish owner setup, pricing controls, shop identity, legacy catalog routes and print documents. Verify authenticated first run, product option validation, propagation, current versus historical prices, browser widths, and the handoff. Run the full suite after review.

Risks include competing writes as the document grows, missing print specifications behind public prices, a disabled old sitemap, external payment and storage setup, and an older root app still present in Git history. Preserve the working checkout and do not stage pre-existing deletions without permission.

After each phase run lint, typecheck, tests and build, update PROGRESS.md and commit explicit task files. Run Playwright on customer/admin workflows. Never open .env.local, deploy, spend money or invent real shop prices, contacts or transfer details. Production requires Supabase. Paymob remains hidden until configured and verified.
