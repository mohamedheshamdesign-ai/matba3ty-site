# Server API and persistence

All business calculations live in `src/lib`. `/api/v1` is the versioned transport. Responses containing user data use `Cache-Control: no-store`; customer serializers exclude costs, margins, price snapshots, credentials and tracking hashes.

| Endpoint | Contract |
| --- | --- |
| GET `/api/v1/catalog` | Public product choices, labels, shipping and shop settings; no cost resources. |
| POST `/api/v1/quotations` | Send `action=prepare` before the first brief to establish the guest cookie. Send a UUID `key`, name, phone, destination and items. A same-session retry returns the original reference without repeating the code. A changed brief or different session with that key conflicts. Use `action=lookup` with the reference and session or private code. |
| PATCH `/api/v1/quotations` | Decide an offered version using `number`, optional `token`, `version` and `decision` of `accepted` or `declined`. A decision creates no order or payment. |
| PATCH `/api/v1/admin/quotations` | Staff with orders permission publish a pending version using the number, current version, positive EGP total and terms. The same permission grants the queue and attached file access. |
| POST `/api/v1/history` | Return the most recent 20 guest orders and 20 quotations in this browser session. Includes only reference, date and status. |
| POST `/api/v1/quote` | `LineInput` returns a server quote and option labels. This request never creates a guest session. |
| PUT `/api/v1/uploads` | Multipart file parts with an upload-attempt UUID, hash, name, purpose, size and zero-based index. Submit the part count as index to assemble and verify. Parts are isolated by attempt and purpose; proof files require orders permission at both route and storage boundary. |
| POST `/api/v1/setup` | One-time owner setup using a private setup token, username, password and recovery email. |
| PATCH `/api/v1/tracking` | Private order credentials and action `download`, `revise`, `approve` or `reorder`. Reorder requires a stable UUID `reorderKey`; retry the same operation with that key from the same browser session after an uncertain response. Proof decisions require the current proof ID. |
| POST `/api/v1/admin/orders` | Sales desk checkout with orders permission. |
| POST `/api/v1/admin/orders/recover` | Read the original reviewed submission with current orders permission, matching seller ID digest, browser session, customer, total, review and bound files. Returns an `order` containing `id`, `number`, `total`, `existing` or null. Conflict requires reconciliation. No tracking code, new writes to the order, pricing, payments or uploads. |
| POST `/api/v1/paymob` | Starts a single hosted checkout for an owned, unpaid Paymob order when enabled. |
| POST `/api/v1/paymob/webhook` | Signed provider transaction callback. Only verified settlement changes payment status. |
| POST `/api/v1/uploads` | Multipart `file`, `purpose=design\|receipt`; returns private upload UUID. |
| POST `/api/v1/orders/preview` | Validates the job and owned unused uploads. Returns priced lines, delivery, discount, total and `reviewId`. `reviewBeforeTransfer` allows review before attaching the receipt. |
| POST `/api/v1/orders` | Submit the same reviewed input, including the UUID `idempotencyKey`, plus `expectedTotal` and `reviewId`. Transfers require a receipt. A changed review requires fresh pricing even if the total is unchanged. Exact saved retries return the original order without the one-time code. Changed submissions with the same key return 409. The same review contract applies to staff orders. |
| PATCH `/api/v1/admin/home` | Settings permission. Send `action` of `draft` or `publish`, `value` and editor `version`. Publication preserves the previous home. Restore is reviewed in the form before another write. |
| POST `/api/v1/admin/media?scope=catalog` or `scope=settings` | Matching permission required. Send one JPEG, PNG or WebP body up to 3 MiB. The store re-encodes it and returns a scoped ID. |
| GET `/api/v1/media/[id]` | Public only for a visible homepage image or an available product reference. Unpublished media requires the corresponding staff permission. Customer artwork uses a separate private endpoint. |
| PATCH `/api/v1/admin/jobs` | Orders permission. Send `kind=job` or `kind=draft`, `number`, and versioned `value`. Assignments and quotation drafts are private. A stale version conflicts. |
| POST `/api/v1/orders/recover` | Send the same complete submission from the original browser. Returns `confirmation` containing the saved ID, number, total and `existing: true`, or `null` if no match has been saved yet. This lookup never creates an order or starts payment. |
| POST `/api/v1/tracking` | `number`, optional `token`; token or original guest cookie required. No customer address returned. |
| POST/DELETE `/api/v1/auth` | Staff login/logout; HttpOnly server cookies. |
| GET/PATCH/POST `/api/v1/admin` | Permission-scoped dashboard, validated section replacement with version, bulk paper percentage. |
| POST `/api/v1/admin/simulate` | Catalog permission; private full quote. |
| PATCH `/api/v1/admin/orders` | Orders permission for state transitions; finance permission for transfer verification. |
| GET `/api/v1/admin/files/[id]` | Authorized staff; design/orders or receipt/finance; 60-second signed attachment URL. |
| GET/POST `/api/v1/admin/excel` | Catalog permission; XLSX export and validated preview/import, version required. |
| POST/PATCH `/api/v1/admin/staff` | Staff permission; Supabase user creation and role registry updates. |
| GET `/api/v1/admin/backup` | Backup permission; sensitive JSON export, audited. |

