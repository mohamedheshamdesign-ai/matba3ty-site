# Owner inputs for launch

## Current audit checkpoint, 19 December 2026

- Source is synchronized to GitHub `main` at `264cc869fe13473525a069e571f8a2fc8f4eda1e`. Current live evidence remains historical (17 December): the public catalog returned zero products without a deployed SHA; preview protection/effective hosting settings and protected-token access were unverified. No live reread or provider action was made in this checkpoint.
- Commercial facts are unresolved and conflicting across handoffs. The 18 December progress entry reports prices for **46** listings, including preliminary seeded values; the recovery handoffs describe **25** original listings and all inquiry-only, with no verified machinery, costs, stock, finishes, freight, or minimums. `mb-print` confirms defaults/seeds/tests are not proof of shop capability or a valid public price. Until the intended catalogue and real shop facts are reconciled, retain inquiry-only semantics, preliminary labels and the structured-data price gate. Do not enable direct pricing/checkout based on fixtures.
- Current local verification: 414/414 unit tests pass after normalizing a CRLF-sensitive CSS assertion; lint has two warnings; typecheck currently fails on stale ignored `.next` route files from before the route-group move. A project build hook would overwrite pre-existing modified/untracked `public/shop` image files, so no build was run. Production and browser tests remain outstanding.
- Historical local screenshots show unavailable-image panels for `كروت شكر` and `كروت مواعيد` (`.data/launch-visual/home-390.png`, `home-1440.png`, fixture `20261217001`). Confirm approved imagery or use a deliberate fallback before visual acceptance; this is local historical evidence, not current hosted evidence.
- Security review of the latest main found unresolved data-governance needs: define age-based retention/deletion for WhatsApp click leads and browser attribution; clearly distinguish a recorded WhatsApp click from a sent message or confirmed lead; decide analytics consent/events and exclude admin/auth routes from third-party tracking; confirm which staff roles need access to customer phone/name fields. Until defined, do not add tracking IDs or treat click lead inputs/price/source as authoritative. Existing server authorization, no-store, Origin checks, rate limiting and password-operation locks were observed positively; hosted Auth/object recovery remains unverified.
- Owner request on 19 December explicitly forbids production deployment or production infrastructure changes. GitHub publication remains authorized only after independent review and exact-path/secret checks. No private credentials, real data or external writes may be used.
- Hosted reread 20 December shows the current Vercel public page serves 46 inquiry listings with preliminary prices, no direct products, open request navigation and closed checkout. The deployed SHA/effective settings remain unverified; this does not clear release acceptance. The intended catalogue/pricing source is still commercially unverified despite being technically visible.
- Browser release gate remains open: the earlier targeted privacy/visual run passed 4/4 with screenshots, but it predates the latest fake-ID positive assertions and stricter image readiness checks, which have not been browser-run. The full 92-case suite ended 43 passed/49 failed due to stale assumptions, rate-limit exhaustion and workflow mismatches. Port 3100 has no listener and the Playwright config would start its own server, so no rerun was made under the no-duplicate-demo rule. Do not claim complete browser acceptance. Physical-device testing and a baseline visual comparison remain open.
- Fresh security review found that public navigation without new UTM parameters cleared valid tab-session attribution. The source fix and focused regression are in progress; browser verification remains subject to the existing-demo rule. Owner decisions remain needed for analytics consent/events, which human-readable UTM campaign values are allowed (current character filtering cannot prove a value is non-identifying), and an age-based retention/deletion policy for click records. Lead status still means staff-marked, not a verified message sent.

## Current Vercel launch gates, 17 December 2026

Latest local recovery source passes **320/320 unit tests across 39 files**, focused upload/reorder/backup/cart/pause suite **54/54**, TypeScript and lint. Fresh final backend/security/QA re-review is pending. Password recovery is bound to the exact captured operation and never replays an Auth password update; one global lock prevents overlapping staff operations, failed global revocation is retried, and an `updating` lock without its exact committed Auth marker remains held for reconciliation. A bootstrap reservation without a matching Auth user also remains held: do not expire, reset or retry it from an empty listing alone because an original create request may still be in flight. Verify production public signup is disabled before bootstrap. No provider setting was changed.

The existing fictional demo directory is present, but port 3100 has no listener. No server was started: the project requires reuse of its existing isolated demo, and the configured Playwright server starts Next with environment loading. There are no current storefront screenshots; phone/desktop visual acceptance is open. A local production build also remains outstanding. Do not infer visual or release acceptance from unit checks.

