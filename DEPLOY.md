# Matba3ty release operations

## Current domains and environment scopes (launch fix branch)

Production is served by Vercel from `main`. Canonical host is `www.matba3ty.store`; the apex `matba3ty.store` 308-redirects to www at Vercel (Settings, Domains: www as the production domain, apex set to redirect to www with status 308). Both names need valid TLS. DNS at the registrar keeps nameservers and all email records untouched; `www` is a CNAME to the target Vercel shows and the apex is the A/ALIAS record Vercel shows. The app also has an exact-host apex-to-www 308 guard in `src/proxy.ts` for Vercel production as a fallback. Netlify is legacy; do not point DNS back to it.

Environment variables must be scoped per Vercel environment; a variable set for all environments breaks the other mode and the build fails closed with "Invalid hosted deployment mode" by design.

Production scope only: `NEXT_PUBLIC_MATBA3TY_PRELAUNCH=true`, `NEXT_PUBLIC_MATBA3TY_STAGING=false`, `MATBA3TY_STAGING_GATE=false`, `SITE_URL=https://www.matba3ty.store`, `PRELAUNCH_PROJECT_REF`, `PRELAUNCH_SERVICE_ROLE_KEY`, and `OWNER_SETUP_TOKEN` (at least 32 characters; delete it after owner setup and redeploy). Production must not contain `STAGING_*`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `MATBA3TY_DEMO`, `CONTEXT`, `NETLIFY` or `PAYMOB_VERIFIED=true`.

Preview scope only: `NEXT_PUBLIC_MATBA3TY_STAGING=true`, `NEXT_PUBLIC_MATBA3TY_PRELAUNCH=false`, `STAGING_PROJECT_REF`, `STAGING_SERVICE_ROLE_KEY`, `STAGING_PASSWORD`. Preview must not contain any production variable above, `OWNER_SETUP_TOKEN`, `SUPABASE_*`, `MATBA3TY_DEMO`, `CONTEXT`, `NETLIFY` or Paymob secrets. Preview builds then run as the password-gated staging site against the preview Supabase project only. `NEXT_PUBLIC_*` values are fixed at build time, so redeploy after changing them.

## Current Vercel recovery handoff, 17 December 2026

Latest saved observation `.data/vercel-recovery-observation.json` at `2026-12-17T15:13:55Z` says GitHub main `1414327` reports a Vercel check for team `mohamedheshamdesign-7299s-projects` / project `matba3ty-site`; `https://www.matba3ty.store` returned HTTPS/HTTP 200 with noindex, apex redirected 308 to www, and `/api/v1/catalog` returned HTTP 200 with zero public products. That record does not identify the deployed SHA or prove the current local source is deployed. The protected-preview connection timed out, so current Vercel protection remains unverified. No Vercel CLI/provider credential was available to inspect effective settings. No DNS, provider, shop, Auth, object or customer write was made.

This 17 December snapshot is historical. The read-only 20 December reread in `PROGRESS.md` returned Vercel HTTP 200, `prelaunch=true`, `requestsOpen=true`, `checkoutOpen=false`, 0 direct products and 46 inquiry listings; the page had canonical www but no noindex meta. A later response supplied Vercel headers but no deployed source SHA; GitHub main remained `264cc869fe13473525a069e571f8a2fc8f4eda1e`. Neither read proves effective configuration or source identity. The current local browser suite also remains incomplete: its full run was 43/92, and the latest targeted test assertions have not run because no existing isolated demo was available and the test config would start another server.

The separate production Supabase project is `matba3ty-production` (`lzsholmnnqjuloakzzjb`); `.data/vercel-baseline-shape.json` readback at `15:57:15Z` confirms the exact seven-key/six-config-key empty baseline at revision 2. It is an empty target, not a recovered shop. The preview project `hqaifsdftuchvtqsjyzf` has not been queried or modified during the current Vercel recovery.

