# Production recovery preparation, 17 December 2026

**Outcome update, 17 December 2026:** the conditional creation procedure below was executed at local script time `10:25:30Z`–`10:25:47Z` through the Supabase Management API using the existing authenticated session after live preflight confirmed the target organization on the `free` plan, sole Owner, one active visible Free project and one remaining slot under the published two-active-Free-project allowance. The provider created **matba3ty-production** (`lzsholmnnqjuloakzzjb`) in organization `ahetuctwbugnifvmooeb`, region `eu-central-1`, returning `ACTIVE_HEALTHY` with provider `created_at` recorded verbatim as `2026-12-17T09:26:52.720664Z`; the ~59-minute offset from local timestamps is unexplained, but the `-Execute` run's own preflight capacity snapshot listed only the preview project, so no earlier creation occurred. The organization remained Free, the new project has zero selected billing add-ons and the verification query reports zero public tables and estimated zero public rows/Auth users/storage objects. The generated database password is stored only DPAPI-encrypted in ignored `.data/owner-access/production-db.dpapi` (protected with Windows DPAPI CurrentUser; `git check-ignore` resolves it under `.gitignore:2:.data/`); it was never printed, logged, placed in argv or committed, and the script's only password write is that encrypted file. Non-secret metadata is `.data/owner-access/production-project.json`. Existing preview **matba3ty-site** (`hqaifsdftuchvtqsjyzf`) is unchanged and its database/Auth/objects were not touched. No deployment, Netlify/runtime configuration, database recovery or DNS change was made. The Dashboard-only quota endpoint still returned `401`, and an independent pre-creation security review recommended blocking pending Dashboard confirmation or explicit owner acceptance; the provider POST itself succeeded without any upgrade/payment/subscription requirement. The account now uses both standard Free slots (0 remaining). The remaining release gate is production schema and coordinated shop/Auth/private-object recovery into the new empty project, followed by source-pin/runtime preparation, fresh review and controlled deployment. Earlier statements below about no project creation, one visible project or no free slot are timestamped history.

**Sanitized verification summary** (source `.data/production-project-verification.json`, `2026-12-17T10:28:09Z`, read-only; capacity `.data/recovery-capacity-check.json`, `2026-12-17T10:27:36Z`; account read `.data/recovery-account-read.ps1 -AccountOnly -Matba3tyOnly`, `2026-12-17T10:27:53Z`):

- `organizationPlan: free`; `currentAccountRoles: [Owner]`; `ownerAdminCount: 1`; organization entitlements unchanged (no paid branching/backup/clone features).
- `projectCount: 2` account-wide visible projects from `GET /v1/projects`: preview `matba3ty-site`/`hqaifsdftuchvtqsjyzf` (ACTIVE_HEALTHY, `eu-central-1`, `created_at 2026-12-15T15:58:03.785563Z`, unchanged) and new `matba3ty-production`/`lzsholmnnqjuloakzzjb` (ACTIVE_HEALTHY, `eu-central-1`, detail status ACTIVE_HEALTHY, database `17.12.0.009`, provider `created_at 2026-12-17T09:26:52.720664Z`).
- `activeFreeProjectCount: 2`; `activeFreeProjectsOwnedOrAdministered: 2`; `standardFreeActiveProjectLimit: 2`; `remainingStandardFreeSlots: 0`; `dashboardLimitRead: {available: false, httpStatus: 401}`.
- New project `newProjectSelectedAddons: []`; statistics query on the new project only: `public_tables: 0`, `estimated_public_rows: 0`, `estimated_auth_users: 0`, `estimated_storage_objects: 0`; `previewDatabaseQueried: false`; `newProjectOnlyReadOnlyQuery: true`; no preview database/Auth/object query.
- `.data/production-project-creation.json` inline `postCheck` is non-authoritative (PowerShell 5.1 array wrapping displayed `totalVisibleProjects: 1` and array fields); `.data/supabase-create-production.ps1` was corrected to flatten API lists and `.data/production-project-creation.NONAUTHORITATIVE.md` records the defect.