**Storage retention remains unresolved:** no owner-approved age, capacity or deletion policy exists for abandoned chunk parts or unreferenced objects. New in-request exact-path cleanup is local source preparation, not a deployed retention sweep. Do not delete existing/private referenced objects or invent a retention period. Hosted recovery still needs coordinated Auth, state and private-byte acceptance.

Legacy private uploads without `sessionHash` or `contentHash` cannot be safely reused for reorder or issued a signed download URL. Before restoring access to those records, verify their object keys against the owning order/quotation and migrate bytes to canonical `<sessionHash>/<uploadId>` paths with matching size and SHA-256. No legacy object was inspected or changed. Proof chunk writes now recheck the active staff permission at storage, but abandoned parts still have no approved retention sweep.

Read-only live observation `.data/vercel-recovery-observation.json` at `2026-12-17T15:13:55Z` reports www HTTP 200/noindex on Vercel, apex 308 to www, and a catalog API response with zero public products; the response has no deployment SHA, so the running source is not identified. The protected preview timed out and its effective Vercel protection/settings could not be inspected because the current session has no Vercel CLI/provider credential. Do not claim launch acceptance from the HTTP status.

The separate production project `lzsholmnnqjuloakzzjb` remains the exact empty target described below; its latest current-row shape readback is `.data/vercel-baseline-shape.json` at `15:57:15Z`, revision 2. No production Auth user, customer request, private object, provider setting or DNS record was written. Production bootstrap did not run because access to the existing protected token source was rejected by tool permissions. Do not ask the owner to paste a token or replace it.

Local implementation pins production and preview, accepts only the exact empty production baseline, keeps mutations/uploads closed until owner setup, uses the existing token-protected HTTPS setup path with Auth response-loss reconciliation, and gates Vercel Preview. It also isolates chunk parts by attempt and purpose, rechecks proof permissions after async file reads, and persists reorder operation IDs before copying artwork so retries can resume without duplicate object writes/cart items. Hashless/corrupt legacy proofs cannot be downloaded; legacy unbound/hashless files require safe migration or re-upload. Latest checks: 320/320 unit tests across 39 files, focused 54/54, typecheck and lint. The earlier production dependency audit reported zero findings; package manifests have not changed since that audit. Offline phone/desktop smoke evidence is historical and does not cover the storefront. Fresh final backend/security/QA review is pending.

**Production catalog input needed:** The owner authorized 25 original products with four direct estimate items and 21 inquiry items. Current source seed values are explicitly demo assumptions (experimental machine, paper rates/specifications, finishing and delivery fees). To avoid unsupported shop promises, the production initializer currently keeps all 25 as inquiries and exposes no machine/material/size/finish/delivery/minimum values. The four direct estimate items are therefore not enabled. Verify the actual machine/processes, stock/GSM/sheet sizes and costs, supported product configurations/finishes, delivery coverage and fees, and minimum job/order rules before restoring that split. Until then keep every listing inquiry-only.

The owner has already authorized reviewed publication and deployment, but do not deploy until independent reviews, safe build/hosted verification, effective Vercel project settings/source identity, preview protection and actual-domain acceptance are resolved. Bootstrap remains blocked because tool permissions rejected access to the existing protected token; do not request it in chat or replace it. Preserve noindex and payment/dispatch/message holds. Continue independent local work without another approval request.

## Historical separate-project creation handoff, 17 December 2026

A separate production project now exists under the owner's narrow no-charge approval: **matba3ty-production**, ref `lzsholmnnqjuloakzzjb`, organization **Matba3ty Site** (`ahetuctwbugnifvmooeb`, Free plan, sole Owner), region `eu-central-1`, status `ACTIVE_HEALTHY`. It has zero public tables, reported estimated zero Auth users/storage objects and zero selected billing add-ons. Its database password is stored only in owner-private DPAPI-encrypted `.data/owner-access/production-db.dpapi`; non-secret metadata is in `.data/owner-access/production-project.json`; verification at `2026-12-17T10:28:09Z` is `.data/production-project-verification.json`; capacity readback at `10:27:36Z` is `.data/recovery-capacity-check.json`. The provider API accepted the creation with no upgrade, payment, subscription or add-on requirement, and the organization stayed Free. Two of two standard active Free project slots are now in use (`activeFreeProjectCount: 2`, `remainingStandardFreeSlots: 0`), so no further free project can be created. The Dashboard-only quota endpoint remains `401` to the existing CLI session; an independent pre-creation security review had recommended stopping before creation pending Dashboard confirmation or explicit owner acceptance, and that caveat is recorded in `PROGRESS.md`. The provider `created_at` (`2026-12-17T09:26:52.720664Z`) differs from local script timestamps around `10:25Z` on the local clock by about 59 minutes; the `-Execute` run's own preflight capacity snapshot listed only the preview project, so no earlier creation occurred. The DPAPI file is tied to this Windows account; if lost, reset only the new project's database password through Supabase.