Current local source changes are uncommitted and not deployed. They pin production and preview to distinct projects; provide inquiry-only listings while hiding unverified demonstration pricing inputs; hold customer requests and upload writes until owner setup completes; gate Vercel Preview with its own password; and route bootstrap through the protected token endpoint with Auth response-loss reconciliation. Reorder operations use stable keys and durable pending object records; proof part writes recheck permission after async reads; hashless/corrupt legacy proof downloads fail closed; upload chunks are isolated by attempt and purpose. Latest checks pass 320/320 unit tests across 39 files, focused 54/54, TypeScript and lint. Fresh final backend/security/QA re-review is pending. Port 3100 is not listening; no server was started because the isolated-demo rule and configured Playwright server create an environment-loading risk. Storefront screenshots, browser acceptance and a local production build remain outstanding. Preserve noindex, estimate and owner-confirmation limits, and payment/dispatch/message holds.

**Bootstrap and deployment remain held.** Protected token inspection was rejected by tool permissions; no production Auth user was created. Effective Vercel production/preview variables, preview protection and deployed source SHA remain unverified. The latest hosted catalog read returned zero direct products and 46 inquiry listings; this is not proof of source identity or accepted launch configuration. Owner authorization for reviewed publication/deployment is already in place, while the current 19 December owner scope expressly prohibits deployment. Do not infer launch acceptance from HTTP 200. Resolve review gaps, rerun local checks where the isolated-demo rule permits, confirm Vercel settings, publish reviewed source only when authorized and verify actual domain/catalog/auth/protection. Verify actual production capability, stock, shipping and minimum-order inputs before enabling direct-price products. See `PROGRESS.md`, `REPORT.md` and `NEEDS.md`.

## Historical separate-project creation handoff, 17 December 2026

A separate empty production Supabase project now exists: **matba3ty-production**, ref `lzsholmnnqjuloakzzjb`, in Free organization **Matba3ty Site** (`ahetuctwbugnifvmooeb`), region `eu-central-1`, ACTIVE_HEALTHY, zero public tables, reported estimated zero Auth users/storage objects and zero selected billing add-ons. The provider accepted creation without upgrade/payment/subscription and the organization remained Free; both standard active Free slots are now used (`activeFreeProjectCount: 2`, `remainingStandardFreeSlots: 0`). Its database password is stored only DPAPI-encrypted in ignored `.data/owner-access/production-db.dpapi`; non-secret metadata `.data/owner-access/production-project.json`; independent verification `.data/production-project-verification.json`; capacity readback `.data/recovery-capacity-check.json`. The existing preview project **matba3ty-site** (`hqaifsdftuchvtqsjyzf`) is unchanged and its database/Auth/objects were not touched. The new project is empty, not a recovered shop. The provider `created_at` (`2026-12-17T09:26:52.720664Z`) is about 59 minutes earlier than local script timestamps; the `-Execute` run's own preflight capacity snapshot listed only the preview project, ruling out an earlier creation. An independent pre-creation security review had recommended stopping before the Dashboard quota endpoint's `401` was resolved; the caveat is recorded in `PROGRESS.md` and `REPORT.md`.

No deployment or Netlify/runtime configuration was changed in this step. Current production remains `6b231d62acdb23bceef4e038` at source `460d33e` (home/catalog HTTP503); protected preview remains `6b231a8876eb643e3fd761fd` (HTTP401). Netlify production runtime inventory still lacks five required settings and contains the external broad-scope `PRELAUNCH_SERVICE_ROLE_KEY`. The source still pins the preview project ref in `src/lib/prelaunch-server.ts` and `scripts/netlify-runtime-policy.cjs`. Keep deployment held until production schema/coordinated recovery, source identity update, scoped private runtime configuration, fresh checks/review and actual-domain acceptance pass. Do not touch preview data, deploy or ask the owner for credentials. Verified fixes remain pushed at `f8cd46d0e989a29c0dcf6dcc6aea6a8a8fa85602` with no new deployment from the `[skip netlify]` publication; reviewed `[skip netlify]` handover notes may follow. Earlier owner Dashboard and no-slot text below is historical.

