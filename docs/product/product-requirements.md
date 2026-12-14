# Acceptance criteria

| Screen | Required behavior | Failure recovery |
|---|---|---|
| Discover | Match Arabic spelling variants and English product identifiers. Link to categories and show eligible price paths | Clear filters or start a custom brief |
| Configure | Only expose configured sizes, stock, finishes, quantity and bundle choices. Display current server EGP and allow a custom request | Clear stale prices. Recalculate before adding |
| Upload | Support phone selection and desktop drop, replacement, retry, progress and notes. Keep invoice proof and artwork distinct | Explain formats and size. Require staff proof even after a successful preview |
| Quote | One to eight items with positive quantities. Optional paired dimensions in mm. Up to three private attachments per item. Custom items need notes. Collect name, Egyptian mobile and optional preferred delivery | Retain the form while open. Validate before review. Return the same reference on retry with the same key |
| Staff | Orders permission controls file access and the quote queue. Filter by state, search by name or number, check specifications, publish delivered EGP total with terms | Reject stale versions. Notify customer manually. Check the recorded decision before scheduling |
| Checkout | Guest order with current server lines, subtotal, discount, delivery, payable total and configured payment method. Each upload can belong to one job | A changed price requires another review. After a lost response, check the original submission without creating a new order. An exact retry uses the same reference. Changed details under a used key require follow-up |
| Tracking | Last 20 web orders and quotations per browser, with number and code for other devices. Offer acceptance and proof approval have distinct effects | Show confirmed state, allow revisions for the current proof, direct payment uncertainty to staff |
| App | Icon, standalone display, shortcut links and safe offline page. Show installation guidance by platform | Reconnect and check the reference before retrying. Never submit a payment in the background |

The shop owner controls direct sale, inquiry visibility, price verification and payment settings. Product material and machine availability must be reviewed before activation. A quote is a written proposal. It does not create a tax invoice or a payment obligation in this app.
