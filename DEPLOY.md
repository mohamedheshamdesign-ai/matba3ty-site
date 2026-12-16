# Prepare a private test release

## Authorized final pre-launch release, 16 December 2026

The owner now authorizes push, production builds and existing-domain deployment. Historical no-push/private-only restrictions below are superseded. Existing repository: `https://github.com/matba3tystore/matba3ty`. Existing Netlify site: `d06f35ca-fbd6-483e-adbf-0ab8d107fe96` (`matba3ty-demo-f1562b86`). Preserve its protected `preview` alias and deployment `6b227ee47a7d9c61d669665b` as the previous private-code rollback. The old public release remains Easy Orders; preserve its `www` CNAME `cname.easy-orders.net` as the domain rollback. Registrar nameservers, apex/email records and SSL remain untouched so far.

Public mode uses the existing separate persistent Supabase project `hqaifsdftuchvtqsjyzf`. Do not migrate/reset/reseed. Public operations must select marked pre-launch records; protected administrators may manage shared requests, with persistent production/payment/dispatch holds. Update every shared-backend writer before accepting public requests. Initial administrator provisioning completed at revision 81 with forced first change and previous access preserved. Credentials are only in the local owner-private encrypted flow.

Final public/private packages are under `release/{prelaunch,preview}-final-20261216/`. Production build status, exact deployment identifiers, release commit and hosted checks must be recorded after completion. Domain routing needs an authenticated registrar flow; there is currently no DNS-management connection. No live-domain success is claimed yet. Never substitute a provider review URL for the requested domain.

## Resumed local verification, 16 December 2026

The current owner instruction prohibits pushes and deployments. The existing protected draft and Easy Orders routing remain unchanged. Local package inspection resolved the previously reported empty-manifest blocker: `.netlify/edge-functions/manifest.json` lists framework middleware, and `.netlify/edge-functions-dist/manifest.json` registers the custom `preview` gate. The latter routes `/*` without exclusions and references an ESZIP identical to the previously working gate. The installed CLI consumes this manifest and does not require a TAR companion. Do not hand-edit the generated framework manifest.

The recorded read-only checks cover all 160 source inputs, the explained generated type-file difference, 108 static files, 2,890 server archive entries and limited privacy patterns. See `REPORT.md` for exact limits. Hosted denial and persistence checks, complete generated dependency reconciliation and any later source corrections remain separate. Preserve the current packages as historical evidence; a new login-input correction will require a fresh authorized package before any future release.

## Safe stop, 16 December 2026

The owner paused work; no push or deployment is permitted until resumption. Local source checkpoint `05ecc24` is not hosted. The existing private draft and Easy Orders domain routing remain unchanged. `release/prelaunch-20261216-b/` completed a production-context Netlify package; `release/preview-20261216-c/` still needs its empty edge manifest reconciled before any use. Preserve all previous bundles for rollback. No new administrator was provisioned. Follow the exact next step in `PROGRESS.md`; do not infer completion from a successful build command.

## Existing preview updates, 16 December 2026

The current private draft is `6b227ee47a7d9c61d669665b` from source commit `09b6eac`. It passed the protected browser check at six widths and a fresh-session recheck. The administrator and linked fictional operations records remain intact at revision 80. The existing alias and access helper below are unchanged. Only the separate staging package was built and uploaded. Physical phone and normal owner-network checks remain open.

Use only the current preview alias and the existing private shop. Preserve `release/staging-edge-photos` for rollback. `release/staging-edge-operations` is a local packaging folder. Verify the reviewed source, deploy-preview context, disallow-all, edge route on every path, runtime and image dependencies before a draft update. Confirm the original host challenges an anonymous browser before entering protected credentials. Check the administrator, catalog, jobs and checksum again after restart. Roll back code only if any protection fails. Never initialize or reset the occupied staging project. A checksum review alone cannot establish recoverable Auth and private object backups. No schema changes were required.

## Private draft only, 15 December 2026