Local correction `src/lib/security.ts` now requires the request destination and supplied Origin to match the same approved prelaunch host. The old immutable artifact is unchanged and remains unsuitable: it shares preview authority. Retain full recovery/runtime/hosted `request.url` acceptance gates. The new source is being checked locally, not deployed. Reviewed publication may use the documented `[skip netlify]` marker on the final commit, non-forced main push and provider/SHA readback. No repository hooks or workflow files were found in the inspected main tree. See [the automated recovery audit](docs/operations/automated-recovery-2026-12-17.md), [the creation outcome note](docs/operations/production-recovery-2026-12-17.md) and current `PROGRESS.md` for final results.

All earlier procedures below are historical where they conflict with this handoff, especially DNS changes, shared-backend release and owner Dashboard steps.

## Latest recovery preparation, 17 December 2026

**No deployment is permitted until the owner's isolation and testing gates pass.** Live inspection retains production `6b231d62acdb23bceef4e038` (HTTP503) and protected preview `6b231a8876eb643e3fd761fd` (HTTP401). No provider setting was changed. At that earlier time, Supabase account access exposed two owned Free organizations with one active project each, using the standard two-project allowance. Neither occupied project was a verified separate production target; no additional no-charge entitlement was verified then.

[The recovery guide](docs/operations/production-recovery-2026-12-17.md) provides exact Dashboard capacity/conditional-creation steps, six production environment names, scopes and exclusions, the unchanged preview mapping, source identity blockers, preservation/recovery requirements and ordered release gates. [The preparation-only matrix](docs/operations/production-runtime-plan.json) is non-secret, leaves the production identity unassigned and expressly disables application/deployment. The Edge/runtime repair is prepared independently: production-specific Functions values plus a fresh build/deploy after backend acceptance; `netlify.toml` alone cannot configure Edge runtime. Keep the gate/route and current preview credentials/deployment intact.

Thirty local Edge matrix cases and three runtime assertions pass with a fictional handler and zero network/DB/provider calls. A fresh QA finding drove a local diagnostic-only change in `scripts/netlify-runtime-policy.cjs` and its tests:44affectedEdge/runtime tests, lint, typecheck and syntax pass. It rejects All-context required production values, non-Functions-only or nonproduction credential definitions in either site/account source, including masked/overridden entries. Application/Edge source is unchanged; preceding full browser/build checks were not repeated. Future pin/target changes and hosted behavior require their own checks. No migration, project creation, provider configuration, purchase, push or deployment occurred in this preparation. This section supersedes older requests to make a new target available without first checking account capacity.

At00:38:59Z the site inventory changed externally: `PRELAUNCH_SERVICE_ROLE_KEY` now has production+deploy-preview contexts and Builds+Functions+Runtime scopes, with a masked/unverified value. This session made no provider writes. Other five required names remain missing; current checker exits1 with those missing names plus scope/context/unreadable-value issues. Preserve the external configuration and unchanged preview deployment; do not deploy or copy the value. Resolve this definition privately as part of a later reviewed configuration repair.

## Active production incident, 17 December 2026

Diagnostic checkpoint `9016761032ad97febf682c7335171433ccf3d2f3` is pushed and verified on GitHub main with automatic deployment skipped. Provider readback after the push shows no new deployment, unchanged published production and unchanged protected preview. Do not remove the skip by pushing an automatic release until the documented backend/runtime gates are resolved.

Current production is `6b231d62acdb23bceef4e038`, ready at `460d33e`, from the now-linked GitHub `main`. Actual `https://www.matba3ty.store/`, provider host and `robots.txt` return empty HTTP 503 with the Edge gate's exact headers. Netlify's actual site runtime-variable inventory is empty; TOML configures builds only. Protected preview remains HTTP 401 as expected; old immutable `6b22f73de7ab2203e2a6c19e` returns HTTP 200 with application content. No rollback or hosted change occurred. Older statements below about www still serving Easy Orders, unchanged production and an absent Git link are historical.

