# Who can do what

16 December 2026. The active permission list is authoritative. A custom list replaces the role defaults. Assignment text does not grant access.

| Actor | Task and saved record | Recovery or limit |
|---|---|---|
| Buyer | Search, configure, price or submit a brief, upload, review delivery, confirm, track, review proof and reorder | Check history before retry. Keep the private tracking code. Reorders use current prices. |
| Sales with orders permission | Read brief and attachments, save draft, reconcile freight, publish, open accepted offer, review matching order and collect final files | Refresh on a version conflict. Check saved order before retrying. A linked offer cannot create another order. |
| Operations with orders permission | Open production, filter by operator or due date, open an order, assign and schedule, review proof, record work and QC, ready, ship and record delivery | A replaced proof invalidates checks. A new production version prevents a delayed preflight save from authorizing release. |
| Finance | Inspect receipt and payment state, sales totals, reversals and estimates | No artwork or job notes for finance-only users. Combined finance and orders permission exposes line costs. Test outcomes do not settle balances. |
| Catalog editor | Create, duplicate, preview, validate, publish and archive products through the wizard | Keep historic prices. Check the public catalog after refresh. An unpublished draft stays private. |
| Storefront editor | Save draft, preview, order sections, feature products, publish and restore | Verify the public home in a separate browser. Refresh on a concurrent change before trying again. |
| Owner | Manage permissions, review activity, financial estimates and configuration | Export checks do not establish hosted recovery of Auth and object bytes. |

## Material records still needed

For a future stock register, record material, supplier lot, sheet dimensions and grain, GSM, unit and approved conversion. Store movement quantity in the actual unit, reference, operator, timestamp and reversal link. Count sheets separately from reams, rolls from linear metres and weight from area. Verify opening counts and cutoffs before showing available stock. Separate estimates, reservations, actual consumption, waste, returns and corrections. Reconcile an approved receipt and a completed job before enabling alerts.