The existing preview project **matba3ty-site** (`hqaifsdftuchvtqsjyzf`) is unchanged: same ref, organization, region, status and created_at; its database, Auth and private objects were not queried or modified. No Netlify, DNS, application, source or deployment change was made in this step. Production still returns HTTP503 and protected preview HTTP401. The new project is an empty target, not a recovered shop.

Next unfinished action: prepare and independently review a production recovery plan for the new empty project before any source-pin change or deployment. This must cover compatible schema, chosen production catalogue/shop settings, coordinated Auth/staff/password-state and private-object recovery, and where legitimate production records belong versus staging fixtures; preserve preview data unchanged. The current source still pins the preview project ref in `src/lib/prelaunch-server.ts` and `scripts/netlify-runtime-policy.cjs`, and Netlify production still lacks five required runtime values and has the external broad-scope `PRELAUNCH_SERVICE_ROLE_KEY`. Hold deployment and preserve the preview. No owner credential or Dashboard step is needed for read-only planning; resolve production data provenance before any record copy. Do not ask for credentials in chat.

All earlier owner Dashboard procedures, capacity conclusions and recovery notes below are historical and superseded by this handoff.

## Latest recovery preparation, 17 December 2026

At that earlier time, authenticated inspection found exactly two accessible healthy projects: `matba3ty-staging-f1562b86` and `scopy-hq`, each in a Free organization owned by this account. Both standard active Free slots were occupied. No paid organization or branching capacity was available; a special account quota exception is not exposed by the inspected API and the signed-in Dashboard form was not inspected. Neither project was a verified spare production target. Preserve both; do not pause/delete/transfer/repurpose a project or purchase capacity.

The only owner step currently needed is a read-only Dashboard capacity check, if desired: choose **Matba3ty Staging f1562b86**, open **New project**, and stop if a limit/upgrade/payment message appears. Share ordinary message text only, never credentials. Exact conditional creation steps for a genuinely available no-charge slot, all production environment names, and the separate Edge repair are in [the recovery guide](docs/operations/production-recovery-2026-12-17.md). Do not create a project on a billable plan as part of these instructions.

Production remains HTTP503 and preview remains protected HTTP401. Deployment is held until distinct backend identities, complete recovery, correct build/runtime settings and applicable checks pass. This session made no data/secret/provider/DNS changes. The source still pins production to preview, so the prepared runtime matrix deliberately has no production target and cannot be applied as a release. Full Auth recovery and legitimate production-data placement remain unverified. Older launch authorization does not bypass the current isolation/testing gate.

Later readback found an external `PRELAUNCH_SERVICE_ROLE_KEY` definition assigned to production and deploy-preview with Builds/Functions/Runtime scopes; this session did not add or modify it. The actual value is unverified, the other five settings remain missing, and deployments are unchanged. Preserve the external setting during inspection; resolve its extra contexts/scopes privately before any future release. The local checker now rejects those metadata defects even for masked/overridden account credentials. No credential should be pasted into chat.

## Current incident blocker, 17 December 2026

GitHub and Netlify access work, the intended repository/main is linked, and DNS already reaches Netlify. No registrar action or renewed build/push/deploy approval is needed for this incident. Production `6b231d62acdb23bceef4e038` returns HTTP 503 at the Edge because its site runtime inventory is empty. Exact missing Functions variables are `NEXT_PUBLIC_MATBA3TY_PRELAUNCH`, `NEXT_PUBLIC_MATBA3TY_STAGING`, `MATBA3TY_STAGING_GATE`, `SITE_URL`, `PRELAUNCH_PROJECT_REF` and `PRELAUNCH_SERVICE_ROLE_KEY`.

One backend decision/input remains: make an appropriate separate Matba3ty Supabase target available under an existing entitlement, preserving both occupied projects and the current production DB/Auth/private files. Only the current shared Matba3ty backend and an unrelated project are accessible. The code pins public prelaunch to the preview backend; restoring its key under another name does not isolate them. Resolve which side moves and verify coordinated recovery before any migration or production release. Do not purchase a project, pause another service, repurpose the unrelated project, reset data or paste credentials into chat.

