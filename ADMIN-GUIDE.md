# Running Matba3ty

## Start here

Visit `/admin`. On first setup, enter the private setup code from your installer. Choose a username of 3 to 32 English letters, numbers, hyphens or underscores, your recovery email and a password of at least 12 characters. Sign in with that username or email. Supabase manages the account. If you lose access, ask the person managing Supabase to start account recovery.

On a phone, swipe across the dark menu to reach all sections. Save each section before switching. If someone else changed it first, refresh and check their changes before saving again.

## Prepare a product

The product editor has separate controls for active sale and collecting inquiries while sale is closed. New imports allow inquiries and keep sale off. Review those settings for existing installations. A custom inquiry can describe a job without naming a listed product. The shop still needs verified prices before direct checkout opens outside demo mode.

The imported catalog starts closed. Under Products, select an item. Each bundle lists its original choices and selling price in Egyptian pounds. Enter your actual cost for every bundle and check the price. Seven imported choices show EGP 1. Keep them inactive until you confirm how to quote them. Check that each service makes sense with the required artwork upload.

For a product priced from paper, enter the paper, size, machine and finishing first. Use millimetres for print dimensions and centimetres for the paper sheet, such as `32x45`. Check the purchase unit and weight. Turn off bundle pricing on the product, select the resources and set quantities, sides, overhead and markup or target margin. A markup adds a percentage to cost. A target margin measures profit as a share of the selling price.

Color and turnaround lists describe choices that share a price. Use separate priced bundles when these choices change the amount. Enter lists with commas. Keep product links and internal codes stable. Use the simulator to check cost, sale and profit before activating the item.

Changing a paper price affects every calculated product using it on the next quote. Bundle prices stay fixed. The bulk percentage tool changes the whole paper list. Download the Excel workbook first. Price history shows who changed a section and the previous and new paper prices. Confirmed orders keep their original prices.

## Open checkout

1. In Shipping, set the correct fees and enable only the governorates you serve. The initial Cairo entry is disabled.
2. In Settings, add WhatsApp with country code 20 and digits only, contact details, the banner and page text. Review minimum prices, shipping terms, artwork instructions and rounding.
3. Cash on delivery is available by default. Enable manual transfer only after entering the correct instructions. The customer sees the reviewed total before attaching a receipt. Confirm the money arrived before approving the transfer.
4. Test an order in a private test environment. Mark prices verified only when you are ready to accept orders. Turn verification off to pause new production orders.

## Process an order

### Handle an incoming quotation

When a buyer switches from a configured product, check the requested quantity, dimensions and editable notes. Artwork and private design comments stay behind. Ask for any references you need. Confirm piece counts separately for a pack.

For a mixed request you can include a breakdown. Enter the selling amount for each entire line and enter delivery explicitly. The amounts must add up to the delivered total to the piastre. Read the preview before publishing. Both the terms and any breakdown are visible to the buyer and share the 1,000 character limit. Keep internal costs out. If the connection drops, refresh the queue and check the saved version before trying again.

Open the quotation queue from the overview. Search by reference, customer or phone and filter by status. Check all items and open each attachment from its own line. Confirm feasibility, delivery cost and timing with production. Enter the full delivered amount in EGP and write the scope, delivery arrangement and validity terms before publishing. Published offers are visible in tracking. Tell the customer to check their reference. The WhatsApp link opens a draft. Staff must send it themselves.

An accepted offer is a request to follow up. Confirm payment and execution with the buyer separately. Only a saved order belongs in sales and production. A rejected or superseded proposal needs a new request. Keep the original for reference.

### Fulfil an order

Filtering an order out of the results closes its invoice and actions. Select the intended reference again before printing or changing status. If the buyer edited quantities in another tab during confirmation, compare the saved order to their request. A flagged cart line has an unsent edit. Reconcile the order before removing the flagged line or starting another run.

If a buyer loses the connection while confirming, ask them to check receipt of the order on the same checkout screen. That button looks up the saved order. If they closed the page, have them check recent orders in `/track` from the original browser. Check the order and payment records before asking them to submit or pay again. A recovered confirmation shows the order number and keeps the private code hidden.

1. Open Orders, search by name, phone or order number and select the number. Download the artwork. Move the order to design review.
2. Upload one PDF, PNG or JPG proof covering every line. Tell the customer to open `/track` with their order number and private tracking code. Sending a proof makes it available there. It does not send a message.
3. The customer downloads the proof and approves it or requests changes. If they ask for changes, read the message and publish a new proof. Only the latest version can be approved.
4. After approval and any required payment verification, move through production, ready, shipped and delivered. Cancellation is available before production. Select job ticket, quotation or commercial invoice before printing. Tax e-invoicing needs a separate integration.
5. Customers can repeat an order from tracking. This adds the same files and current prices to their cart. They confirm delivery and payment again.

For a counter sale, open Quick Order, add each design and its options, enter delivery details, review the total and confirm. Give the buyer the private tracking code shown once. Counter sales use cash on delivery. To resume a stopped upload, choose the same file in the same browser. The limit is 20 MiB per file.

## Staff and records

New backup downloads include a checksum. The offline checker in `DEPLOY.md` checks the shop records and attachment references. Keep a separate copy of the private files and account data. The backup checker never changes the shop.

Give each employee a separate account. Sales handles orders. Accounting handles receipts and reports. Custom permission selections replace the role defaults. An empty selection uses the defaults. Owners have full access. Disable an account to stop access. Check the activity log after changes.

Excel import replaces the selected section. Use a freshly exported workbook, keep the header names, avoid formulas, and inspect the filename and preview before applying. Wait for validation before selecting another workbook. A change of file requires a new preview. A JSON backup contains private order data. Store it securely. Back up Supabase Auth and file storage separately.