See [the incident record](docs/operations/production-incident-2026-12-17.md). Run `node scripts/check-netlify-runtime.cjs` through the existing authenticated CLI before release; it emits variable names and issue codes only. Its current expected exit 1 identifies all six absent production Functions variables. Even configured values do not clear isolation/recovery or live acceptance. The source still pins public prelaunch to the protected preview's shared backend, so copying its credential would violate the current isolation requirement. Preserve the existing production DB/Auth/files and preview; obtain an appropriate separate Matba3ty target under existing entitlements before resolving that boundary. Do not use the unrelated accessible project, invent credentials, reset data or deploy the incomplete configuration.

Production-mode build, lint and typecheck passed; the final full unit suite passed 177/177 and the full isolated browser suite passed 88/88. Original demo data and all 129 copied source/test inputs are verified restored, and the test listener is stopped. Fresh independent QA accepted the corrected preflight. Diagnostic/test/documentation publication uses `[skip netlify]` to avoid another knowingly broken automatic production deploy. Actual-domain restoration remains incomplete.

## Current production launch handoff, 17 December 2026

Application source is published to GitHub main at `3f23aa119bf948e43f0f17322b21e887dc549f53`; later commits contain handover notes only. Netlify account reads work; the intended site remains on old ready production `6b22f73de7ab2203e2a6c19e`, without a verified link to the requested GitHub repository or site-level environment variables. Three earlier failed deploy records say `Deploy canceled` and have no hosted build IDs. Root TOML explicitly registers `preview` on `/*`; both final artifacts passed route/config/static/server/Linux-library checks. Production isolation, full recovery and domain acceptance remain gates.

The protected alias is now verified at deployment `6b231a8876eb643e3fd761fd` (ready/deploy-preview). Its explicit Functions settings preserve password protection, noindex and the existing backend. Hosted admin/catalog/private fictional download checks pass through regional TLS-preserving routing; no customer data writes. Read-only preservation remains revision91 with all27objects matched. Production ID remains unchanged. Latest provider metadata now shows an internal hosting repository URL; no automatic linkage to the intended GitHub repository is established. Keep `6b22f2280bc138a9c775f6c0` as previous protected-code rollback, preserving persistent holds and all data.

Use `https://github.com/mohamedheshamdesign-ai/matba3ty-site`, branch `main`, and only existing Netlify site `d06f35ca-fbd6-483e-adbf-0ab8d107fe96` (`matba3ty-demo-f1562b86`). GitHub write/admin permission is verified. The current root tree already selects `src/app`; the older `release/public-source` checkout is historical and must not be published for this launch. Preserve generated `next-env.d.ts` changes outside reviewed commits.

Current local application build/check evidence is in `PROGRESS.md`. Clean packages are `release/{prelaunch,preview}-launch-20261217/`; each excludes environment/private data and hashes all161inputs. Public candidate remains unhosted. The reviewed protected publisher can update only the existing preview alias using immutable verified artifacts. New preview status/ID and hosted acceptance belong in the newest progress entry. Production ID above has been freshly read and remains unchanged; no DNS change is claimed.

An initial combined inline query was rejected, but narrower CLI reads recovered provider access. Independent public DNS/fetch still identify Easy Orders at www; apex had no A answer. Preserve old www CNAME `cname.easy-orders.net`, both registrar nameservers and all five forwarding MX records. Do not infer the new custom-domain certificate or apex target without provider/domain acceptance. GitHub is updated; the Netlify repository link remains absent.

### Deployment configuration contract

| Context | Build and Functions values | Server secrets and identity |
|---|---|---|
| Production | `NEXT_PUBLIC_MATBA3TY_PRELAUNCH=true`, `NEXT_PUBLIC_MATBA3TY_STAGING=false`, `MATBA3TY_STAGING_GATE=false`, canonical `SITE_URL=https://www.matba3ty.store` | Production-only verified backend credentials. Existing code pins the old shared project; true isolation requires reviewed provider preparation before acceptance. |
| Deploy preview / branch deploy | `NEXT_PUBLIC_MATBA3TY_PRELAUNCH=false`, `NEXT_PUBLIC_MATBA3TY_STAGING=true`, `MATBA3TY_STAGING_GATE=true`, exact approved preview `SITE_URL` | Existing protected preview's `STAGING_PROJECT_REF`, `STAGING_SERVICE_ROLE_KEY`, `STAGING_PASSWORD`; preserve all values privately. |