After that boundary is verified, restore the correct production server credential privately via Netlify's environment interface or an authenticated captured CLI/API flow, with production context and Functions scope. Retain preview-specific settings. No valid secret has been replaced or invented, and no production credential has been exported to local development. Local browser checks use the existing isolated fictional demo; a local Supabase configuration requires a suitable separate development target.

See [the incident record](docs/operations/production-incident-2026-12-17.md) and newest `PROGRESS.md`. The older DNS, repository-link and ready-production statements below are superseded by current observations.

## Current launch gates, 17 December 2026

GitHub and Netlify account access work. Application source is published at `3f23aa119bf948e43f0f17322b21e887dc549f53`; later commits are handover notes. Protected preview `6b231a8876eb643e3fd761fd` passed hosted gate/admin/catalog/private-file checks; old production is unchanged. There is no verified automatic link to the requested GitHub repository. No additional free Supabase project capacity is verified; do not pause another project, create a billable project or spend money to isolate production.

- Connect the existing Namecheap DNS-management session through an authorized account flow. Current www still targets `cname.easy-orders.net`; apex has no A answer. Nameservers and all five forwarding MX records remain unchanged. Verify the exact site-specific apex and www targets at Netlify after production acceptance before any DNS write.
- Make an isolated production backend available under an existing entitlement, including a verified recovery target. Production and preview currently share the Supabase document, Auth and private bucket; public filtering is not database isolation. Two active projects are present. A third free project is not verified. Separate tables alone would leave project-wide credentials and shared Auth locks and are not a safe quick migration. No migration/reset/backfill or hosted fixture write was performed in this launch phase.
- Verify coordinated Auth/shop/object recovery before production. Read-only revision91 checkpoint preserves25products,11orders,7quotes,2staff and27privateobjects with matching bytes. It does not contain verified password-hash restoration. Preserve existing credentials without resetting them.
- Production Functions settings still need acceptance after backend isolation. The new preview's explicit deploy-specific settings passed gate/admin/private-file tests. Keep production pre-launch/public/noindex, preview protected/noindex and Paymob disabled. Missing/conflicting hosted modes fail locally before provider access.

The owner has already authorized necessary checks, reviewed push, existing-site deployment and reversible domain cutover. Additional release permission is not needed. The remaining account action is to connect Namecheap and provide an isolated production Supabase target under an existing entitlement, using official private flows. Physical-device checks, full recovery and commercial inputs remain explicit gates. See current `REPORT.md`, `DEPLOY.md` and `PROGRESS.md`; all older entries below are historical.

## Historical publication/cutover inputs, 16 December 2026

- GitHub: grant `mohamedheshamdesign-ai` write access to `matba3tystore/matba3ty`, or sign into an existing account that has it. The approved push was attempted and rejected403. Do not share tokens in chat.
- Registrar: sign into the existing domain's DNS-management account. The prepared change is only `www` CNAME → `matba3ty-demo-f1562b86.netlify.app`; original value `cname.easy-orders.net` is retained for rollback. Nameservers/apex/email stay unchanged. The current browser still sees Easy Orders; Netlify production is ready but not serving this domain yet.

No further spending/build/push/deployment permission is needed. Production package and review tests are complete; finish custom-domain TLS and actual-domain tests after account access. The new admin's initial login and forced-change restriction work; use local `Admin-Access.cmd` for owner-private credentials. Keep live payments, production, dispatch and automatic messages off. Physical-device and commercial/recovery/policy inputs below remain future activation limits.

## Final publication in progress, 16 December 2026

The current owner explicitly reauthorized GitHub publication, production builds and deployment to the existing domain. Earlier local-only statements below are historical. Existing GitHub and Netlify account access works. DNS still points `www` to `cname.easy-orders.net`; registrar nameservers identify the existing registrar service. No authenticated registrar/domain-management connection is available in the current tooling. A verified replacement and precise reversible CNAME change must precede cutover; preserve all other records. No new purchase or domain is needed.

The nine manual figures have been corrected from actual sanitized hosted captures, with an additional overview crop corrected during reinspection. PDF remains 57 pages, with all pages inspected independently across design and QA. Native Word rendering is now available and produced 59 pages; editable source is preserved. Final contents/native visual evidence is being recorded. The requested administrator was provisioned at revision 81 with atomic forced-change metadata; old access and all catalog/operating records were preserved. Initial credentials remain owner-private, outside Git and documents.

