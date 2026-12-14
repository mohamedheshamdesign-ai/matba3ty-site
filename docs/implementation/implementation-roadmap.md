# Implementation and release order

| Priority | Stage | Evidence or exit condition |
|---|---|---|
| 1 | Inventory and price boundaries | Review live pages, archived data, demo state and Pro engine. No inferred production price |
| 2 | Product and design | Test the two buying paths with six buyer tasks. Make purpose, quantity, pricing mode and file rules visible |
| 3 | Store | Verify search and categories, relevant choices, mobile review, current server prices and recovery from empty states |
| 4 | Operations | Submit a multi-item request, verify staff access, post a delivered price and record the buyer decision. Confirm existing checkout, proofs and repeat orders |
| 5 | App | Check manifest, icons, shortcuts, public cache list and offline fallback. Verify launch from installed Android, iOS and desktop apps on approved HTTPS staging |
| 6 | Quality | Run lint, type checking, Vitest, browser journeys, accessibility, layout and performance checks. Record the specific scope in PROGRESS.md |
| 7 | Release gate | Verify production build after owner approval, operating prices, artwork retention, backup restore, real Auth and Storage, payment sandbox and URL inventory. Obtain separate staging and production approval |

## Follow-up work

1. Confirm the quotation owner, response process, validity period and policy for converting an accepted quote to an order. Keep customer decisions outside revenue reporting until a real order exists.
2. Test with buyers, including screen-reader and low-bandwidth mobile users. Measure journey completion and correction requests. Validate field Web Vitals at the 75th percentile after launch.
3. Compare the full legacy export with the redirect map. Verify authentic product imagery and production instructions. Document the material compatibility rules supplied by production.
4. Test hosted storage cleanup, file scanning, incident recovery and lifecycle of stale guest data. Assess document growth and contention before scaling. Revisit notifications and native distribution with actual user demand.
