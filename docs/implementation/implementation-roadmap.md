# Implementation and release order

## Operations, 16 December 2026

1. [Reference and workflow evidence](../research/printflow-complete-screen-inventory.md) and [preview comparison](../research/printflow-feature-comparison.md) are recorded. See the [capability map](../research/matba3ty-business-capability-map.md) and [priorities](../research/admin-prioritized-improvements.md).
2. Implemented a production list, linked daily counts, per-item progress, mandatory QC, supervised quote conversion, grouped contact history, quantity handoff and artwork review labels. Use [REPORT.md](../../REPORT.md) for test and hosted status.
3. Next verify an interrupted conversion with a safe customer handoff, physical devices and separate staff identities. Complete English ordering controls and improve recovery for an unsupported reorder. Preserve existing publication and checkout safeguards.
4. Resolve [shop inputs](../../NEEDS.md) before introducing supplier balances, stock movements, multiple production methods or accounting. A production release requires separate authorization.

## Local handoff on 15 December 2026

The requested local comparison, test cleanup and storefront verification are complete. The [visual report](../design/final-visual-comparison.md) covers 301 states at six widths. Independent reviews cleared the editor controls, order focus and catalog image concerns. The unchanged application passed TypeScript, lint and 58 browser cases. The previous unchanged unit run passed 64 cases.

The [cleanup record](../../REPORT.md) covers the reversible archive at revision 1592 and the empty queues at revision 1593. All 25 original products, prices, homepage sections and four featured choices were preserved. The 57 discovery checks, 108 image associations and 18 homepage captures matched after cleanup. Keep further transaction tests isolated from this clean demo.

Remaining work depends on [owner decisions and approved external environments](../../NEEDS.md). Verify operating prices and policies, obtain the two missing photos, rehearse hosted recovery, test sandbox payments, check redirects and missing URLs, and verify installation and accessibility on physical devices. Production build, push and deployment each require separate approval.

| Priority | Stage | Evidence or exit condition |
|---|---|---|
| 1 | Inventory and price boundaries | Review live pages, archived data, demo state and Pro engine. No inferred production price |
| 2 | Product and design | Test the two buying paths with six buyer tasks. Make purpose, quantity, pricing mode and file rules visible |
| 3 | Store | Verify search and categories, relevant choices, mobile review, current server prices and recovery from empty states |
| 4 | Operations | Submit a multi-item request, verify staff access, post a delivered price and record the buyer decision. Confirm existing checkout, proofs and repeat orders |
| 5 | App | Check manifest, icons, shortcuts, public cache list and offline fallback. Verify launch from installed Android, iOS and desktop apps on approved HTTPS staging |
| 6 | Quality | Run lint, type checking, Vitest, browser journeys, accessibility, layout and performance checks. Record the specific scope in PROGRESS.md |
| 7 | Release gate | Verify production build after owner approval, operating prices, artwork retention, backup restore, real Auth and Storage, payment sandbox and URL inventory. Obtain separate staging and production approval |

## Completed local recovery after `93a7e13`

The combined failure reproduced on 14 December 2026. The demo returned 201 before the edit and the browser lost the receipt action. The regression now passes on both Chromium projects. See `.data/visual-audit/recovery-before/` and `recovery-after/`. Customer frequency remains unknown. Keep the following as regression criteria.

1. Run the fictional two-tab case in `tests/e2e/shop.spec.ts`. Let the server save the original order. Before returning the response, change one of two quantities in the second tab and add an unrelated job. Drop the response and interrupt the first lookup. Verify another lookup remains possible.
2. Use the exact original submission in memory for `orders/recover`. Keep the current cart separate. Preserve existing session and order identity checks in `src/lib/orders.ts`. Do not persist additional buyer details or start another order or payment during lookup.
3. Require one order and the original confirmed total in tracking. Remove only unchanged submitted lines. Preserve unrelated additions and flag the changed line with the recovered reference. Block its resubmission until reconciled. Also check an unsaved request, a failed lookup and an unavailable last-order storage write. Keep the buyer's work and a clear next action in each case.
4. Stop after targeted desktop and emulated phone tests, lint, TypeScript, and independent QA and data integrity review. Keep the previous independent recovery and cross-tab cases passing. No production services are needed.

## Staff and publishing recovery after `a924565`

The staff quotation check in `tests/e2e/admin-recovery.spec.ts` drops the reply after the server publishes the offer. It then interrupts the first refresh. A second lookup must show the saved terms, version and total with one publication and one audit entry. The form stays unavailable during reconciliation. Rank 10 of the [audit](../product/transformation-audit.md) still needs shop decisions for validity and supervised conversion. Acceptance continues to trigger manual follow-up.

Keep the same file and sale reference through a lost Quick Order confirmation. Verify the original seller and session, compare the stored file bytes, and recover the earlier submission if a revision also loses its reply. A later fee change must invalidate the active review without changing the saved invoice. The product editor test in `tests/e2e/merchandising.spec.ts` also keeps writes locked when a recovery refresh loses a race with a failed manual request.

## Follow-up work

1. Confirm the quotation owner, response process, validity period and policy for converting an accepted quote to an order. Keep customer decisions outside revenue reporting until a real order exists.
2. Test with buyers, including screen-reader and low-bandwidth mobile users. Measure journey completion and correction requests. Validate field Web Vitals at the 75th percentile after launch.
3. Compare the full legacy export with the redirect map. Verify authentic product imagery and production instructions. Document the material compatibility rules supplied by production.
4. Test hosted storage cleanup, file scanning, incident recovery and lifecycle of stale guest data. Assess document growth and contention before scaling. Revisit notifications and native distribution with actual user demand.
