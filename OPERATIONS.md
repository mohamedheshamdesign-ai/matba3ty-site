# Matba3ty — Operations

## Source of truth
- Production: Vercel project deploying `main`; www.matba3ty.store primary, apex redirects to www. Netlify files in the repo are legacy; do not deploy there.
- Preview branches run in branch-scoped demo mode with fake data. Production secrets never go into Preview scope; deployment protection stays on, share links expire.

## Data and safety
- Supabase holds shop state; dashboard settings are the source of truth for WhatsApp number, prices, turnaround and titles. Catalogue seeding only adds missing items and never overwrites owner edits.
- Backups are checksummed with a restore test (`lib/backup.ts`). Restore from the dashboard backup download; verify counts after restore before reopening intake.
- Uploads are guest-session owned with size/extension checks. File retention period and antivirus scanning are owner decisions not yet taken.

## Quotas
- Vercel image transformations hit 100% of the free limit (Dec 2026); the site serves already-small WebP originals directly (`images.unoptimized`) instead of paying for an upgrade.
- Product videos: owner uploads capped at 1MB with real file-type validation; bundled loops are lazy, poster-first, product pages only.

## Failure handling
- Pricing fails closed: an unpriced combination shows «يُأكد على واتساب», never zero.
- WhatsApp recording failure must never block the customer reaching WhatsApp.
- Roll back production immediately on a live regression, then fix forward on a branch.
