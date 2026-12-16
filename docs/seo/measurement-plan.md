# Business measurement

## Operational report available to finance

`src/lib/admin.ts` calculates all-time metrics with Decimal arithmetic. Counts exclude cancellations from open and delivered work. Booked value includes freight and excludes reversed payments. Delivered merchandise excludes reversed jobs and freight, with discounts already applied. The average uses retained delivered orders. The contribution proxy deducts production costs of all delivered jobs, including reversals. It does not establish net income or cash collected. Reversal exposure sums order face values, including freight. Product values precede order discounts and count a product once per job. Quantities use order units, including bundles. Repeated phone groups are a rough signal of repeat demand. Shared numbers and multiple phones distort the measure.

Quote acceptance equals accepted divided by accepted plus declined. Show no rate when there are no decisions. Keep pending and awaiting-reply counts separate. Conversion now persists reciprocal quotation/order links; distinguish accepted/unconverted offers from linked orders. Acceptance alone is not a sale.

Public pre-launch orders are marked and excluded from financial order totals. The public host also excludes preserved private-preview fixtures from its queues. Use operating lists for incoming request workload; zero financial totals do not mean no requests were received. Saved order value includes delivery, delivered merchandise excludes delivery, and neither proves collection. Collected cash, customer balances and net income are not available from these reports. A simulated result and an order face-value reversal are not real payment/refund evidence.

## Instrumentation requiring consent and account configuration

Reviewed the [GA4 commerce event reference](https://developers.google.com/analytics/devguides/collection/ga4/ecommerce) on 15 December 2026. No tracking provider is connected. Exclude fictional sessions, employees and internal testing. Establish consent, retention, approved destinations and deletion handling before collection.

| Proposed event | Trigger and denominator |
|---|---|
| `view_item_list`, `select_item`, `view_item` | Visible collection, actual selection and opened product. Compare eligible visits by route family and device. |
| `search` | Submitted search. Count valid results and product visits. Omit raw queries. |
| `artwork_upload_completed` | One confirmed assembled upload per logical attempt. Exclude retries and filenames. |
| `add_to_cart`, `remove_from_cart`, `begin_checkout` | Successful changes and first nonempty checkout per journey. Measure completion from distinct starts. |
| `purchase` | One authoritative committed transaction after business reconciliation, deduplicated using an approved opaque analytics ID. Track later reversals separately. A callback retry, recovered receipt or browser redirect is never another purchase. |
| `generate_lead`, `quote_accepted` | One created brief and one accepted decision. Compare qualified offers per request and decisions per offered cohort. |
| `reorder` | Start with a successful repeat handoff. Evaluate confirmed repeats within 60 days of eligible deliveries with complete follow-up. |

Compare 28-day cohorts by entry family, device and approved referral category. Use Search Console and Bing Webmaster Tools for verified public URLs. Classify known AI referral hosts in aggregate, discard paths and parameters and keep missing sources unknown. Do not infer citation counts. Watch revisions, wrong artwork, cancellations, payment reversals and contribution alongside conversion. Exclude personal details, order references, tokens, private artwork, payment data, file metadata and free text. No lifts or field percentiles have been measured.