Open [the private storefront](https://preview--matba3ty-demo-f1562b86.netlify.app/) or [the administration dashboard](https://preview--matba3ty-demo-f1562b86.netlify.app/admin). Use only fictional information and test files. A simulated payment changes only the test result on the order. Use the activity log to inspect test messages.

The Frankfurt network reached both prompts using ordinary DNS. If this computer times out, the fallback below was checked with installed Chrome. A successful connection must display the private staging warning before entry.

Double-click `Preview-Access.cmd` on the original Windows account. The first password opens the preview. The second signs `preview-owner` into the dashboard. Close the helper after use. The preview gate expires after 12 hours and the admin login can expire separately. If the normal link times out, use the bottom button in the helper. It opens both pages in a separate Chrome or Edge profile and selects a working Netlify address for this hostname only. HTTPS checks stay enabled. The address may change over time. Never continue past a certificate warning. Browser profiles retain sessions, so sign out and keep the computer private.

After entering the preview password on Android, use Chrome's menu and choose Install app or Add to Home screen. On iPhone, use Safari's Share menu and choose Add to Home Screen, then Open as Web App if offered. Save private tracking codes before switching sessions. The offline screen does not submit orders or upload files. If the link times out on Wi-Fi, try mobile data. No DNS change is required.

The dedicated staging project and administrator now exist. The schema has been applied once. Do not repeat creation or initialization. Use `scripts/staging-data.ts verify` under the private operator session for a count-only readback. `reset confirm-revision-N` replaces only the marked staging shop document at the reviewed revision and restores the 14 fixture objects if missing. Preserve test edits with an export before an intentional reset. Other private objects and Auth identities remain in place.

Keep the existing Easy Orders domain untouched. No linked deployment project was found. [Vercel first deployment behavior](https://vercel.com/docs/deployments/environments#first-deployment) rules out starting with a new Vercel project for this preview. Use a separate [Netlify draft alias](https://docs.netlify.com/api-and-cli-guides/cli-guides/get-started-with-cli/) and a new Supabase test project under the owner's free entitlements. Do not publish a production deploy or attach a domain. The historical setup, payment and build instructions below are outside this staging scope.

Copy `scripts/staging-netlify.toml` as `netlify.toml` to the isolated release directory only. It explicitly routes every request through `netlify/edge-functions/preview.js`. Keep the server function, edge bundle and static assets from the same build. Verify the hosted route and function inventories; a ready status alone can describe an incomplete static deploy. Never publish the draft to the project's main URL.

The isolated build uses `NEXT_PUBLIC_MATBA3TY_STAGING=true` with the exact preview `SITE_URL`. The draft runtime receives those values, `STAGING_PROJECT_REF` and two private settings, `STAGING_PASSWORD` and `STAGING_SERVICE_ROLE_KEY`. Never include the administrator password in the deployment. The Windows account protects the local password files. Keep `.data/` out of all publishing and shared backups. No owner bootstrap token or Paymob keys are used by staging. Include the Linux Sharp packages matching the lockfile in the isolated workspace. Provide the release directory's absolute `.netlify/functions-internal` path to the Netlify CLI. The default function lookup selected an empty directory during these tests. Confirm `deploy-preview` context, one server function, one edge function and an empty production publish field.

## Previous release notes

The archive below predates the ordering and quotation changes in `docs/product/transformation-audit.md`. Use the current workspace source set when preparing a later approved release.

The local source package `release/matba3ty-source-1bf125c.zip` includes the quotation flow, PDF preview, app resources, checkout recovery, upload recovery and offline backup checker. Extract it into an empty folder. For an approved release, serve the manifest, worker and offline document from the application origin over HTTPS. Confirm the manifest can load from a product deep link. Test installation, updates and offline recovery on the target devices. Production build verification is still pending.

The current workspace has pre-existing deletions of the older root app. A plain checkout of the branch can restore it and override `src/app`. Use the current source set below for the release. The owner must authorize deployment and any paid services.

## Assemble and verify

Use Node 24. Assemble a clean directory with `src`, `public/fonts`, `public/shop`, `public/offline.html`, `public/sw.js`, `supabase/migrations`, `scripts/bootstrap.ts`, the root package manifests, TypeScript, lint, PostCSS and Next configuration, and `redirects.json`. Tests also need the current `tests` files, Playwright and Vitest configuration and the three matching `reference/shared` calculator modules. Exclude private local data, environment files, old root application files and the desktop installer. After approval, run the checks from that directory.

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd run test:e2e
```

Keep `release/matba3ty-source-2026-12-14.zip` for the previous release only. Use a Node server behind HTTPS. Forward requests to the loopback address used by `npm.cmd start`. Set the trusted proxy to replace client-supplied forwarded IP headers. Allow the upload endpoints enough time to assemble 20 MiB. The browser sends 1 MiB chunks. Keep server logs free of cookies, payment links and request bodies.

## Connect Supabase

1. Use a dedicated test project. Apply `supabase/migrations/202612140001_shop.sql` once. Confirm the `private-designs` bucket is private. Verify access rules with the project's actual roles and check that public clients cannot read shop rows or private files.
2. Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SITE_URL` and a unique, random one-time `OWNER_SETUP_TOKEN` of at least 32 characters in the private server configuration. Obtain the token from a password manager or your organization’s secret service. Use `.env.local` for local secrets. Match the HTTPS site origin exactly. Leave `MATBA3TY_DEMO` unset. Never expose a service key to the browser.
3. Open `/admin` and complete the owner form. Remove `OWNER_SETUP_TOKEN` and restart. A command-line setup is also available with `INITIAL_OWNER_USERNAME`, `INITIAL_OWNER_EMAIL` and `INITIAL_OWNER_PASSWORD` via `node --env-file=.env.local --import tsx scripts/bootstrap.ts`. Use one setup path. Remove one-time inputs after setup. If Auth succeeds but the state insert fails, reconcile the account with the database before retrying.
4. Verify owner login, staff access, private file links and expiration, reorders and checkout with fake data. Follow `ADMIN-GUIDE.md` to configure the shop. Existing installations need a separate review before importing the public catalog. Setup refuses to overwrite an existing shop.

## Paymob

Paymob is off by default. Validate the Unified Checkout contract in the merchant sandbox. The server expects `PAYMOB_SECRET_KEY`, `PAYMOB_PUBLIC_KEY`, `PAYMOB_INTEGRATION_ID`, `PAYMOB_HMAC_SECRET`, an HTTPS `SITE_URL` and `PAYMOB_VERIFIED=true`. Use the flag only on isolated staging for sandbox trials until the merchant verifies the integration. Demo mode always disables Paymob.

The callback is `POST /api/v1/paymob/webhook` with the provider HMAC query parameter. Confirm the intention returns `intention_order_id` corresponding to the signed transaction order ID. Test success, cancellation, duplicate notifications, late responses, reversals and an interrupted checkout. Browser redirects cannot mark orders paid. An ambiguous or abandoned payment stays locked for merchant reconciliation. Confirm its status in Paymob before any new attempt. Never use live funds for these checks.

## Operations and rollback

Include `scripts/check-backup.ts` in future source packages. From the current workspace, check a fictional export with `node --import tsx scripts/check-backup.ts .data/fictional-backup-complete.json`. The command reads the file locally, prints counts and exits with code 1 on failure. Older exports show `unavailable` for the checksum. Compare those against independent backup records. A matching checksum detects accidental changes and does not establish who created the file.

For a future authorized restore rehearsal, use an empty test project. Restore the matching Auth and private object backups separately. Preserve staff IDs and object paths. Compare the restored records and distinct object paths with the backup, including artwork reused by reorders. Verify attachment downloads, proofs and receipts before resuming checkout. Never replace an occupied shop with the test snapshot.

Before launch, verify the approved redirect inventory, backups and restore, private object retention and storage limits. Set an expiry policy for abandoned `parts` objects. Keep finalized artwork referenced by reorders. Schedule cleanup of expired request limit rows. Monitor database size and write conflicts because each write replaces the shop document.

If orders need to stop, disable price verification. Keep the existing store available until the new checkout is verified. For rollback, pause checkout, reconcile in-flight payments, restore the last working application and preserve new order data. Obtain approval before switching domains or restoring a database.
