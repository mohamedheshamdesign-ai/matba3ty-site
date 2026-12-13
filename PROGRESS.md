# Progress

## 2026-12-14 - Audit
- Read PROMPT.md and AGENTS.md. No previous progress file exists in this checkout.
- Extensive pre-existing deletions and modified owner configuration are preserved and must stay unstaged.
- Found Print-Calc-Pro.html and its authoritative shared Decimal pricing engine, commercial rules, desktop server and licensed Arabic fonts.
- Build notes report a legacy-screen/server setup-cost discrepancy; the shared server engine is the parity baseline.
- Node 24 is installed. Use npm.cmd because npm.ps1 is blocked by PowerShell policy.
- PLAN.md records phases. Starting foundation.

## Implementation in progress
- Built strict Next.js storefront, server-only reference pricing adapter and guest checkout with private uploads and immutable order snapshots.
- Built permission-checked administration, dependent pricing, simulator, Excel validation, order workflow, staff, reports and backup export.
- npm install completed. First validation passed lint but found three TypeScript errors; fixing these before testing and committing phases.
- Database migration, bootstrap, browser tests and handoff documentation are still in progress. No live services or deployment have been used.

## External dependencies
- Live Supabase Auth, Postgres and Storage require URL/keys and a test project; never read .env.local without owner instruction.
- Shop catalog prices, shipping fees, transfer instructions, contact details, branding and old URL inventory require owner verification before launch.
- Paymob stays hidden. Deployment and spending are not authorized.