Mutating browser requests must send an Origin exactly matching `SITE_URL`; guest session cookies bind uploaded files and checkout. A future React Native client can reuse the domain layer but needs an explicit mobile authentication/authorization contract and cookie handling; mobile bearer auth is not implemented. Do not disable the origin check to ship a mobile client.

Public prelaunch additionally requires the request destination to be its configured canonical host or explicitly enabled review host, with Origin matching that same destination. A canonical Origin header cannot authorize an immutable or alternate deployment address. Host and forwarded-host request headers cannot override the destination used by this application guard. Actual adapter URL handling requires hosted verification before release.

Money enters as decimal strings; Decimal and the supplied reference engine perform calculations. Customer-supplied prices are never accepted as authority; `expectedTotal` only detects a changed reviewed total. Production checkout also requires owner-verified prices. Orders hold frozen sale/cost/input/snapshot records. Discount applies to item subtotal and shipping is separate.

New orders store a digest of the validated checkout request. The comparison treats equivalent decimal totals and discount code case as equal. The original browser can recover a matching guest confirmation even after a price change. A conflict or a record saved before digests were available requires checking the original order in tracking. A missing confirmation may mean the original request is still in progress.

The storefront keeps a local `mt_checkout` marker containing only the original checkout key and submitted cart line IDs. A surviving submitted line retains its checkout key after another line is removed or artwork is replaced. The marker is saved under the same supported browser lock as cart writes and checked again before submission. It contains no customer fields or file contents. Server validation, exact retry handling and saved-key conflicts remain authoritative. A malformed marker blocks checkout and asks the buyer to check recent orders. Browsers without the lock must use one editing tab.

State uses private Postgres JSONB with revision-based optimistic concurrency; one RPC atomically saves orders, upload ownership links and audit. Staff roles are validated server-side on each request. RLS has no browser allow policies and service_role is server-only. This deliberately uses an API boundary instead of exposing tables to the browser. It is not a normalized high-volume order database: document growth and five retry contention limit require load testing and later table separation.

Upload metadata is reserved in the revision-checked shop document before writing private bytes. A failed or uncertain object write leaves a retryable upload record; the same file can verify or repair its exact path. Completion auditing follows byte verification. Creating Auth users and updating the staff registry are also separate operations; reconcile partial failures before retrying. Backups export state, not Auth credentials or stored file bytes. These limitations need operational handling before launch.

Reference parity uses unchanged shared `pricing.js`, `pricing-rules.js` and `decimal.js` under `src/lib/vendor`, compared against `reference/shared`. The supplied Pro HTML and BUILD-NOTES identify these as the authoritative shared server implementation. Unverified fictional fixtures are not a price list approved for real orders.

## Operations update, 16 December 2026

Staff can include `sourceQuote` with the accepted quotation number and version in the existing order preview, confirmation and recovery paths. Submit the final reviewed lines and `confirmedTerms` set to true for confirmation. The server checks the current owner or orders permission, customer, normalized delivery address, active items, quantities, supplied dimensions, eligible artwork, delivery-inclusive total and any structured line and freight amounts. A conversion uses cash on delivery. Confirm free-text details with the buyer. The quotation and order are linked within one shop revision. A replay never returns another private code. Check the linked order after a lost response.

When replacing a proof in the order PATCH request, include `previousProofId` and `reviewedFeedback` from the last review. A different proof or feedback state requires a refresh. Entering production advances the job version, clears the preflight check and initializes a job if needed. Reload before recording quality review. For multiple rows, send one `items` entry per line in the original sequence using `waiting`, `printing`, `checking` or `finished`. All lines must finish before release. A reversed payment holds production, readiness and shipping. The customer view excludes the job plan.
