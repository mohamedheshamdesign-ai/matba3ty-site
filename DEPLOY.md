# Prepare a private test release

The archived release predates the new quotation flow, PDF preview and app resources. For a future approved release, assemble the current source with `public/offline.html`, `public/sw.js`, the icons in `public/shop`, all fonts, npm manifests and the PDF.js worker dependency. Serve the manifest, worker and offline document from the application origin over HTTPS. Confirm the manifest can load from a product deep link. Test installation, updates and offline recovery on the target devices. Validate the package and build separately before use.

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

Before launch, verify the approved redirect inventory, backups and restore, private object retention and storage limits. Set an expiry policy for abandoned `parts` objects. Keep finalized artwork referenced by reorders. Schedule cleanup of expired request limit rows. Monitor database size and write conflicts because each write replaces the shop document.

If orders need to stop, disable price verification. Keep the existing store available until the new checkout is verified. For rollback, pause checkout, reconcile in-flight payments, restore the last working application and preserve new order data. Obtain approval before switching domains or restoring a database.
