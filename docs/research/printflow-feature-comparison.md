# Reference features and the protected preview

On 15 December 2026 we opened the [reference](https://printflow.oneclick.work/demo/index.php) and signed into the existing private preview in separate browsers. The preview was serving `ed891d0`. This comparison describes that baseline. The [gap analysis](printflow-to-matba3ty-gap-analysis.md) addresses subsequent changes.

| Reference module | Baseline classification | Matba3ty evidence and decision |
|---|---|---|
| Work orders and invoices | Partially implemented | Staff Quick Order, catalog pricing, attachments and print choices exist. Limit to supported products. |
| Job tracking | Partially implemented | Five assigned jobs. The overview had stage filters and an order editor. Production lacked a separate view and progress by line. |
| Quotations | Partially implemented | Five quotes, including pending, offered and accepted. Acceptance ended in follow-up. |
| Treasury | Too complex for the current business | Test outcomes and receipts do not establish account balances. No reconciled opening balances. |
| Customers | Partially implemented | The phone table grouped orders and omitted quote-only contacts. |
| Suppliers | Future business opportunity | No verified purchase or outsourcing register. Establish vendor responsibility first. |
| Expenses | Missing but genuinely valuable | Source dates, categories, account, proof, reversal and approval rules are prerequisites. |
| External production costs | Future business opportunity | Item costs need estimates and actual supplier invoices separately. |
| Services and products | Already implemented for selling, partial for materials | 25 products, four priced and 21 inquiries. Product wizard, pricing, categories and a homepage editor. Stock counts absent. |
| Assets | Not relevant to the current buying workflow | No verified asset register or depreciation policy. |
| Employee payroll | Too complex for the current business | Keep accounts and assignment independent of wages and attendance. |
| Activity history | Partially implemented | Owner audit and price history, plus order timeline. No general financial journal. |
| Reports | Partially implemented | Delivered sales value, discounts, reversals and cost estimates. No cash statement. |
| Meters and waste | Future business opportunity | Machine configuration supports estimating. Actual machine readings and movement logs are missing. |
| Users and permissions | Already implemented for functional permissions | Owner, sales, accountant and overrides. Hosted review covered only the preview owner. Production shares orders access. |

Use `.data/staging-tools/evidence/operations-read-*-settled.png` for the authenticated overview, customers, orders, quotes, products, storefront and reports. Compare `src/lib/{admin,security,job-management,orders,quotations}.ts` for conditions that cannot be inferred from screenshots. PrintFlow has no observed equivalent of the customer configurator, artwork approval journey or bilingual educational pages in this demo.
