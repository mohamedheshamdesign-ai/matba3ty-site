# Progress

## Resume here, 14 December 2026

Read `AGENTS.md`, `DIRECTIVE.md`, `PROGRESS.md` and `NEEDS.md` first. Local commits are approved. No production rebuild, push or deployment. Use English and fake test data. Preserve the unrelated legacy deletions, owner configuration, reference files and generated `next-env.d.ts` changes. The newest entry below gives the next action.

- **Next action — commit the backup checkpoint, then test a stale upload resume marker.** Both new cases in `tests/backup-restore.test.ts` passed with the export route and PGlite. Strict TypeScript and targeted ESLint passed. `scripts/check-backup.ts` accepted `.data/fictional-backup-complete.json` and rejected `.data/fictional-backup-incomplete.json` with exit 1. These two fictional fixtures stay ignored. Updated `PROGRESS.md`, `REPORT.md`, `NEEDS.md`, `DEPLOY.md` and `ADMIN-GUIDE.md`. Commit pending. Hosted Auth, file bytes, provider checks, devices and build approval remain open.
- Added `tests/backup-restore.test.ts` and updated `PROGRESS.md`. This uses the real export handler with fictional in-memory state and a simulated staff identity. Formatting completed. Results and commit pending. Hosted Auth and file restore still require owner access.
- Added an optional state checksum in `src/app/api/v1/admin/backup/route.ts`, record checks in `src/lib/backup.ts` and an offline command in `scripts/check-backup.ts`. Updated `PROGRESS.md`. The checklist diff passed `git diff --check`. New code awaits tests and a local commit. Hosted restore still needs an approved project and separate Auth and file backups.
- **Next action — rehearse a fictional dashboard backup restore in a fresh in-memory database.** Reviewed release evidence at `534c9e6` and separated remaining work by dependency in `NEEDS.md`. Updated continuation rules in `AGENTS.md`, `DIRECTIVE.md` and `PROGRESS.md`. Git inventory showed 241 unrelated deletions, two unrelated modifications and 18 untracked entries. No tests run for this inventory. Build approval, test services, devices and business inputs remain pending. Changes uncommitted.

- The extracted copy passed `npm.cmd ls --depth=0` and strict TypeScript with no generated Next files. The local package and checkout recovery checks are complete. Next release step is production build verification once the owner lifts the no-rebuild instruction. Hosted Supabase, Paymob sandbox and physical phone checks still need the environments listed in `NEEDS.md`. Keep using the workspace log for the latest results.
- The extracted copy installed 517 packages offline with lifecycle scripts disabled. npm reported deprecation warnings. Next step is to check direct dependencies and TypeScript in this clean copy with no generated Next files.
- Extracted the ZIP into `.data/verify-d419965/matba3ty`. All 165 files were present. Only `REPORT.md` and `PROGRESS.md` have newer verification notes in the workspace. Next step is to check a clean offline dependency install with lifecycle scripts disabled.
- Verified all 165 files in `release/matba3ty-source-d419965.zip` by CRC and byte comparison. Recorded its SHA-256 in `REPORT.md`. The ZIP is local and ignored by Git. The next release step is a production build in a clean copy when the owner authorizes it. See `NEEDS.md` for the operator inputs, physical devices and hosted test environments still needed. No push or deployment.
- The source inventory and documentation checks passed. This checkpoint targets application commit `d419965`. Next step in the original workspace is to verify the ZIP contents and record the checksum. For an extracted copy, continue with the release checks in `DEPLOY.md` once authorized.
- Selected the current application, assets, tests, three shared calculator modules, migration, configuration and documentation for `release/matba3ty-source-d419965.zip`. Updated the release instructions. Next step is to create and verify this local source package. For an extracted copy, the next release step is production build verification once approved.
- Saved checkout recovery in local commit `d419965`. The existing ZIP predates the directive and Git still tracks the older root application. Next step is to package the tested source separately and verify every archived file against the working copy, without running a production build.
- Completed the checkout recovery checkpoint. All 16 cases passed in `qa-five` at 390 and 1440 CSS pixels, including a lost request, lost confirmation and changed retry. Lint, TypeScript and 34 unit tests passed. Updated `REPORT.md`. Next step after the local commit is the release verification in `docs/implementation/implementation-roadmap.md`. The owner has paused production rebuilds and deployment. Physical app checks and live service verification need the approved test environments listed in `NEEDS.md`.
- Staged the 11 recovery implementation, test and guide files and checked their paths and whitespace. Next step is to record the `qa-five` result in this log and `REPORT.md`, then include both files in the local commit.
- Reviewed the checkout changes and updated the acceptance criteria to cover exact retries and changed details. The whitespace check passed. Next step is to confirm the browser result before saving the checkpoint.
- All 121 compared files matched the isolated copy. Updated the staff guide, API contract and recovery scenarios. Next step is to check `qa-five`, fix any failures, then update `REPORT.md` and commit locally.
- Lint and strict TypeScript passed. Started the 16-case Chromium suite with `qa-five` as its output directory under `.data/counter-qa`. Next step is to verify the result, document the recovery behavior and commit locally.
- All 34 unit tests passed after the recovery changes. Next step is to check lint and TypeScript and run the expanded browser suite in `.data/counter-qa`.
- Added browser coverage for an unsent order, a dropped confirmation after saving and an edited address on retry. The test counts submissions and checks the saved order history. Next step is to run the local checks in the isolated demo workspace.
- Connected checkout to the lookup. After an interrupted response the buyer can check the reviewed submission. An empty result keeps the cart and a recovered order directs payment follow-up to tracking. Next step is to verify that checking never places another order.
- Added a server-side comparison of validated checkout details and a read-only confirmation lookup. A changed retry or older record without comparison data returns a conflict for manual tracking. Next step is to connect the checkout screen and test both successful and unsuccessful recovery.
- Saved the reviewed storefront and handoff locally in `4bbac7e`. Found that `createOrder` returns an earlier success for a changed submission with the same key. A lost response also sends checkout back through preview, which rejects artwork already attached to the saved order. Next step is to distinguish exact retries from edits and recover a saved confirmation without placing another order.
- Checked the staged paths and whitespace. The previous manifest has a replacement route at the same URL. The older root app deletions are outside this checkpoint. Next step after this local commit is to cover a lost order confirmation and an edited retry with the same cart key.
- Saved the owner's continuation instructions in both files. Corrected `DEPLOY.md` so a future release uses the current source instead of the old archive. Staged only the reviewed application changes, tests and notes. Next step is to check the staged paths, include the handoff updates and commit locally.