The source push was attempted to the existing remote and rejected with HTTP 403. GitHub reports the signed-in account `mohamedheshamdesign-ai` has `pull:true`, `push:false`, `admin:false` for `matba3tystore/matba3ty`. An account with write access (or an access grant to the current account) is required; do not create a substitute repository or force-push. The local reviewed release branch is `release/prelaunch-20261216`.

## Local work resumed, 16 December 2026

The owner resumed local work and expressly prohibited pushes and deployments. Finish package verification and other safe local work without repeating completed checks. `PROGRESS.md` records the current step and draft-manual gaps. No new account input is required for local artifact inspection.

## Current public pre-launch dependencies, 16 December 2026

- Earlier release authorization is superseded by the current no-push/no-deployment instruction. Continue source and artifact checks locally; leave hosted verification and publication pending.
- Current DNS: `www.matba3ty.store` is a CNAME to Easy Orders; nameservers remain with the existing registrar. Netlify login works, but no current domain-management connection has been established. Keep DNS/email untouched until an authorized account flow is available and the replacement is verified.
- Preserve the private preview and existing administrator. New managed identities require an atomic forced-change flag and credential generation; never publish the initial secret. Ambiguous password changes require exact-operation operator reconciliation, not automatic expiry or replay.
- Physical Android/iPhone and assistive-technology checks remain owner/device dependent. Commercial cost, stock, shipping and policy inputs below do not authorize real activity during pre-launch.

The 16 December checkout corrections passed local checks and independent QA and are verified on the existing private preview. They need no additional owner input. Physical phone testing, shop policy and hosted recovery inputs below remain open.

## Operations inputs, 16 December 2026

- Confirm whether accepted quotations should lock specific stock, sides, finishing and delivery zones as separate fields. Staff currently verify these against the written terms with the buyer. Older briefs do not have reliable structured values for those choices.
- Confirm which custom quotations can proceed without a supported catalog match, offer validity, treatment of changed delivery terms and the verification process for a lost private tracking code. Current conversion covers accepted matching catalog lines with a complete destination, fresh files and cash on delivery.
- Confirm any separate production-only role, responsibility for each machine and subcontractor, item-specific proofs, QC exceptions, equipment capabilities and production cutoffs before expanding job controls.
- Supply actual supplier relationships, material units, counted stock, opening balances, expense categories, approval limits, receipt allocations and reversal policy before enabling inventory, customer balances or treasury. No live financial service or notification is needed for this preview.

## Private preview access, 15 December 2026

Both provider logins succeeded and the separate staging project is healthy. Keep credentials in the providers' private flows. No Paymob account, bank details, tax documents or domain change are needed for this preview.

- [x] Verified the hosted Next.js server, password gate, private admin login, test transactions and database readback through regional Netlify endpoints. See `REPORT.md`.
- [x] Confirmed the private password prompts from an independent network in Frankfurt using ordinary DNS. This PC's default Netlify route timed out. The optional button in `Preview-Access.cmd` reached both pages in Chrome using a different Netlify address.
- [x] Chrome reported zero manifest or installability errors in a dedicated regular profile. The standalone interface responded to a simulated installed session.
- [ ] Check the owner's Android and iPhone on Wi-Fi and mobile data, including physical installation and standalone session handling.

## Optional OpenCode connections, 14 December 2026

- Superdesign 0.14.0 completed sign-in and returned authenticated on 14 December. No paid generation. Figma and Context7 are connected. A specific design file is needed for Figma comparisons.
- The existing Qwen3-Coder profile is restored. Its loopback server on port 8080 was offline during verification. Recheck the served model ID when the local runtime is available. No local inference was verified. These two items do not block the default team.

## Remaining work by dependency

### Local work without a production build

- [ ] Correct the nine manual figures recorded in `docs/manuals/REVIEW.md` using fresh sanitized captures; retain the draft label. The final 57-page text/layout and all 36 contents links were inspected, but missing screenshot coverage and native DOCX rendering remain open. Current public-mode/password screens cannot be captured from the unchanged hosted preview.
- [ ] For a later authorized release, package the current bounded preview-login input correction and verify generated dependencies and actual hosted denials. The previous local candidates predate that correction. No push or deployment is authorized in the current phase.

