# Running Matba3ty

## Start here

Visit `/admin`. On first setup, enter the private setup code from your installer. Choose a username of 3 to 32 English letters, numbers, hyphens or underscores, your recovery email and a password of at least 12 characters. Sign in with that username or email. Supabase manages the account. If you lose access, ask the person managing Supabase to start account recovery.

On a phone, open the dark administration menu. Daily tasks and the shop are first. Expand the production and management groups for less frequent tasks. Save before switching. If someone else changed the record, refresh and check their changes before saving again.

The overview shows overdue work first, then work due today and urgent jobs. Select a number to open its records. An order may need artwork review. Open Production to search by order, product, customer or operator. Choose a stage or an assignee. Open the row, expand production follow-up, assign the operator and set a preparation date. Keep team notes private. Save, then use Return to work list to restore your filters. The preparation date is an internal deadline.

## Publish the homepage

Open Storefront with settings permission. Edit the headline and English guide heading, announcement and links. Add available products or categories, then use the row arrows to set the order. The display count limits the visible featured products. Open section order to show or hide a section. Check both preview widths before publishing. Drafts are private. Publishing changes the public site. Restore puts the previous version in the form for review. Check any missing products or substituted links before publishing it again. If a save response is uncertain, refresh the data and inspect the version first.

## Prepare a product

Choose Products and Add product. Give it an Arabic name, optional English name, category and description. Keep the generated identifiers unless there is a reason to change the public link. Upload the cover first. Use Review to check and save a private draft before the specifications are ready. Choose Request a quote for public jobs that need staff pricing. Use Instant price only after verifying production choices and costs. Save at Review and check the public category. A duplicate starts as a private draft. Archive hides an item while retaining the historical orders. The shop still needs verified prices before direct checkout opens outside demo mode.

The imported catalog starts closed. Under Products, select an item. Each bundle lists its original choices and selling price in Egyptian pounds. Enter your actual cost for every bundle and check the price. Seven imported choices show EGP 1. Keep them inactive until you confirm how to quote them. Check that each service makes sense with the required artwork upload.

For a product priced from paper, enter the paper, size, machine and finishing first. Use millimetres for print dimensions and centimetres for the paper sheet, such as `32x45`. Check the purchase unit and weight. Turn off bundle pricing on the product, select the resources and set quantities, sides, overhead and markup or target margin. A markup adds a percentage to cost. A target margin measures profit as a share of the selling price.

Color and turnaround lists describe choices that share a price. Use separate priced bundles when these choices change the amount. Enter lists with commas. Keep product links and internal codes stable. Use the simulator to check cost, sale and profit before activating the item.

Changing a paper price affects every calculated product using it on the next quote. Bundle prices stay fixed. The bulk percentage tool changes the whole paper list. Download the Excel workbook first. Price history shows who changed a section and the previous and new paper prices. Confirmed orders keep their original prices.

## Open customer requests and checkout

Customer intake in the prelaunch build opens only when all of these are true: the owner account exists, the forced first password change is finished (owner ready), and the owner turns on "فتح استقبال طلبات عروض الأسعار" (quote requests) in Settings. Only the owner can change that toggle. Until then quote links and checkout stay hidden and the server refuses new requests. An owner account created before the bootstrap flow counts as ready without a new password change.

Direct prices and cart checkout additionally need "اعتماد الأسعار بعد المراجعة" (prices verified) in Settings. The owner can turn this on in the prelaunch build after checking prices; turning it off pauses direct pricing again. Manual transfer stays off in prelaunch.

1. In Shipping, set the correct fees and enable only the governorates you serve. The initial Cairo entry is disabled.
2. In Settings or Storefront, check the WhatsApp number: country code 20 and digits only (for example 201515775759). It defaults to the shop order number and is shown to customers for order confirmation. Review minimum prices, shipping terms, artwork instructions and rounding.
3. There is no online payment and no cash on delivery in the customer flow. The customer reviews the server total, confirms the order on the site (it is saved with an order number and tracking code), then taps "إرسال الطلب على واتساب" to send the order summary to customer service, who confirms it there.
4. Test an order in a private test environment before marking prices verified.

## Paper and finishing master data

Under Production and pricing, Papers or Finishing, the owner can press "استيراد أنواع الورق والتشطيب" to add the 130 Print Calc paper types and 18 finishing operations. The import only adds missing rows; it never overwrites a price you filled in, deletes rows, attaches papers to products or activates anything, and pressing it again changes nothing. A fresh empty shop already starts with this master data.

Seeded prices are 0 (unpriced). An active product cannot use a paper or finishing operation priced 0, so fill prices before activating products that use them. Paper size starts at the Print Calc default 70x100 for every paper: verify the real size, and fill gsm where it is blank and sheets per ream where the paper is sold by ream. The papers editor shows the derived price per sheet and per 1000 sheets. To enter a price per 1000 sheets, choose purchase unit "رزمة" (ream), set sheets per ream to 1000, and enter the per-1000 price as the unit price.

Excel import still replaces the whole selected section, so do not use it to add master data on a live shop; use the import button instead.

## Process an order

### Handle an incoming quotation

When a buyer switches from a configured product, check the requested quantity, dimensions and editable notes. Artwork and private design comments stay behind. Ask for any references you need. Confirm piece counts separately for a pack.