`netlify.toml` supplies build settings; its environment section does not configure runtime Functions scope. Verify the matching runtime settings in the provider, including deployment-context signals. The edge wrapper trusts `context.deploy.context`, rejects contradictory/missing settings and preserves the HMAC ticket. Public bypass is allowed only in the explicit production/pre-launch combination. Ordinary production without a selected mode is denied by the application too. Real Paymob remains off in every accepted hosted mode. Keep the adapter's server output; never use static export.

### Remaining release sequence

1. Inspect the latest actual Netlify deploy/build/error and sanitized scoped environment inventory. Confirm existing site and GitHub main linkage. Keep protected preview rollback intact.
2. Resolve true production/preview data isolation, with coordinated verified Auth/shop/object recovery on an approved empty target. Never reset the occupied project or treat the document checksum as full recovery.
3. Package reviewed source with the installed runtime, inspect static/server/edge outputs, publish a protected preview in the correct context and verify permissions, uploads and persistence with isolated fictional data.
4. Release production only after the isolation, runtime and preview gates pass. Record the pushed SHA, provider deploy ID and exact artifact mapping.
5. Read the current site's exact apex/www DNS requirements. With authenticated registrar access, attach both hosts and change only the necessary routing records. Keep www canonical, preserve paths/queries in apex redirects and retain noindex. Preserve unrelated/email records and nameservers.
6. Verify both actual HTTPS hosts, secure administration, private files, durable records across invocations/redeploy and payment denials. Do not create fictional customer activity in the real production database. Reuse approved provider-isolated fixtures for destructive/write tests.

For code rollback retain newer records and use a reviewed compatible deployment. Never restore the database as a code rollback. For domain rollback restore the preserved Easy Orders www CNAME; record and restore the exact apex pre-change state. Public access is not authorization to enable search indexing, real payment, dispatch or automatic messages.

### Prepared external DNS change, not executed

Provider DNS metadata for this exact site identifies both `www.matba3ty.store` and `matba3ty.store` against `matba3ty-demo-f1562b86.netlify.app`. Namecheap nameservers remain in place. After production acceptance and authenticated registrar access, verify the site's Pending DNS Verification details and use:

| Namecheap host | Type | Prepared value | Existing routing / rollback |
|---|---|---|---|
| `www` | CNAME | `matba3ty-demo-f1562b86.netlify.app` | Replace only `cname.easy-orders.net`; restore it for rollback. |
| `@` | ALIAS | `apex-loadbalancer.netlify.com` | Current public query returns no A. Inspect/export the complete registrar state first; restore that exact state if needed. |