## Matba3ty directive, 2026-12-14
- Checked the isolated `qa-four` result. Playwright reported a pass with no failed tests. All 120 files compared across the app, public assets, browser tests and configuration matched the working copy by SHA-256. The suite lists 14 desktop and mobile cases. Next step is to commit the reviewed changes locally and check interrupted checkout recovery.
- Verified that `DIRECTIVE.md` already preserves all 21 sections and the final instruction in local commit `4954479`. Read the latest handoff. Next step is to match the isolated browser result to the current source.
- Final formatting passed lint, strict TypeScript and all 34 Vitest cases. Updated README.md, DEPLOY.md and REPORT.md to distinguish this source from the earlier archive. Next step is to check the isolated browser result and save the reviewed changes locally.
- Formatted the edited components, API routes and app resources using the local Prettier installation. Next step is to verify this exact source and update the release report with its test scope.
- First-time visitors now receive an empty history without creating a guest identity or showing an error. Centralized the replacement of repeated demo text with product-specific guidance. Added browser assertions for empty history and the manifest. Next step is a clean integrated run against the current source.
- A clean profile saw one manifest in the HTML head and installed from the page. Direct URL installation via Chromium automation still failed and the first automated launch used browser mode. The new cart scenario passed on both widths. The desktop quote test timed out when the stylesheet compiler scanned a locked test profile. Scoped Tailwind scanning to src. Next step is to repeat the suite with browser profiles outside the source scan.
- The installed Chromium app launched in standalone mode after selecting that window preference and stayed standalone while navigating to the quote form. Moved the manifest link into the initial HTML head without changing its URL. Next step is an installation from a fresh test profile.
- Verified the manifest returned HTTP 200. Chromium installed from the open page in an isolated test profile and launched the storefront and quote form. The first launch used browser display mode. Next step is to check standalone window behavior and initial manifest discovery.
- The expanded comparison passed axe at 360px. Lint, strict typing and 34 tests passed after the cart changes. A separate install command reported a missing manifest. Next step is to check the manifest response and actual standalone launch in the same isolated profile.
- Added an expandable purpose comparison that only links to current catalog entries. Changed checkout to invalidate a stale review when another tab changes the cart and to preserve items added while a submission is in flight. Prevented an edited quote from silently returning the original request on retry. Next step is to verify both recovery cases and collect the final test results.
- A regular Chromium profile loaded the manifest, decoded all three icon sizes and reported no installability errors. Standalone launch on physical devices remains unverified. Next step is to compare relevant products by purpose and protect cart changes made in a second tab.
- Saved the implementation in local commit a6fcf20. Verified all 11 directive document paths and extended the benchmark with three Egyptian app listings. A Chromium private context reported an installation restriction. Next step is a regular-profile check and a guided comparison of existing products.
- All 14 Chromium browser cases passed in the isolated copy, including direct and quote ordering, staff publishing, customer acceptance, a real PDF, offline recovery, tracking, repeat purchase and previous admin cases. Next step is to save the checkpoint locally, add purpose-led comparisons and review remaining release gaps.
- Added recovery scenarios, app strategy, dependency decisions and the implementation roadmap. All eleven requested documents are present. Lint, strict typing and 34 unit tests passed. Next step is to confirm the integrated browser result and finish the handoff.
- The end-to-end guest scenario now uses its normal dashboard sign-in for the price edit and historical-order check. The quotation scenario has its own staff browser. Next step is the integrated desktop and mobile run with the existing sign-in limits.
- Both failures matched the order number in history and in the open tracking panel. Scoped the assertion to the current order, prioritized the top search image and extended the browser journey through publishing and accepting an offer. Next step is to share an existing test login for the additional staff check and rerun the suite.
- Fresh Chromium profiles measured zero layout shift at 390 and 1440px after the font change. Local development LCP was 740 and 572ms respectively. The first browser suite produced two guest scenario failures. Next step is to trace the failing interaction and verify a corrected run.
- Lint passed. The largest desktop shift occurred when the Arabic heading wrapped onto an extra line. Added early font loading and adjusted its desktop scale. Next step is a cold browser measurement and a separate customer-to-staff quotation check.
- All 34 Vitest cases and strict type checking passed. The Webpack preview served seven routes at nine widths (320–1440px) with no document overflow. Admin login passed the axe check. Tab reached the skip link and Escape returned focus to the mobile menu. The initial desktop lab run recorded 0.192 cumulative layout shift. Next step is to identify its cause and check the browser suite.
- Wrote the six buyer profiles, corresponding journeys, opportunity measures, product strategy and screen-level acceptance criteria. These are hypotheses to check with customers. Next step is to document recovery scenarios and the application architecture while the isolated tests run.
- Added focused tests for flyer pricing, quotation idempotency, private attachments, approval, contact normalization, search, real PDF metadata and offline recovery. Restarted the local preview using its existing demo data. Next step is to run the new and existing suites and resolve any regressions.
- Moved the mobile price summary into the normal form flow and repeated the total beside the cart action. Automated axe checks returned no violations on seven customer routes at 390px. Turbopack stopped during admin testing. Next step is to restore the preview with Webpack and finish the interrupted checks.
- Saved the owner’s full brief in DIRECTIVE.md and reread the handoff. Continue from the working app. Local commits are approved. No push, deployment or rebuild.
- Reviewed the live Easy Orders site, local storefront, public competitor flows and supplied calculator. Confirmed the three shared engine files match. Documented the audit, comparison and design direction under docs/.
- Extended discovery, product help, uploads, order history, quotation records and staff responses. Added initial app manifest, icon set, offline fallback and English guide. Type checking passed on the first integrated version. Browser verification is pending.
- Checked the final instruction against the source and restored its missing sentence. Next step is to exercise the customer and staff flows, inspect the responsive layouts and test the installation and offline behavior.
- Confirmed all 21 numbered sections in local commit 4954479. The original 30 unit tests passed. Chromium reported no installability errors. Offline navigation returned the fallback page. The cache contained two fonts, two icons and the offline page. Reviewed screenshots at 390px and 1440px. The home page now fits, but the floating mobile price panel covered a field. Next step is to keep the summary in flow, test a complete quotation, and check keyboard access, PDF preview and performance.