For a mixed request you can include a breakdown. Enter the selling amount for each entire line and enter delivery explicitly. The amounts must add up to the delivered total to the piastre. Read the preview before publishing. Both the terms and any breakdown are visible to the buyer and share the 1,000 character limit. Keep internal costs out. If the connection drops, refresh the queue and check the saved version before trying again.

Open the quotation queue from the overview. Search by reference, customer or phone and filter by status. Check all items and open each attachment from its own line. Confirm feasibility, delivery cost and timing with production. Enter the full delivered amount in EGP and write the scope, delivery arrangement and validity terms before publishing. Published offers are visible in tracking. Tell the customer to check their reference. The WhatsApp link opens a draft. Staff must send it themselves.

An accepted offer is a request to follow up. Confirm execution with the buyer on WhatsApp. Only a saved order belongs in sales and production. A rejected or superseded proposal needs a new request. Keep the original for reference.

To convert an eligible offer, open the accepted quote and choose the review action. Match the buyer's address, select the agreed delivery zone and review each product in the original order. Check dimensions, paper, sides, finishing, amounts and customer notes. Upload the final design for each item. Quote attachments are references. Review the server total and confirm the terms with the buyer. Hand over the private tracking code once. If the response is interrupted, verify the saved record before any retry. Look for the linked order in the original quotation. For custom items, packs, incomplete addresses or changed terms, arrange a fresh review with the customer.

### Fulfil an order

Before ordering, buyers can replace one design in the cart. They choose a file, inspect it and select whether to use it or keep the original. A failed upload leaves the saved design in place. A successful change requires another total review. If the buyer already made a transfer, reconcile the existing payment before asking for changes. A cart edit cannot change a saved order. For an order with several items, collect one proof covering every item and ask the buyer to request a revision if any item is missing.

Filtering an order out of the results closes its invoice and actions. Select the intended reference again before printing or changing status. If the buyer edited quantities in another tab during confirmation, compare the saved order to their request. A flagged cart line has an unsent edit. Reconcile the order before removing the flagged line or starting another run.

If a buyer loses the connection while confirming, ask them to check receipt of the order on the same checkout screen. That button looks up the saved order. If they closed the page, have them check recent orders in `/track` from the original browser. Check the order and payment records before asking them to submit or pay again. A recovered confirmation shows the order number and keeps the private code hidden.

Removing the first cart item or replacing the artwork on a surviving item does not create a fresh checkout identity. A conflict requires checking the original order. If the buyer edits delivery after uploading a transfer receipt, the current page retains that receipt and warns them to reconcile the transfer before sending more money. An unsent page reload still needs the file to be selected again.

1. Open Orders, search by name, phone or order number and select the number. Download the artwork. Move the order to design review.
2. Upload one PDF, PNG or JPG proof covering every line. Tell the customer to open `/track` with their order number and private tracking code. Sending a proof makes it available there. It does not send a message.
3. The customer downloads the proof and approves it or requests changes. If they ask for changes, read the message and publish a new proof. Only the latest version can be approved.
4. Start production after approval and any required payment verification. Starting production clears the earlier specification check. For a multi-item job, record the current stage of each item and mark each finished when complete. Verify quality and quantity, save and mark ready. Record shipping and delivery separately. Cancellation is available before production. Select job ticket, quotation or commercial invoice before printing. Tax e-invoicing needs a separate integration.
5. Customers can repeat an order from tracking. This adds the same files and current prices to their cart. They confirm delivery again and send the new order on WhatsApp.

For a counter sale, open Quick Order, add each design and its options, enter delivery details, review the total and confirm. Give the buyer the private tracking code shown once. Counter sales are confirmed on WhatsApp like customer orders. To resume a stopped upload, choose the same file in the same browser. The limit is 20 MiB per file.

## Staff and records

New backup downloads include a checksum. The offline checker in `DEPLOY.md` checks the shop records and attachment references. Keep a separate copy of the private files and account data. The backup checker never changes the shop.

Give each employee a separate account. Sales handles orders. Accounting handles reports. Custom permission selections replace the role defaults. An empty selection uses the defaults. Owners have full access. Disable an account to stop access. Check the activity log after changes.

Excel import replaces the selected section. Use a freshly exported workbook, keep the header names, avoid formulas, and inspect the filename and preview before applying. Wait for validation before selecting another workbook. A change of file requires a new preview. A JSON backup contains private order data. Store it securely. Back up Supabase Auth and file storage separately.

## Quick order recovery and reporting

If a confirmation disappears, leave the dashboard open. Choose the check action in Quick Order. Compare the number and amount with Orders. A lookup can be repeated after a connection failure. If nothing is found, check the queue before deliberately resending the identical submission or returning to price review. A changed price needs explicit confirmation. Switching dashboard sections retains the ticket until starting a new one. Closing the page loses this temporary state. Never create another job to obtain a missing tracking code. Ask the responsible manager to reconcile the customer and proof handoff.

Refreshing the dashboard clears an open price review. Recheck the selected delivery zone and total before confirming. Existing tickets keep their saved delivery fee. If a revised attempt also loses its confirmation, check the original attempt as well. A failed refresh leaves the ticket visible. After an interrupted electronic payment, the buyer should check tracking and contact the shop about any pending attempt before paying again.

The finance report separates all-time booked value including shipping, delivered print value after discounts, shipping, production costs for all delivered jobs including reversals, payment reversals and quote decisions. Read the [definitions](docs/seo/measurement-plan.md) before using these measures. The reported contribution excludes unrecorded expenses.
