# Matba3ty implementation plan - 2026-12-14

Preserve pre-existing owner changes and tracked deletions. Stage only task-owned paths. Use the supplied Print Calc Pro 3.2 shared pricing engine and commercial rules as the authoritative baseline. Its logo is not the shop logo. Use a typographic shop identity and its licensed Arabic font.

1. Foundation: Next App Router, strict TypeScript, Tailwind, Supabase, Zod, Decimal, server pricing adapter and fictional development fixtures. Acceptance: parity tests, protected costs, lint, typecheck, tests and build.
2. Ordering: Arabic RTL catalog, product options, live server quotes, private checked uploads, cart, guest checkout, governorate shipping, COD/manual transfer and token-protected tracking. Acceptance: browser checkout, server recalculation, immutable snapshots and invalid input rejection.
3. Administration: authenticated dashboard, shared pricing resources, simulator, bulk edits, validated Excel exchange, history, order lifecycle, customers, invoices, reports, staff permissions, audit, backup and content. Acceptance: server permissions, dependent price propagation and old snapshot preservation.
4. Production handoff: SQL migrations, RLS on all tables, private Storage, atomic checkout, rate limiting, origin checks, SEO, redirects, DEPLOY.md and Arabic ADMIN-GUIDE.md. Acceptance: all local checks pass and external verification gaps recorded honestly.

After each phase run lint, typecheck, tests and build, update PROGRESS.md and commit explicit task files. Run Playwright on customer/admin workflows. Never open .env.local, deploy, spend money or invent real shop prices, contacts or transfer details. Production requires Supabase. Paymob remains hidden until configured and verified.