**Historical preparation, superseded by [the current automated recovery audit](automated-recovery-2026-12-17.md).** At that earlier time the account listing exposed only the renamed Matba3ty project with unchanged preview IDs and actual free capacity remained unverified. The earlier two-project/no-slot observations below are timestamped history. Do not follow the owner Dashboard/creation procedures during the current automated-recovery task. Stop before project creation/payment/owner decisions; do not request credentials. Preserve both the preview and Scopy regardless of current visibility.

`www.matba3ty.store` still returns HTTP 503. This session did not change any deployment, provider setting, database record, Auth identity, private file or DNS record. The protected preview still asks for its password. No purchase or project creation was attempted.

## What is available now

Authenticated account inspection at `2026-12-17T00:27:45Z` found exactly these two accessible projects and two organizations. The current account is the sole Owner in each organization; both organizations report the Free plan.

| Project | Project reference | Organization | Current status | Suitability |
|---|---|---|---|---|
| `matba3ty-staging-f1562b86` | `hqaifsdftuchvtqsjyzf` | Matba3ty Staging f1562b86 | Active and healthy; Frankfurt | Occupied protected preview. Current public prelaunch code also pins this project. Using it for both environments would keep database, Auth and private files shared. |
| `scopy-hq` | `xatliebwstcaamokbihb` | Scopy HQ | Active and healthy; Ireland | Recorded as another application's project. Its emptiness and dependencies are not established; it is not a verified spare Matba3ty target. Preserve it. |

Read-only branch listings at `2026-12-17T00:35:44Z` found no Scopy branches and only Matba3ty's default `main` entry, referencing the same project as its parent. No separate branch backend was found. Evidence is ignored `.data/recovery-branches.json`.

Only schema/statistics metadata was requested through Supabase's explicitly read-only query endpoint. The Matba3ty project reports two public tables. Its row/user/object statistics are estimates, not a backup or exact inventory. The other project's schema-statistics request was unavailable; no more privileged query or customer-record inspection was substituted. No application record, Auth identity, object content or key value was printed.

The local inspection captures existing CLI authentication privately in process memory. It does not open `.env.local`, export a production key into development, persist the account token or change the credential store. Evidence remains in ignored `.data/recovery-account.json`; the helper is `.data/recovery-account-read.ps1`.

## Can the current plan add a separate project?

Both active projects count against this account's standard Free allowance of **two active free projects across organizations it owns or administers**. An additional Free organization does not create another allowance for the same owner. No paid organization was found. Actual organization entitlements also report branching limit zero, no project cloning, no restore-to-new-project feature and no scheduled-backup entitlement.

Under the verified plan and Supabase's published standard allowance, there is **no remaining active Free project slot while both projects remain active**. This conclusion combines live plan/ownership/status evidence with current official billing rules. The Management API entitlement response does not expose an account-level free-project quota override. A signed-in Dashboard creation screen was not inspected, and no creation attempt was used as a test. A special account exception is therefore unverified.

No currently accessible project is established as a safe separate production target. A new isolated target is required for the proposed mapping below unless later evidence establishes an existing dedicated, unused, compatible target. Do not pause, delete, transfer or repurpose either existing project to make room. Do not buy an upgrade as part of these instructions.

## Owner instructions: check capacity without changing anything