## Local demo dashboard sign-in, 2026-12-14
- Reproduced the sign-in error at `localhost:3000/admin`. The demo expected `127.0.0.1:3000`. A temporary redirect now sends localhost visits to the configured local address in development demo mode.
- Verified sign-in and refresh from both addresses on the running preview. Added the localhost sign-in and reload to the sales desk browser scenario. Lint, type checking, 30 unit tests and all 10 browser scenarios passed. The owner requested no rebuild, so the production build was skipped.

## Phase 7, owner setup, payments and handoff
- The isolated release passed clean dependency installation, lint, strict TypeScript, 30 Vitest tests, 10 Playwright scenarios and the Next production build. Release archive location is `release/matba3ty-source-2026-12-14.zip`.
- Implemented one-time owner setup and Paymob checkout behind configuration. Only simulated provider responses were used. Tested the migration on embedded PostgreSQL with stand-in Supabase roles and bucket table. Checked access denial, rate limits and stale revision handling.
- Let transfer customers review totals before uploading receipts. Restricted public settings to explicit fields. Expanded the browser scenario to change a paper price in the dashboard, read the storefront price, publish a proof, approve it and repeat the order.
- The previous local guides are preserved under `.data/prior-*.md`. The current guides are in English. See REPORT.md for release status.

## Phase 6, catalog and identity
- Imported public data and photography for 23 products, 10 collections and 209 variants plus two single offers. The initial production catalog is closed with blank private costs. Bundle prices are separate from paper-based pricing. Setup accepts an owner-selected username and recovery email.
- Reviewed desktop and phone screenshots, replaced the generic printed cards, increased sign-out contrast, simplified mobile categories and removed repeated description text. Added editable page notes, weight, color and turnaround choices, and readable paper price changes.
- Passed lint, type checking, 24 unit tests, all 10 browser cases and production build. Browser checks followed all 36 mapped legacy redirects at both widths.