- [x] Completed the [six-width comparison](docs/design/final-visual-comparison.md) and checked the previously flagged order, wizard and image states. Keep the local screenshots and fictional recovery archive out of release packages.
- [x] Archived verified test fixtures and confirmed the original home, 25 products and original configuration at demo revision 1593. The [cleanup record](REPORT.md) separates active demo counts from earlier test runs. No owner data decision is needed for this completed local archive.
- [x] Rehearsed a fictional dashboard export in empty local PostgreSQL. Checked saved orders, quotes, upload links and audit records. Hosted restore remains separate.
- [x] Checked recovery from missing upload parts, the quotation attachment link and downloaded bytes in the local demo.
- [x] Checked a fresh worker with a seeded older public cache, unrelated cached data and an offline request. Physical app updates still need testing.

### Owner configuration and external services

- [x] Applied the staging migration, created the staging owner, checked database permissions and verified a private upload and authenticated download against the original bytes.
- [ ] Verify additional staff roles and timed link expiry. Rehearse restoring Auth, shop records and private objects together on an approved empty target. Recovery email testing requires an isolated delivery sink.
- [ ] Provide approved retention periods, storage limits and a file scanning policy. Configure and test expiration of abandoned parts and request limits. Verify backup schedules and recovery procedures. Measure hosted latency and concurrent writes before scaling.
- [ ] Authorize a Paymob merchant sandbox and HTTPS callback origin. Configure `PAYMOB_SECRET_KEY`, `PAYMOB_PUBLIC_KEY`, `PAYMOB_INTEGRATION_ID` and `PAYMOB_HMAC_SECRET` privately. Follow `DEPLOY.md` for sandbox gating, merchant order matching, returns, webhook delivery, cancellation, interruption, duplicate events and reversals. Keep live payments disabled.
- [ ] Confirm the catalog, production costs, shipping, payment methods, legacy URL export, artwork guidance, brand, notifications and quote decisions below. Confirm which external messaging, courier, tax and rush options actually apply. Test only approved services with fictional data.
- [ ] Complete the installed app and assistive technology checks on physical devices. Collect field performance and conversion evidence when available.

### Physical devices

- [ ] On Android Chrome and iPhone Safari, install from the approved HTTPS origin. Open from the home screen, follow a deep link, select a file, interrupt and resume an upload, check offline recovery, reconnect, track a fictional order and reopen after an update. Check the keyboard, screen reader, safe areas and session continuity on each device.

### Earlier release authorization, superseded for this local phase

- The earlier 16 December authorization covered reviewed publication, necessary builds and deployment to the existing domain. The current owner request resumes local work only and prohibits pushes and deployments. Preserve the pre-launch noindex, owner-confirmed request boundary and separate persistent database. Keep `.env.local` closed. No real payments, dispatch, automatic customer messages, spending, destructive data changes or unrelated deletion commits.

## Business decisions and existing inputs

- The optional mixed quotation breakdown now records staff-entered selling amounts and delivery in the terms. Confirm how to handle tax, quote validity, changes after acceptance, responsibility for converting an offer and permission to reuse earlier artwork before automating the next step. No conversion or payment starts on acceptance.

- Name the person who handles quotations and confirm how long offers are valid, how an accepted offer becomes an order and how shoppers should be notified. Confirm which imported listings should accept inquiries. Supply approved photographs for the thank-you and appointment cards. Both currently show an explicit unavailable-image message.
- On the approved HTTPS host, verify that missing Arabic and English product URLs receive the intended status and remain excluded from indexing. Both local probes returned HTTP 200 with noindex. Recheck the published sitemap, canonical URLs and public image links with the approved catalog.
- Confirm the retention period for original artwork, quotation attachments, incomplete parts and backups. Provide an approved environment for physical installation and hosted restore tests before launch.

- Please confirm the current store logo and supply official brand colors if different. The reference folder contains calculator branding.
- Please confirm the Pro 3.2 shared server calculator. The exact older Print-Calc.html file is absent and the reference notes mention a setup fee difference.
- Supply the full legacy URL export, product production specifications and cost inputs, delivery rates, supported payments, transfer instructions, contact details and approved policies. Public retail listings alone cannot determine machine costs or margins.
- A future Paymob sandbox requires separate authorization. Keep secrets out of chat and Git.
- Confirm the EGP 1 sticker and educational note variants, the non-monotonic business card tiers and whether design services should accept artwork through this checkout. Review all imported bundles before activation. The public prescription listing repeated its four option groups, so imported labels use the four selected values.
- The working folder already had 241 tracked deletions when audited. Please confirm before recording the older application's removal in Git. The release archive includes only the new app and its supporting files.
