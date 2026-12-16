# Final storefront and administration comparison

## Operations corrections, 16 December 2026

The latest queue evidence is `.data/operations-resumed-verified/`: overview, overdue, production, job, search and English guidance at 360, 390, 768, 1024, 1280 and 1440px, with additional full pages at the narrowest and widest views. The primary opened the phone and desktop queue, overview and job images. Independent design and QA passed the customer separation and first-action hierarchy. No CSS change followed these captures.

The checkout corrections add a persistent failed-upload choice and continuing transfer reconciliation guidance. The primary opened both widths of `cart-retry-other-line.png` in `.data/cart-retry-after/` and `cart-receipt-retained.png` in `.data/cart-receipt-after/`. Design passed both retry images; fresh QA inspected the retry and receipt images and passed visibility and clipping. The browser cases also checked page overflow and the sampled automated accessibility rules. Actual device and assistive technology testing remain separate. See `REPORT.md` for exact test outcomes.

The updated hosted draft has actual captures under `.data/staging-tools/evidence/resumed-preview-*-settled.png`. The primary opened the 360px and 1440px work lists, mobile retry, shared proof and address guidance. All six hosted widths passed the first-action position check; a fresh browser repeated the 390px and 1440px checks. These captures include the real staging warning banner. The upload failure is deliberately simulated in the browser and creates no hosted record.

The additional hosted design reviewer was unavailable due to an unsupported model configuration. The hosted result has primary visual inspection and browser evidence; independent design and QA verdicts apply to the local captures described above.

## Preserved comparison, 15 December 2026

15 December 2026 · Local Chromium 160.0.8195.19 · Application checkpoint `a924565`

**Visual result — pass for the reviewed local screens.** The Creative Director, UI/UX Designer and QA Engineer opened the PNGs independently. Follow-up captures resolved the concerns about catalog images, wizard controls and invoice overlap. No application or design change was needed during this review.

## Evidence and coverage

All paths below are relative to `.data/visual-audit/`. Keep this directory local. It includes fictional staff views and test material. Open `handoff/painted/all-home.png` for the settled homepage, `handoff/pair-overview.png` for staff queues and `handoff/pair-orders.png` for order navigation. Paired sheets show the baseline above the current interface. Widths increase from left to right. Empty comparison slots indicate that the older capture did not exist.

| CSS viewport | Matched baseline states | Current states | Observed layout |
|---|---:|---:|---|
| 360 × 800 | 47 | 51 | Two featured columns, wrapped Arabic labels and compact staff menu. The inquiry action is reachable after scrolling. |
| 390 × 844 | 47 | 51 | Search, browse and quote are visible together. Opening the staff menu pushes the editor down. The focused Next button clears both form fields. |
| 768 × 960 | 46 | 51 | Four featured samples, three catalog columns, collapsible menus and a single-column staff queue. |
| 1024 × 960 | 46 | 50 | Full shop navigation and right-hand staff sidebar. The product summary can expand above the form. |
| 1280 × 800 | 46 | 49 | Four catalog columns, side-by-side checkout and separate execution and quotation queues. |
| 1440 × 960 | 46 | 49 | Four distinct samples, visible three-step section, right sidebar and two-column staff workspace. |

The 301 states include 135 public and login states and 166 staff states. Each has a first screen, full page and measurements. `handoff/comparison-history.json` matches all 278 `accepted/` states on browser, route and viewport. It also matches 92 identically named states in the original four-width `before/` set, all 135 `reviewed/` states and all 31 `resumed/` states. The 56 numbered older admin tabs were excluded from automatic name matching. The original four-width set has no 768 or 1024 captures. `closing-originals.json` records checksums for 1,804 existing evidence files.

After cleanup, `handoff/clean-1593/` contains the final screenshots. The first viewport, full page and lower product rows matched `handoff/painted/` byte for byte at all six widths. The ten additional admin captures show the overview, orders, quotations, products and storefront editor at 390 and 1440. The original 25 products remain and the fictional queues are empty.

Against `accepted/`, 222 first screens and 227 full pages differed in the initial comparison. The new 23 states cover missing-photo products, menus and expanded editor summaries. Staff dates, counts, references and statuses vary with the fictional runs. The counts in `handoff/comparison.json` describe file differences. Reviewers looked at comparison sheets and individual captures to judge the changes. For full homepage imagery use `handoff/painted/` in place of the initial full-page frames.

## Decisions and checks

| Area | What changed and how it was checked |
|---|---|
| Reading order and photography | `early-home.png` and `pair-home.png` show the change from the older single sample to the four choices. The later desktop view removes a repeated folder photograph. The eye moves from search and the Arabic heading to browse or quotation, then to two price and two inquiry paths. The process, catalog and footer remain distinct. |
| Image painting | The first full pages showed one blank tile at 390 and three at 1440 despite successful image loads. Scrolling each row, waiting for decode and paint and recapturing gave 27 painted photo positions per width. `painted/390-lower.png` and `painted/1440-lower.png` show the affected tiles. Thank-you and appointment cards display an explicit unavailable-image message pending approved photography. |
| Type, spacing and direction | `pair-cards.png`, `pair-inquiry.png`, `pair-checkout.png` and `grid-2.png` show joined Arabic labels and aligned totals. English guidance reads left to right. The checkout summary includes the job specification and shipping destination. At all widths the sticker inquiry action opened the correct prefilled product. |
| Staff navigation | `pair-navigation.png`, `pair-storefront.png` and `pair-overview.png` show compact account tools and a distinct active section. Only 360 and 390 have a separate old menu-open capture. The selected desktop section is also visible in workspace pairs. |
| Wizard | `pair-wizard.png` shows that the old persistent footer could mask a field. The current controls follow the fields. `actions/390-keyboard.png` shows a complete focus ring. At six widths Tab reached Cancel and Next, Enter advanced to step two, and touch Back and Cancel worked. The designer accepted the in-flow placement after reviewing these captures. |
| Orders | In the initial invoice check, row centers outside the scrollable list were counted as obscured. `control-confirmed.json` separates these rows. All 34 visible controls tested clear. At every width the last row was focusable and hit-testable, and Enter focused the matching invoice heading. See `pair-oldest.png`. |
| Capture quality | Hidden image waits stalled earlier staff passes. The final run checked rendered images and opened the collapsed product summary separately. Three early development warnings implicated the capture tool's temporary caret style. Repeating the category, search and quote screens with native caret styling produced 18 clean captures. Sign-in shell checks encountered the expected unauthenticated response. |

There were no reported page-width overflows, failed visible image loads, development issue indicators or selected automated accessibility violations across the final 301 states. The compact shop menu passed Escape, forward Tab and reverse Tab at 360, 390 and 768. It has no distinct current-page marker on the quote route. This did not prevent navigation. The comparison covers Chromium viewports and emulated touch. Real keyboards, assistive technology and installed apps still require the device checks in [NEEDS.md](../../NEEDS.md).