## Phase 5, local order loop
- Added version-specific proof approval, revision requests, private proof download, fresh-price reorders, sales desk order entry, print layouts, resumable 1 MiB parts and isolated browser state.
- Traced a first-visit checkout failure to two competing guest cookies. Pricing no longer issues a cookie. Fixed a permissions issue in delegated staff management and cleared stale uploads during replacement.
- Passed lint, strict typecheck, 21 unit cases, 8 Playwright cases (390 and 1440 CSS pixels) and production build. Storage and Auth checks use local fake data. Private upload parts need a retention policy on the target project.

## Master brief audit, 2026-12-14
- Baseline passed lint, typecheck, 21 Vitest cases, 6 Playwright cases and production build. Browser tests ran against local fake data. Existing app files were largely untracked. Preserved earlier deletions and excluded runtime data and the nested repository from staging.
- Verified byte equality of the three calculator modules against reference/shared. Reviewed reference inventory, build notes and pricing contract. The shop logo is available from the live storefront. Its sitemap returns HTTP 500.
- Gaps found in customer proof approval, resumable upload, reorder, POS, owner setup, printing, legacy links and fake production seed. PLAN.md and DESIGN.md cover the continuation.

## 2026-12-14 - Audit
- Read PROMPT.md and AGENTS.md. No previous progress file exists in this checkout.
- Extensive pre-existing deletions and modified owner configuration are preserved and must stay unstaged.
- Found Print-Calc-Pro.html and its authoritative shared Decimal pricing engine, commercial rules, desktop server and licensed Arabic fonts.
- Build notes report a legacy-screen/server setup-cost discrepancy; the shared server engine is the parity baseline.
- Node 24 is installed. Use npm.cmd because npm.ps1 is blocked by PowerShell policy.
- PLAN.md records phases. Starting foundation.

## Phase 1 - Foundation complete
- Commit: 5bebab2. Strict Next App Router, Tailwind, Zod, Decimal, licensed Arabic fonts, fictional catalog, reference adapter and parity tests.
- Passed lint, strict TypeScript, 14 unit tests and production build at the phase checkpoint.

## Phase 2 - Ordering complete locally
- Arabic RTL catalog, live server pricing, checked private design uploads, cart, guest checkout, governorate shipping, COD/manual transfer receipts and private order tracking are implemented.
- Checkout recalculates and requires the reviewed total; idempotency prevents duplicate orders. Stored prices remain unchanged when shared paper prices change.
- Cost/profit data stays server-side. Origin checks, hashed guest credentials and rate limits protect customer APIs.
- Validation checkpoint: lint, strict TypeScript, 21 unit tests and production build passed. Six desktop/mobile browser scenarios passed, including a real local checkout and price propagation.
- Reviewed desktop/mobile screenshots and corrected mobile catalog gutters, quote refresh races and the admin mobile navigation. Playwright finishes cleanly when Windows process teardown is permitted; sandbox restrictions otherwise prevent its taskkill cleanup.

## Phases 3 and 4 - Local implementation recorded in 54cb878
- Administration, Excel exchange, staff permissions, order lifecycle and reporting are implemented and covered by local checks.
- SQL migration, bootstrap and SEO are implemented. Live Supabase verification still needs an authorized test project.
- No .env.local access, deployment, paid services, real customer data or external messaging occurred.

## External dependencies
- Live Supabase Auth, Postgres and Storage require URL/keys and a test project; never read .env.local without owner instruction.
- Shop catalog prices, shipping fees, transfer instructions, contact details, branding and old URL inventory require owner verification before launch.
- Paymob stays hidden pending real sandbox verification. Keys alone do not enable it.
- Storage uses one revisioned JSONB document with compare-and-save; splitting orders/files/audit into paginated tables is necessary before significant growth. There is no automated restore, session refresh, password reset, professional artwork/virus inspection, shipping integration or tax invoicing.
- Compare redirects.json against the owner's full URL export. Contact links and manual transfer remain hidden until configured. Deployment and spending are not authorized.