The apex value follows current [Netlify external DNS documentation](https://docs.netlify.com/manage/domains/configure-domains/configure-external-dns/); recheck site-specific details before saving because special edge plans can differ. [Namecheap's ALIAS guide](https://www.namecheap.com/support/knowledgebase/article.aspx/10128/2237/how-to-create-an-alias-record/) confirms support on BasicDNS/FreeDNS/PremiumDNS and coexistence with other record types. Keep all five forwarding MX records, SPF/DKIM/DMARC/TXT and unrelated records. Never add an apex CNAME or change nameservers. Confirm only conflicting web-routing entries before replacement; do not remove email records. Keep www primary, verify apex redirect path/query retention, certificate issuance and both HTTPS origins. These are prepared instructions, not a DNS change or TLS acceptance.

All entries below describe historical releases and must not override this current handoff.

## Final release handoff, 16 December 2026

**Netlify production publication succeeded; existing-domain cutover and GitHub publication are blocked by account access.** The actual public-domain browser check returned HTTP 200/valid HTTPS and the old Easy Orders application. Do not describe the new application as live at `www` yet.

| Item | Verified state |
|---|---|
| Existing repository | `https://github.com/matba3tystore/matba3ty` |
| Reviewed release branch | `release/prelaunch-20261216` in `release/public-source/` |
| Application/manual checkpoint | `6ea76d75bacec1bc5750d04a916fae8079791408` |
| Remote publication | Push attempted, HTTP 403. Current authenticated account has `push:false`. No pushed release commit. Remote main remains `bc688d0e60e10ecf6c30c1b4c030f9bb0ce41571`. |
| Hosting project | Existing Netlify site `d06f35ca-fbd6-483e-adbf-0ab8d107fe96`, `matba3ty-demo-f1562b86` |
| Production deployment | `6b22f73de7ab2203e2a6c19e`, provider state `ready`, context `production` |
| Public functional review | `https://prelaunch-review--matba3ty-demo-f1562b86.netlify.app/`, deploy `6b22f22821242eb3886b477c` |
| Protected preview | Existing alias preserved, deploy `6b22f2280bc138a9c775f6c0` |
| Actual requested URL | `https://www.matba3ty.store/`, still Easy Orders through unchanged DNS |
| Backend | Existing dedicated Supabase project `hqaifsdftuchvtqsjyzf`; no migration/reset/reseed |
| Administrator | `admin` provisioned; hosted login requires first password change, privileged API returns 428 beforehand. Existing administrator verified. |
| Owner-private access | `Admin-Access.cmd` on the original Windows account reads encrypted local input; never copy the encrypted file into Git. |
| Manual | `docs/manuals/Matba3ty-Complete-User-Manual-AR.{pdf,docx,md}`; PDF57 pages/36 chapters, editable DOCX rendered natively to59 pages |

The verified review host passed all25 product pages/supplied images, six layout widths, English flow, private upload, cart/reload, owner-confirmed request, tracking, quotation, secure admin cookies, forced-change denial, original admin, product save, private CMS draft reload/restoration, public fixture filtering and payment/production/staff-creation denials. The protected preview passed anonymous page/API denial, a513-byte form denial, upload/cart/reload and original staff access. These tests used fictional fixtures and preserved all original records. Physical devices remain separate.

The production immutable URL `https://6b22f73de7ab2203e2a6c19e--matba3ty-demo-f1562b86.netlify.app/` passed read-only artifact checks. Its dynamic quotes/write requests correctly return403 because its origin is not the configured public/review origin. Use the approved review host for current functional access and `Admin-Access.cmd` for its owner-private initial login. Actual public-domain functional verification must still run after DNS/TLS cutover.

To finish with existing accounts, sign into an account with write access to the existing GitHub repository and push the reviewed release branch without force. Connect the existing registrar account and change only the `www` CNAME from `cname.easy-orders.net` to `matba3ty-demo-f1562b86.netlify.app`. The custom hostname is already attached at Netlify. Keep nameservers, apex, email and unrelated DNS records unchanged. Wait for normal public resolution, obtain/verify the Netlify certificate, then repeat hosted tests on the actual requested URL. A `ssl_url` provider field is not proof of certificate issuance; no Netlify certificate metadata was present before DNS cutover. No purchase is needed.

Rollback: before/during cutover retain the old Easy Orders account/site and restore the original `www` CNAME `cname.easy-orders.net` if the replacement fails. The old site remains active now. For a later code rollback use Netlify deployment `6b22f73de7ab2203e2a6c19e` after domain acceptance, retaining all newer database records. For protected-preview code rollback retain `6b227ee47a7d9c61d669665b`; keep the latest persistent holds on every writer before handling public requests. Never restore the database as a code rollback. Local shop/object checkpoints are partial recovery evidence, not a full Auth-password restore.

Pre-launch limits remain: noindex, estimated prices, owner confirmation, no live Paymob/payment, no simulated success as payment, no production/dispatch and no automatic real messages. Commercial onboarding, retention/scanning/capacity policy, full Auth/object restore and physical-device checks remain open.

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