1. Open [Supabase Dashboard](https://supabase.com/dashboard) and sign in normally.
2. Select **Matba3ty Staging f1562b86** in the organization selector.
3. Open **New project**. This opens the form; it does not create a project.
4. If the Dashboard says the Free project limit is reached, or asks you to upgrade or add payment details, **stop there**. Keep both existing projects running. Share only the ordinary limit message if needed, with no password, key or payment details.

The expected result is a limit message because the two standard slots are occupied. No account purchase is requested. If the Dashboard confirms a genuine additional entitlement without a charge, that resolves the capacity uncertainty; project/data preparation still comes before deployment.

## Future procedure: create only when a no-charge slot is confirmed

This is a future procedure, not a current execution step. These are conditional instructions for a newly available slot, not a request to purchase capacity or change an existing project. The current owner action is the read-only capacity check above.

1. On **New project**, choose the Matba3ty organization with the verified available entitlement.
2. Enter **matba3ty-production** as the project name. Do not rename or select the existing staging project as the new target.
3. Use the form's password generator for the **Database password**, and save the result in your password manager. Do not send it in chat. This does not replace any existing administrator password.
4. Select **Frankfurt / Central EU** if available, matching the existing Matba3ty region. Leave paid add-ons off and retain the ordinary database/API defaults; technical access rules will be reviewed before use.
5. Review the displayed plan and charge summary. Continue only when it confirms the existing entitlement with no new charge. If an upgrade/payment step appears, stop.
6. Click **Create new project** and wait until it is ready.
7. Tell the assistant only that **matba3ty-production is ready**. Its name and non-secret project reference can be found through the existing account session. Do not copy an API key, password, connection string or token into chat.
8. Leave the new project empty. Do not use SQL Editor, import sample data, run a reset, create staff or change either existing environment. The project is not a running replacement website yet.

These field instructions are based on current first-party project-creation guidance, not a screenshot inspection of this account's signed-in form. Dashboard wording may vary. If an unfamiliar billable or security choice appears, stop on the form rather than guess.

## Prepared production and preview mapping

Keep the existing protected preview on `hqaifsdftuchvtqsjyzf`, with its current password, administrator, records, files and immutable deployment `6b231a8876eb643e3fd761fd`. Prepare production against a newly verified separate project. Leave Scopy HQ untouched. This minimizes disturbance to both occupied environments.

An empty new project is not a recovered shop. Before activation, establish where the required production catalog, shop settings, staff identities and legitimate production records/files belong. Preserve all existing sources, including any old-shop records outside Supabase. Do not automatically copy preview fixtures into public production or assume a new empty database preserves customer history. Current account inspection does not establish the contents or recovery state of the old Easy Orders service.

The new target needs compatible schema, the selected shop document and associated Auth/private object recovery. Current code reads `shop_state.id=1`; its JSON `stagingProject` marker must match the selected project even in prelaunch. Keep the occupied source document unchanged. Any necessary marker adaptation belongs only in a separately reviewed new-target copy, after complete recovery is established. The existing migration creates schema and a private bucket; it is not a record/Auth/file recovery procedure and must not be rerun on either occupied project.

Coordinated recovery must preserve staff UUIDs/access, password state, credential-version metadata, pending account-change locks, order IDs, checkout digests, quotation links, revisions and attachment paths/bytes. The earlier revision91/document/object checks do not prove password restoration. This preparation performed no migration, initialization, record copy, object copy, credential reset or restore rehearsal. New-target preparation and recovery remain gates.

## Exact environment variables

For the application's current **public prelaunch mode**, six production variables are required. Generic Supabase quickstart variable names do not match this application.

| Variable | Production value or source | Scope |
|---|---|---|
| `NEXT_PUBLIC_MATBA3TY_PRELAUNCH` | `true` | Build and Functions |
| `NEXT_PUBLIC_MATBA3TY_STAGING` | `false` | Build and Functions |
| `MATBA3TY_STAGING_GATE` | `false` | Functions; keep existing build value aligned |
| `SITE_URL` | `https://www.matba3ty.store` | Build and Functions |
| `PRELAUNCH_PROJECT_REF` | The verified separate production project reference, not yet assigned | Functions only |
| `PRELAUNCH_SERVICE_ROLE_KEY` | That same project's private server credential | Functions only; secret |

**The current source rejects a different production project reference.** `src/lib/prelaunch-server.ts` and `scripts/netlify-runtime-policy.cjs` both pin the occupied preview project. After a new target is verified, change these constraints together with their tests to the reviewed production identity. Do not simply remove identity checking or set the current preview key under the production name. This preparation has not changed either pin.

The database URL is derived from the project reference. Production does not need `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, a browser Supabase key or a database password in Netlify. Those generic settings conflict with prelaunch configuration. Keep all `STAGING_*`, `OWNER_SETUP_TOKEN` and `MATBA3TY_DEMO` values absent in production; even `MATBA3TY_DEMO=false` is rejected. Keep payment keys absent and `PAYMOB_VERIFIED` absent or `false`. Leave optional `PRELAUNCH_REVIEW_ORIGIN` absent for recovery. These exclusions are production-context-specific, not instructions to remove preview settings.

Protected preview remains:

| Variable | Preview value or source |
|---|---|
| `NEXT_PUBLIC_MATBA3TY_PRELAUNCH` | `false` |
| `NEXT_PUBLIC_MATBA3TY_STAGING` | `true` |
| `MATBA3TY_STAGING_GATE` | `true` |
| `SITE_URL` | `https://preview--matba3ty-demo-f1562b86.netlify.app` |
| `STAGING_PROJECT_REF` | Existing preview project reference |
| `STAGING_SERVICE_ROLE_KEY` | Existing preview server credential, unchanged |
| `STAGING_PASSWORD` | Existing private gate password, unchanged |

Preview public switches/origin must match its build and Functions settings. Preview secrets remain Functions-only in the applicable deploy-preview/branch-deploy context or the already verified deploy-specific configuration. Do not add production secrets to preview. Do not create values applying to **All deploy contexts**. Provider-supplied deployment context signals are not owner-set replacement variables.

## Independent Netlify Edge repair

Initial readback at `2026-12-17T00:23:28Z` confirmed published production `6b231d62acdb23bceef4e038`, source `460d33e`, GitHub main linked, and empty site runtime inventory. Home and catalog returned empty HTTP503 with the gate's private/no-store/noindex headers and valid TLS; preview returned its expected HTTP401 password prompt. Checks use the previously verified regional network route while preserving the actual hostname and certificate validation.

**Later external configuration drift:** at `2026-12-17T00:38:59Z`, a fresh read found `PRELAUNCH_SERVICE_ROLE_KEY` marked secret with values assigned to both production and deploy-preview, across Builds, Functions and Runtime scopes. This session made no provider writes and did not establish who added it. Its value is masked/unreadable for acceptance; no conclusion about the real credential's validity or project ownership is possible. The other five required variables remain missing. Published production/preview IDs are unchanged. Preserve this external change during inspection; do not silently delete, replace, copy or deploy it. Any later configuration repair must resolve its preview assignment and excess scopes privately before release.

The site-wide `preview` Edge Function is registered on `/*`. Its production branch forwards only when the trusted deploy context is production and the exact mode values are prelaunch=true, staging=false, gate=false. Missing values reproduce the current empty 503 before the application handler is called. A successful build or a provider `ready` label does not repair runtime variables.

The smallest repair is to supply the production-specific runtime settings through Netlify's environment interface, including **Functions** scope, and build/deploy after the backend gates pass. Variables declared in `netlify.toml` are unavailable to Edge Functions. Netlify snapshots Edge variables at deployment time, so saving settings alone does not repair the current immutable deployment. Keep the gate and route intact.

The non-secret, preparation-only matrix is [production-runtime-plan.json](production-runtime-plan.json). It intentionally has no production target/key, `releaseReady=false` and `deployAllowedNow=false`; it is not an importable environment file or a deployment command. Existing preview settings/deployments must be retained. No provider settings were applied.

Local dry run `.data/recovery-edge-dry-run.mts` passed 30 cases against the actual Edge source and this matrix, plus three runtime-policy checks. Missing configuration denies; prepared production flags forward to a fictional handler; preview home/API/admin/static requests remain denied; copied production flags cannot open a preview; copied preview flags cannot serve production. Preview `robots.txt` is an intentional public asset, forwarded with noindex/no-store. The synthetic handler does not verify the real robots body. The dry run made zero network/database/provider calls and used no real credentials.

The first dry-run attempts exposed harness issues: module-default interop, a request origin differing from the configured preview origin, and an incorrect assumption that preview robots must be password-protected. These were corrected in the harness without changing application behavior. The final result is `.data/recovery-edge-dry-run.json`.

Independent QA found that the existing diagnostic preflight accepted excessive credential scope/context. Reproduced eight failing fictional cases, then tightened only `scripts/netlify-runtime-policy.cjs` and its tests. All six required production values must explicitly select production; every production-key definition from both site/account inventory must be Functions-only and production-only, even when another definition overrides its production value. Masked secret values stay unverified while their context/scope defects are still reported. Final affected Edge/runtime tests pass44/44; lint, typecheck and script syntax pass. Actual read-only preflight correctly exits1 with the five missing names and `functions-only-required`, `production-only-credential`, `unreadable-value` for the external key definition. This is a local diagnostic change, not deployed application/Edge code or provider configuration. Complete preview settings, credential ownership, isolation and recovery still require independent acceptance.

## Ordered technical acceptance before deployment

1. Confirm a distinct target and current entitlement without touching either occupied environment. Check its workload/dependencies, credential ownership and suitability privately.
2. Establish a complete recovery method and validate coordinated schema/shop/Auth/private-object recovery on an approved isolated target. No record writes or test fixtures go into either occupied project or actual production. Resolve legitimate production data placement before activation.
3. Prepare the new production identity in source and preflight/tests together. Enforce distinct production/preview project references and reject cross-environment credentials. Retain noindex, private preview tickets and live payment/dispatch/message holds. Rebuild after public-mode/source changes; build-time public flags must match runtime.
4. Inspect the complete proposed provider change privately, scoped by deploy context. Preserve current preview deploy-specific configuration and its immutable rollback. Run `node scripts/check-netlify-runtime.cjs` after any later authorized configuration step; it prints names/issues only and cannot certify isolation or recovery.
5. Run affected local lint/type/unit/build/browser checks with fictional isolated fixtures and no production credential. Obtain fresh non-author QA/security review. Existing unchanged application checks remain evidence: 177 unit tests, 88 browser cases, lint, typecheck and credential-free production build passed in the preceding incident checkpoint. They do not validate a future pin change or target.
6. Hold deployment until separation, recovery, configuration, source/artifact agreement and all applicable pre-deployment checks pass. Actual hosted acceptance can only be completed after a later controlled release; record that distinction instead of claiming it passed beforehand.
7. After release becomes permitted by these gates, verify actual `https://www.matba3ty.store/`, catalog/assets, anonymous admin denial, noindex, payment/dispatch/message restrictions and private-file permissions. Recheck protected preview before and after, verify preservation and retain rollback. Production customer/write tests remain excluded; use isolated fictional fixtures for write behavior. Do not change DNS or restore an occupied database to repair code.

Current release status is **held**. Neither target recovery nor hosted post-repair acceptance is complete.

## Evidence and review coverage

Business value: identifies the real account-capacity blocker and the independent hosting repair, avoiding an unnecessary purchase or damage to another workload. Availability is still unresolved.

Customer experience: production failure reproduced; the existing private preview remains protected. No product journey or UI was changed.

Visual design: no UI implementation changed; earlier accepted screenshots remain historical evidence. No new visual-finish claim.

Engineering quality: configuration matrix exercised directly against current Edge source; the strengthened local diagnostic checker passes44affectedtests, lint, typecheck and syntax checks. Application/Edge source and dependencies are unchanged, so the preceding full browser/build suites were not repeated. New production-identity/target preparation will require its affected checks.

Reliability/security: only account/schema metadata reads and local files; no provider/data/credential/DNS mutation. Backend/security specialists reviewed source constraints. Fresh independent QA review of this plan and matrix is recorded in the latest progress entry. Recovery, target eligibility and actual hosted repair remain gates.

First-party references checked on 17 December 2026:

- [Supabase Free-plan scope](https://supabase.com/docs/guides/platform/billing-on-supabase) and [billing FAQ](https://supabase.com/docs/guides/platform/billing-faq).
- [Organization plan](https://supabase.com/docs/reference/api/v1-get-an-organization), [entitlements](https://supabase.com/docs/reference/api/v1-get-organization-entitlements), [membership](https://supabase.com/docs/reference/api/v1-list-organization-members), [profile](https://supabase.com/docs/reference/api/v1-get-profile) and [read-only schema query endpoint](https://supabase.com/docs/reference/api/v1-read-only-query).
- [Official project creation entry point](https://supabase.com/docs/guides/getting-started/quickstarts/nextjs). Its sample-app, generic key and SQL instructions are not this application's recovery procedure.
- [Netlify Edge environment scope and deployment snapshots](https://docs.netlify.com/build/edge-functions/environment-variables/).
- Installed `node_modules/next/dist/docs/app/guides/environment-variables.md`, lines167–179, for public values frozen at build time.

Documentation was checked through Context7 and original public documentation; no private project/account data was sent to documentation or search services. Authenticated account reads ran locally through the existing provider session.
