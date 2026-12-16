# Gaps addressed and remaining limits

16 December 2026. Start with the [hosted comparison](printflow-feature-comparison.md). The following controls use the existing shop document. No migration or reseed is needed. See [verification](../../REPORT.md) for deployment status.

| Gap | Implementation | Remaining boundary |
|---|---|---|
| Daily work | The overview and production list use authorized orders, Cairo dates, stage, assignee, search, proof and QC status. Selecting a count clears other filters. | Internal due dates are preparation dates. They cannot predict courier delivery or press capacity. |
| Mixed jobs | Each order line retains product, options, price, quantity and final upload. Multi-line printing adds waiting, printing, checking and finished flags in the versioned job. Every item must finish before QC and release. | One customer approval for the entire order. Operator and date are shared. No extra methods or stock claims. |
| Quote conversion | Store supplied item and freight amounts. Convert a supported accepted quote through Quick Order with fresh final artwork. Check server pricing and links atomically. | An incomplete destination, custom item, pack, changed configuration or unmatched amount requires staff review. Free text and the selected delivery service require human confirmation. A missing one-time tracking code still requires support. |
| Customer history | Group sales and quotation contacts by phone, show all associated names and allow separate drill-down. | Shared phones are ambiguous. No verified person/company identity, credit account or private CRM notes. |
| Financial controls | Transfer terms in price review, separate verified and simulated payment, hold reversed production and dispatch, estimated delivered value. | No accounts payable, collection allocation, cash close or legal invoice. Recording an already shipped delivery remains possible. |
| Buying journey | Default minimum pieces, explicit quantity from search, filenames during review and per-item artwork replacement in the cart. | The English guide and translated product pages still hand off to Arabic controls. A saved order needs staff follow-up for any design change. |

The reference allows broad supplier, payroll, inventory and meter management. Recreating these today would require accounting and shop inputs missing from [NEEDS.md](../../NEEDS.md). Preserve the separation between buying, producing, collecting and reconciling.
