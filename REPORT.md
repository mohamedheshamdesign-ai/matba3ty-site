# Matba3ty review and test report

## Current production project creation, 17 December 2026

Under the owner's narrow approval, created a separate empty Supabase project **matba3ty-production** (`lzsholmnnqjuloakzzjb`) in Free organization **Matba3ty Site** (`ahetuctwbugnifvmooeb`), region `eu-central-1`, ACTIVE_HEALTHY. The provider returned success with no upgrade, payment, subscription or add-on requirement; organization plan remains `free`, account-wide visible project count is 2 and the standard Free allowance is fully used. The provider's project `created_at` is recorded verbatim as `2026-12-17T09:26:52.720664Z`; local script timestamps were about 59 minutes later (`10:25:30Z`–`10:25:47Z`), an unresolved local/provider clock discrepancy that does not change project identity because the `-Execute` run's own preflight capacity snapshot listed only the preview project. The newly generated database password is stored only DPAPI-encrypted in ignored `.data/owner-access/production-db.dpapi` and was never printed; non-secret metadata is `.data/owner-access/production-project.json`; creation evidence `.data/production-project-creation.json` (its inline postCheck is non-authoritative due to a PowerShell array-wrapping defect; the script is corrected); fresh read-only verification at `2026-12-17T10:28:09Z` is `.data/production-project-verification.json`; capacity readback at `10:27:36Z` is `.data/recovery-capacity-check.json`. Verification records zero selected billing add-ons, zero public tables and reported estimated zero public rows/Auth users/storage objects on the new project, plus unchanged metadata for preview project `matba3ty-site` (`hqaifsdftuchvtqsjyzf`). Only a read-only system-statistics SELECT ran on the new project; the preview database/Auth/objects were not touched.

An independent pre-creation security review recommended stopping before creation because the Dashboard quota endpoint returned `401` and the earlier Scopy listing change was unexplained; the provider creation call then succeeded without any charge requirement and the organization stayed Free. This gap is recorded in `PROGRESS.md`. Fresh post-action security and QA reviews passed after fixes: QA countersigned the raw evidence fields and security accepted the corrections; publication uses `[skip netlify]`. No Netlify, DNS, source, application, payment or deployment change occurred. Production remains HTTP503 and protected preview HTTP401. The new project is empty and is not a recovered shop.

| Perspective | Evidence and limit |
|---|---|
| Business value | Removed the separate-target blocker under the narrow no-charge approval; production availability still depends on recovery and runtime repair. |
| Customer experience | No customer-facing change; production503 and protected preview401 are unchanged. |
| Visual design | No UI change; new visual review is inapplicable. |
| Engineering quality | Live API preflight/postcheck plus read-only verification of emptiness, add-ons and unchanged preview metadata; no application source changed, so prior201unit/88browser/build/type/lint checks remain the latest application checks. |
| Reliability/security | Password DPAPI-encrypted and ignored; preview untouched; no paid add-ons; 2/2 free slots used; coordinated schema/Auth/data/private-object recovery and scoped runtime configuration remain release gates. |

Reviewed source/security/diagnostics and prior handoff remain published to intended GitHub main as `f8cd46d0e989a29c0dcf6dcc6aea6a8a8fa85602` with automatic deployment skipped. Remote SHA readback matched; provider readback confirmed no new release and unchanged production/preview IDs. Actual public home/catalog remain503, preview401. No production deployment or recovery success is claimed.

## Earlier automated recovery audit, 17 December 2026 (historical)

Reviewed complete recovery/auth/incident documentation, the historical progress/report/deploy logs and36local diagnostic JSON reports. Fresh authenticated reads from that earlier audit show unchanged production/preview deploy IDs, actual TLS-verified home/catalog503 and preview401, five missing production settings and a masked secret with excessive scopes/preview context. Runtime logs return no handler crash evidence. At that time the account listing showed only renamed Matba3ty Site/matba3ty-site, Free/healthy/same preview IDs; Scopy was not visible and was not queried as a project. Neither a second backend nor actual creation capacity was verified then; Dashboard-only quota read returned401. The separate project was created later under the approval recorded above. Earlier two-project conclusions and owner Dashboard instructions below are historical.

Fixed the independent security finding in `src/lib/security.ts`: canonical Origin alone cannot authorize mutations sent to an immutable/alternate prelaunch host. `tests/request-origin.test.ts` covers allowed canonical/review hosts, forged Host/forwarded headers, mixed origins and zero provider calls. Backend authored the bounded correction; fresh non-author security and QA accepted it. The hosting adapter's actual external `request.url` interpretation remains a later hosted check; old immutable releases are not modified. No backend pin, provider settings, records, Auth, private objects, DNS or payment settings were changed.

Final full checks after the source correction passed201unit/32files,88browsercases, lint/type and root production build without environment files/provider credentials. The browser runner verified original fictional demo bytes, restored129source/test inputs and stopped only its own server. The final unit result includes12origin cases with explicit unchanged staging/demo fallback coverage. Reviewed GitHub publication is recorded in `PROGRESS.md`. [Detailed options, recommendation and acceptance limits](docs/operations/automated-recovery-2026-12-17.md). No deployment success is claimed.

| Perspective | Evidence and limit |
|---|---|
| Business value | Completed safe investigation/checks and narrowed the next action; availability remains blocked by a separate backend and runtime/recovery gates. |
| Customer experience | Public503 reproduced, private preview retained; local88customer/staff browser journeys pass. |
| Visual design | No UI/layout change; browser regression passed. New visual design approval is inapplicable. |
| Engineering quality |201unit/88browser/build/type/lint passed after the source correction; fresh non-author source review accepted it. |
| Reliability/security | Alternate-host write guard tightened; no production/preview/Scopy data or DNS mutation. Actual isolated recovery and hosted destination interpretation remain gates. |

## Earlier recovery preparation, 17 December 2026 (historical)

At that earlier time the site remained unavailable: actual TLS-verified home/catalog returned empty HTTP503 and protected preview returned the expected HTTP401 prompt. Production and preview deployment IDs remained unchanged. Initial runtime inventory was empty; later external drift added `PRELAUNCH_SERVICE_ROLE_KEY` in production+deploy-preview and Builds+Functions+Runtime scopes. Its real value was unverified. The other five required settings remained missing. That session made no deployment or provider/data change and preserved the external setting. The preflight correctly rejects its extra scopes/contexts independently of masked-value readability.

That inspection verified all projects accessible to the existing Supabase session at the time: `matba3ty-staging-f1562b86` and `scopy-hq`, both active/healthy, in separate Free organizations with the current account as sole Owner. Both standard active Free slots were then consumed; no paid-plan/branching capacity was present. A Dashboard-specific quota exception remained unverified. The existing Matba3ty project was the occupied shared/pinned backend; Scopy belongs to another workload and its schema statistics were unavailable. Neither was established as a safe spare. Only read-only account/system-catalog metadata was requested, with no application record/Auth identity/file-content inspection or writes.

Prepared [the owner recovery guide](docs/operations/production-recovery-2026-12-17.md) and [a non-secret configuration matrix](docs/operations/production-runtime-plan.json). Thirty local Edge path/context cases plus three runtime checks pass against current source, with zero network/DB/provider calls and no real credentials. Production flags forward to a fictional handler; preview restrictions and cross-context denials remain intact. QA found a diagnostic credential scope/context gap; eight fictional cases reproduced it. Corrected the checker/tests locally and expanded the masked/site/account regressions:44affectedtests, lint, typecheck and syntax pass. This is configuration preparation, not hosted recovery. Current application source pins production to preview and will need a reviewed identity change after a distinct target/recovery is verified. No application/UI/Edge source changed; unchanged full browser/build checks were retained instead of repeated. Fresh independent review status is in `PROGRESS.md`.

| Perspective | Evidence and remaining limit |
|---|---|
| Business value | Verified current capacity before any creation/purchase request; identified independent hosting repair. Availability remains unresolved. |
| Customer experience | Reproduced public failure and preserved preview password protection. No customer journey changed. |
| Visual design | No UI change; new screenshot/visual-finish claim is inapplicable. |
| Engineering quality | Matrix passes30Edge cases/3runtime assertions; local diagnostic checker correction passes44affectedtests/lint/type/syntax. Application/dependencies unchanged; earlier88browser/build checks were retained. |
| Reliability/security | No existing data/credentials/provider/DNS modified. Distinct backend, full coordinated recovery, future affected checks and actual hosted acceptance remain release gates. |

## Active production incident, 17 December 2026

Reviewed diagnostics/tests/documentation are pushed to GitHub main as `9016761032ad97febf682c7335171433ccf3d2f3`, with `[skip netlify]`. Post-push Netlify readback confirms no new deployment and unchanged published production `6b231d62acdb23bceef4e038`. Post-push live home/catalog remain HTTP 503; protected preview remains HTTP 401. This is a verified diagnostic checkpoint, not a completed availability repair.

The website is still unavailable. Confirmed cause: the site-wide Edge Function rejects production requests because the actual Netlify runtime-variable inventory is empty. The build-only mode flags in `netlify.toml` did not configure Edge or Node Functions runtime. The actual www domain, provider hostname and robots route returned empty HTTP 503 with exact gate headers and valid TLS. Published `6b231d62acdb23bceef4e038` is ready at `460d33e`; GitHub main is now linked. This release and `7026f84` lack the needed runtime settings; their only source difference is generated `next-env.d.ts`. No handler crash was observed; runtime queries returned no logs, and the rejecting requests do not reach the handler.

Protected preview still returns its expected HTTP 401 prompt. Old immutable `6b22f73de7ab2203e2a6c19e` serves application content with HTTP 200, but rollback was not performed. Missing `PRELAUNCH_PROJECT_REF` and `PRELAUNCH_SERVICE_ROLE_KEY` would also block the application after the Edge mode is repaired. Generic Supabase credentials are rejected in this mode. Existing secure sources identify the same backend used by preview; no suitable isolated Matba3ty target is accessible. Restoring that shared configuration would violate the owner's isolation requirement and permit shared writes. Production remains held pending a safe separation that preserves the occupied DB/Auth/files and protected preview.

Added a read-only names-only provider preflight in `scripts/{check-netlify-runtime,netlify-runtime-policy}.cjs`, its fictional tests and an exact reproduction of the Edge 503 in `tests/netlify-edge.test.ts`. No runtime dependency or deployed application/UI code changed. [Detailed evidence and secure repair contract](docs/operations/production-incident-2026-12-17.md). Lint, typecheck and current root production build passed; the final full unit suite passed 177/177 across 31 files. All 88 isolated browser cases passed in 5.3 minutes. Independent post-exit cleanup verified the original demo bytes, all 129 restored source/test inputs and stopped test listener. Fresh non-author QA accepted the corrected diagnostics, including account/site scope resolution and conservative ambiguity rejection. No production credentials were copied locally; no customer/database/object/Auth/payment/DNS mutation occurred. The available CLI has no `env:pull`; its value-emitting commands were not displayed or redirected into Git.

| Perspective | Evidence and limit |
|---|---|
| Business value | Exact failure identified; preflight detects missing Functions settings before release. Availability remains unresolved. |
| Customer experience | Current production HTTP 503 is reproduced; working protected preview preserved. The isolated customer/staff browser runner exited 0. |
| Visual design | Product UI and Arabic RTL source unchanged; no redesign or visual completion claim. |
| Engineering quality | Lint/typecheck/build, 177 unit tests and 88 browser tests pass; fresh independent QA accepted the corrected diagnostics. |
| Reliability/security | No production/data/secret mutation; Edge denial preserved; shared-backend isolation and coordinated recovery remain genuine release gates. |

All following status entries are historical and do not override this incident record.

## Production launch status, 17 December 2026

The production launch is not complete. Reviewed application fixes are published to GitHub main at `3f23aa119bf948e43f0f17322b21e887dc549f53`; subsequent commits contain handover notes only. Protected preview deployment `6b231a8876eb643e3fd761fd` is ready and passed hosted checks; old production `6b22f73de7ab2203e2a6c19e` remains unchanged. Netlify has no site-level environment variables; the draft receives explicit deploy-specific Functions settings. Its latest repository URL is internal to the provider rather than the requested GitHub URL, so automatic synchronization is not established. No production, DNS or database mutation occurred.

Final public/protected artifact acceptance passed: each has161sourceinputs,76compiledstaticoutputs, one explicitly routed21842-byte edge bundle, a CRC-verified2890-entry server archive and11exactLinuximagepackagefiles. Effective provider configuration is validated exactly; private-path and tested credential-pattern scans found no matches. The draft upload's final guard matched those artifacts without rebuilding. Read-only backend preservation before/after deployment matched revision91 and all27privateobjects exactly, retaining25products,11orders,7quotations,2staff,30uploadreferences and zeroverifiedpayments. Identity metadata is checkpointed; password-hash/Auth restoration remains unverified.

Hosted preview passed anonymous page/API401, hidden sitemap404, noindex, secure HMAC entry cookie, catalog read, original owner login, preserved order/quotation queues and Secure/HttpOnly/SameSite Strict admin cookies. A known fictional seeded swatch was denied to a guest and downloaded by authorized staff with the exact original checksum after redeployment. Paymob returned404. Actual390/1440captures had no overflow or page errors; no customer record was created. This PC's ordinary route timed out. A regional browser-only mapping preserved the hostname and TLS validation; API requests were moved into the browser so they used the same verified route. Normal owner networks and physical devices remain unverified.

The actual www domain still serves Easy Orders and apex has no A answer. Production's isolated backend, coordinated recovery, new-domain certificate and both-host acceptance remain gates. The old GitHub/account blocker below is historical.

| Release field | Current evidence |
|---|---|
| Existing project/repository | Preserved in place; `mohamedheshamdesign-ai/matba3ty-site`, main. Starting SHA `b2ffc5a257a832a4910189d20ffe53ea79338f62`. Final local checkpoint is recorded in `PROGRESS.md`. |
| GitHub/Netlify synchronization | GitHub main updated at `3f23aa1`; reviewed source mapped to the manually uploaded draft. Provider internal repository URL is not the requested GitHub link; automatic synchronization remains open. |
| Intended public URLs | `https://www.matba3ty.store` canonical; `https://matba3ty.store` secondary. Neither is accepted for the new release. |
| Netlify tooling | Installed CLI 27.29.0, Next runtime 5.16.10. The reported static-publishing error is raised by its directory-swap operation; the current underlying OS error cannot be inferred without latest logs. |
| Persistence | Supabase Postgres document with revision-checked writes; private object artwork; document-embedded catalog media. After draft redeploy, records and27objects match baseline; authorized fictional file bytes match. True production isolation and hosted concurrent-write/restore acceptance remain open. |
| Backup/recovery | Existing fictional document restore tests pass. This is not a coordinated Auth/object restore. No hosted migration or recovery claim. |
| DNS/SSL | www CNAME remains Easy Orders; no apex A answer; registrar nameservers and five forwarding MX records preserved. Old www HTTPS was reachable; new custom-domain certificate unverified. |
| Owner operation | Use `Preview-Access.cmd` for the existing protected storefront/admin and original private credentials; administrator login was verified. Credentials stay encrypted locally. `Admin-Access.cmd` still belongs to the historical review flow, not a completed production cutover. Do not enable live payments. |

Fixes preserve the existing application: trusted-context edge protection, server mode validation before backend/payment access, context-specific repository build configuration, public-admin backup/audit isolation, server-marked proof provenance, complete release inventories and destination-drift rejection. The55,470,800-byte `cloudflared.exe` is removed from Git tracking and ignored while the local executable remains intact. No new runtime dependency, administrator password change, data migration or DNS write was made.

Changed code/configuration: `netlify.toml`, `netlify/edge-functions/preview.js`, `next.config.ts`, `src/lib/{deployment-policy,storage,staging-server,payment-settings,admin,uploads,tracking}.ts`, `src/app/api/v1/admin/backup/route.ts`, `scripts/{prepare-release,sync-release}.cjs`, `scripts/staging-netlify.toml`, `.gitignore`, four new regression files and `tests/prelaunch-isolation.test.ts`. Handoff changes are in `AGENTS.md`, `DIRECTIVE.md`, `PROGRESS.md`, `NEEDS.md`, `DEPLOY.md` and this report. Generated `next-env.d.ts` remains outside the checkpoint. Old binary history is preserved without force-push or rewriting.

Completed local checks: lint, TypeScript and159unittests across30files passed; isolated production-mode builds passed without environment files/provider credentials. All88desktop/mobilebrowsercases passed in5.0minutes. Five package-integrity scenarios passed. Both final offline Netlify packages completed with explicit edge registration, server ZIP and exact Linux image libraries. Remote edge type lookup timed out before successful fallback; the static directory-swap error did not recur. The original edge code failed direct synthetic context tests before correction; no live exposure is inferred from that reproduction.

Hosted state uses Supabase Postgres and private object storage, not a SQLite file. Current public pre-launch and protected preview share the document, Auth and bucket; application filtering does not satisfy requested database isolation. A separate-table shortcut also leaves shared service credentials and account-change locks. An isolated production target and full coordinated Auth/shop/object recovery remain gates. No occupied backend was reset/seeded, and no fake activity was created in actual production.

| Perspective | Evidence and limitation |
|---|---|
| Business value | Prevents accidental preview bypass/payment activation and unintended private export; real commercial execution remains held. No sales improvement measured. |
| Customer experience | Local ordering/recovery and hosted protected administration pass; existing records/artwork survive deployment. Actual-domain acceptance remains pending. |
| Visual design | Six local widths and English desktop accepted independently; actual hosted390/1440captures have zero overflow/page errors. Physical devices and public domain remain separate. |
| Engineering quality | 159 unit tests, lint/typecheck, isolated build and release-drift checks passed; fresh independent QA/security reviewed the corrections. |
| Reliability/security | Synthetic mode denials make zero backend calls; public exports/proof rebinding denied. Hosted preview gate, secure admin and private file checksum pass; full recovery and production isolation remain gates. |

| Mission item | Verified outcome |
|---|---|
| Existing project and GitHub main | Preserved and pushed. Local tunnel binary retained, no history rewrite. |
| Production-mode build and edge bundle | Local public/protected packages pass; `/*` route explicitly verified. |
| Protected preview | Updated and verified at `https://preview--matba3ty-demo-f1562b86.netlify.app/`. |
| Persistent records/files/admin | Existing Supabase readback and authorized fictional download pass after redeploy; complete restore remains open. |
| Orders/quotations/payment safety | Local88-case suite and159unit tests pass. No production write test; no live payment enabled. |
| Public production / root / www / new TLS | Not complete. Old public shop remains; DNS unchanged and new certificate unverified. |
| Production/preview database isolation | Not complete; shared backend is preserved pending safe separate target. |
| Recovery and operation | Document/object checkpoint verified; Auth-password recovery and physical networks/devices remain open. |

Owner next steps: connect the existing Namecheap management session and make an isolated production Supabase target available under an existing entitlement, with recovery access. Do not paste passwords/tokens into chat. The prepared reversible DNS records are in current `DEPLOY.md`; they must wait for production acceptance. No further release authorization is requested.

All following entries are historical evidence, not confirmation of the current launch.

## Final publication outcome, 16 December 2026

The reviewed application was published to production on the existing Netlify project as `6b22f73de7ab2203e2a6c19e` (`ready`, `production`). The custom domain is attached at the provider, but DNS still points `www` to Easy Orders. A fresh ordinary external browser returned HTTP200 with valid HTTPS and confirmed the old application. New custom-domain TLS and final public-domain acceptance remain blocked by registrar access. GitHub rejected the authorized push with HTTP403; its API confirms the signed-in account has read access and no push permission. No source publication is claimed.

The production immutable artifact separately passed read-only HTTP200/noindex/catalog25/admin401 and390/1440 document checks, with zero page errors. Writes and dynamic quote requests on that nonapproved origin return403 by design; functional proof belongs to the approved review host. Final hosted public staff screenshots show the restriction notice and complete existing-account controls at390/1440; actual hidden fixture order mutation and attachment requests returned404. The owner-private helper opens that verified administration until the public cutover is complete.

Clean isolated release checkout: offline locked install, TypeScript, lint,125 unit tests and production build passed. Final synchronized desktop/mobile browser suite passed88/88. Both provider packages matched complete source inventories (158 public/160 protected inputs),76 compiled static outputs apiece, server ZIP CRC and locked Linux image libraries; limited credential/path scans found zero matches. Publication history scan inspected883 new blobs with zero credential-pattern findings. Exact compiled/runtime source matches checkpoint `6ea76d7`; the release branch additionally removes the241 retired root implementation paths and adds public provider configuration while preserving the primary tree.

Actual hosted review passed anonymous home/catalog, all25 product pages and supplied images,360/390/768/1024/1280/1440 widths and English direction. Functional checks passed upload, cart/reload, safe pre-launch submission, tracking, quotation, forced first password change (428 before privilege), Secure/HttpOnly/SameSite Strict cookies, existing admin, protected fixture filtering, product save and CMS draft persistence. Staff creation and production returned403; Paymob returned404. No page error or external request was recorded in the successful functional run. Earlier upload/cart attempts used default short assertions; explicit settled-state waits passed, with no app limit weakened. Preview checks also passed the actual513-byte denial, anonymous API/page gate, upload/cart/reload and existing staff login. Regional host routing retained the real HTTPS host and certificate checks; physical networks/devices remain separate.

Final preservation readback revision91: all25 original products, ten original orders, six original quotations,26 original upload references and the published homepage unchanged. Restored the exact absence of the temporary private CMS draft using a guarded revision check. One identified fictional public order and quotation remain, private to their authorized sessions/staff; zero verified payments. No database migration/reset/reseed, live transaction, dispatch, automated customer message or DNS change.

Manual: all nine named figures and an additional overview crop corrected. All57 PDF pages inspected individually across design/QA;36 contents destinations and all printed page numbers verified. Arabic fonts embedded and RTL/shaping accepted. DOCX natively rendered in Word to59 pages and all15 contact sheets inspected, without a blocking layout defect. Markdown chapters preserved. Minor native contents continuation/glossary spacing and old annotation polish remain optional; protected-training screenshot labels are explicit. No credential or password is included.

| Perspective | Evidence and limit |
|---|---|
| Business value | Verified pre-launch requests persist for owner review while payment and execution stay blocked. No conversion lift measured. |
| Customer experience | Hosted discovery/cart/upload/tracking and recovery checks passed; actual-domain availability awaits DNS cutover. |
| Visual design | Six hosted homepage widths and English screenshot inspected independently; all57 manual pages accepted. Emulation is not a physical phone. |
| Engineering quality | Clean checkout125 tests/type/lint/build,88 browser cases and exact package inventories passed. GitHub write access is missing. |
| Reliability/security | Independent fresh reviews cleared the corrected source; hosted auth, privacy, private storage and holds verified. Full Auth restore, retention/scanning and commercial activation remain separate gates. |

## Final release verification in progress, 16 December 2026

Current source passed TypeScript, lint and 125 tests across 26 files. Fresh security review accepted persistent quotation holds, public recovery/direct-record/file isolation, public staff-creation denial and transaction-time media authentication holds. Targeted success/denial controls use fictional records and preserve state on rejection. The synchronized browser suite passed 88/88 before the final isolation slice; that slice is under final browser verification. Public and protected packages are being rebuilt from the final source.

Read-only hosted backend checks at revision 80 confirmed the pinned Supabase environment, 25 products (four direct/21 inquiry), ten protected orders, six quotations, 23 readable private objects and zero verified payments. Anonymous shop/request-limit reads and state mutation returned 401; public artwork access returned 400. Public Auth signup is enabled at provider level, but registration does not grant staff membership and there is no public administrator registration endpoint. No customer table contents were printed. The requested administrator was added at revision 81 using secure Auth and forced first change; every prior state field and staff entry compared unchanged. The checkpoint includes shop/object bytes and identity metadata, not a full Auth-password restore.

All nine manual figure defects were corrected; reinspection also corrected the overview crop. The Arabic PDF remains 57 pages/36 chapters, with full individual-page design/QA review. Native Word successfully rendered the editable DOCX to 59 pages; final native visual and contents checks are being recorded. Completed Arabic chapters and Markdown remain intact. The old Easy Orders website still serves the public domain while hosted replacement verification is pending.

## Resumed local verification, 16 December 2026

The owner resumed work with no push or deployment. The interrupted `functions: []` diagnostic is resolved: that file lists Next.js middleware, while the separate custom gate is registered in `.netlify/edge-functions-dist/manifest.json`. Installed CLI code consumes that dist manifest and permits ESZIP without a TAR companion. Independent QA reviewed those sources and the local verifier. Security could not directly read the ignored verification files and gave only a conditional evidence-based assessment.

Before the subsequent login-input correction, the protected candidate `release/preview-20261216-c/` matched all 160 workspace inputs, with 159 exact package copies and one explained generated `next-env.d.ts` import-path difference. Its 17,840-byte gate ESZIP matches the previously working package byte for byte and routes `preview` over `/*` without exclusions. The local read-only verifier checked 108 static files and 2,890 server ZIP entries, archive CRC, path/link exclusions and limited credential-shaped patterns with no findings. A further comparison matched all 76 compiled static files to the publish tree and all 2,886 internal server files to ZIP contents. This verifies the documented source-copy, gate-bundle and archive checks; it does not establish exhaustive generated dependency completeness, compiled server freshness or hosted behavior. No generated manifest edit or rebuild was necessary. The build log completed after a remote type-import timeout; a new process exit status was not captured in this resumed phase.

The corrected 57-page manual was inspected page by page: design covered 1–30, independent QA covered 31–57 and the primary opened all 15 contact sheets. All 36 contents links match the printed chapter starts. Nine figures still need crop/control/annotation corrections, recorded in `docs/manuals/REVIEW.md`; final manual acceptance remains open. The existing Arabic source and PDF/DOCX are unchanged. No hosted record, existing demo data, credential or deployed code changed.

Local commit `1a3b091` makes preview login read at most 512 actual form bytes, reject invalid or mismatched declared lengths, cancel rejected streams without waiting and deny read failures. Fresh security review found an early header-rejection cancellation gap; the primary corrected it, added regressions and received security acceptance on re-review. Both relevant test files passed 30/30 after that correction, and TypeScript/lint passed. The saved release candidates predate this source change and must not be represented as current release packages. The earlier broad application/browser suite was not repeated on this isolated input-boundary change.

| Perspective | Current evidence and limits |
|---|---|
| Business value | A bounded preview-password read reduces avoidable resource use at the private access boundary. No sales or conversion effect is measured. |
| Customer experience | Correct normal and exact-limit logins retain their redirect, cookie and ticket. Interrupted input denies access without issuing a ticket. |
| Visual design | No product UI changed. Revised manual text/layout was inspected, with nine figure defects retained as explicit draft gates. |
| Engineering quality | 30 relevant tests, TypeScript and lint passed; source-copy, static-output and archive comparisons are recorded locally. No build rerun. |
| Reliability/security | Actual byte counting covers absent or misleading length headers; cancellation, read errors, locked/consumed bodies, concurrent requests and ticket binding are tested. Hosted behavior, read deadlines, provider connection limits and complete Auth/object recovery remain separate. |

## Paused checkpoint, 16 December 2026

The owner requested a safe stop. No push, deployment, DNS change or administrator provisioning occurred. Reviewed source is saved as `05ecc24`, following environment checkpoint `912028b`. TypeScript/lint, 92 unit tests, 86 full browser cases and ten affected auth cases passed. Independent QA/security source reviews cleared their corrected slices; hosted verification is still open. Final read-only staging verification matched revision 80, 25 products, ten orders, six quotations, six jobs, 23 private objects and zero verified payments.

The Arabic manual is a **draft**, currently 36 chapters/57 PDF pages with PDF, editable DOCX and Markdown. PDF rendering/fonts/outline and DOCX structure passed; final revised-page visual approval and native Office rendering did not. Its actual screenshots come from the preserved protected preview. The private release's edge manifest remains incomplete despite build packaging output; do not deploy it. See the exact next step at the top of `PROGRESS.md`.

## Public pre-launch work in progress, 16 December 2026

The latest owner request authorizes a reviewed build, GitHub publication and existing-domain deployment. None has happened in this phase yet. New public mode uses the dedicated persistent backend, leaves private preview access separate, keeps noindex, marks new requests and blocks real payment/receipt, production and dispatch actions. Original fixture records remain in storage and are excluded from public-host tracking/history and operating queues. These changes are under final review.

- Business value: customers can submit an owner-reviewed request without a false production/payment commitment. No sales or conversion uplift is measured; requests and estimates are excluded from financial totals.
- Customer experience: first-login password change has Arabic validation, exact character preservation and explicit recovery after uncertain results. The original accepted quotation can grant access to its uniquely linked order without revealing a lost order code; ordinary staff recovery grants no buyer capability.
- Visual design: primary opened actual 390/1440 password-error screenshots; six-width captures and uncertainty screens were supplied for independent review. Password fields are masked. Public-prelaunch layout and final hosted screens are not yet visually accepted.
- Engineering: latest TypeScript, lint and 92 tests in 23 files passed. Ten targeted desktop/phone browser cases passed before the final authorized-quote-view and auth cleanup adjustments; affected browser rerun remains due. Supabase identity, race and failure tests are fictional mocks, not provider certification.
- Reliability/security: independent review drove exact-operation idempotent lock cleanup, stale credential rejection, signed password-login proofs and explicit incomplete logout feedback. Ambiguous password updates fail closed with an operator recovery hold. Hosted recovery, real-role checks and current release verification remain open.

The skills audit found 268 registered definitions after six native project additions; 33 relevant skills activated for the Orchestrator, QA and frontend in isolated sessions without inference. Existing requested Vercel skills were preserved; mismatched upstream bodies and missing license declarations are explicit in `docs/development/opencode-skills-inventory.md`. Team permissions passed the local verifier. Qwen remains offline. Figma and Superdesign account checks succeeded. Arabic PDF/DOCX generation dependencies are prepared; the requested manual has not yet been generated or inspected.

## Checkout and queue corrections, 16 December 2026

Source commit `09b6eac` corrects artwork replacement, cart coordination and the phone work list. It is now on the existing protected alias as draft `6b227ee47a7d9c61d669665b`. All test orders and files are fictional.

- Business value. A reproduced second order after an uncertain confirmation is rejected when surviving cart items retain the original checkout identity. Staff do not need to reconcile the duplicate created by that tested path. No measured revenue or conversion improvement is claimed.
- Customer experience. A failed artwork upload keeps its retry and original-file choices when another tab edits an unrelated item. Editing the target cancels the selection. Successful replacement requires another total review. Delivery edits retain an uploaded receipt and the instruction to reconcile before transferring again. Artwork notes cannot change during a pending cart save.
- Visual design. Opened the six-width queue evidence in `.data/operations-resumed-verified/` and the phone/desktop retry and receipt PNGs in `.data/cart-retry-after/` and `.data/cart-receipt-after/`. Independent design passed the queue and retry states; fresh QA inspected both receipt states. Customers occupy a separate line, the first queue action is reachable and the reviewed controls are unclipped. These are Chromium viewports, not physical devices.
- Engineering. TypeScript, lint and 77 unit tests passed. `.data/resumed-suite-final.log` passed 73/74 browser cases in five minutes. The remaining desktop test clicked tracking before its required reference input was prefilled. Waiting for the saved reference fixed that test; `.data/resumed-tracking-final.log` passed both desktop and phone. The new duplicate test failed with 201 before the fix and passed with 409 after it, also checking original recovery and exact replay after closing the first tab. Fresh independent QA found no blocker in the four checkout, store and test files.
- Reliability and privacy. The local checkout marker contains only its key and submitted line IDs, is written under the shared browser cart lock, and preserves the original key for surviving lines. Malformed metadata blocks checkout. Unsupported browsers are told to use one editing tab. Server ownership, pricing and idempotency remain authoritative. An operator-only readback matched staging revision 80: 25 products, ten orders, six quotations, six jobs, 26 upload references and zero verified payments. The original loopback dataset is byte-identical to revision 1593. No schema change or reseed is needed. The separate security re-review could not run because its configured model was unavailable; fresh QA reviewed the resulting corrections and tests.

Physical phones, additional hosted staff identities, timed links and a full Auth/object restore remain the dependencies in `NEEDS.md`.

The isolated package matched all 152 source inputs. Its two gate formats match the previous verified binaries. The 107 public artifact paths contain no test-data or repository directories. The extra generated-asset scan could not run under the tool permissions, so no additional secret-value scan is claimed. Packaging completed in the preview context despite plugin lookup and edge type-import connection warnings.

Both `resumed-preview` and fresh-session `resumed-reopen` hosted checks passed. The first covered 360, 390, 768, 1024, 1280 and 1440px, selecting queue counts, opening a job, restoring focus and filters, the saved two-line proof, address guidance, quantity search and the English guide. Browser-only fictional upload responses exercised the new failure, retry and reload controls without adding objects or orders. Each run logged one console diagnostic during its deliberately aborted upload; neither reported a page error or external request. The final checksum remained matched at revision 80 with 26 upload references to 23 objects. The two identified operations orders and their linked quotation, delivery and QC are preserved along with the original eight orders, five quotations and 18 objects. Provider metadata reports a ready preview, one server function, one edge function, no custom domain and no published main site. A separate public fetch returned the original shop; the Windows HEAD check timed out. No production, DNS or GitHub change was made.

The primary opened the final hosted work list, retry, shared-proof and address PNGs. The additional hosted design recheck was unavailable because its configured model was unsupported. Independent local design and checkout QA passed; a further hosted specialist sign-off is not claimed.

## Printing operations, 16 December 2026

Local implementation `5d52af9` connects the daily queue, production checks, sales conversion and storefront quantity search. The [inventory](docs/research/printflow-complete-screen-inventory.md), [interface analysis](docs/research/printflow-interface-analysis.md), [workflows](docs/research/printflow-business-workflows.md), [comparison](docs/research/printflow-feature-comparison.md), [usability decisions](docs/research/printflow-usability-opportunities.md), [gap analysis](docs/research/printflow-to-matba3ty-gap-analysis.md), [capabilities](docs/research/matba3ty-business-capability-map.md) and [priorities](docs/research/admin-prioritized-improvements.md) describe the scope. See also [Egyptian buying paths](docs/research/egypt-print-buying-update.md) and [tool and discovery review](docs/research/operations-tooling.md).

- Business value. A matching accepted offer can become a linked, reviewed order once. Staff must confirm delivery, specification and file agreement. Home and catalog editing stay on their existing permissions and storage. No measured commercial lift is claimed.
- Customer experience. Both digit systems preserve a supported quantity. The selected quantity and recalculated price were verified. The review identifies artwork by line. The English guide leads to Arabic ordering controls.
- Visual design. Initial phone captures clipped the first action and split the date. The final six-width series under `.data/operations-final/` contains 48 PNGs. Design and QA reviewed the corrected states independently. No horizontal overflow, reported page errors or automated violations in the sampled 360px and 1440px checks. Physical phones remain open.
- Engineering. TypeScript, lint and 77 tests passed. The final local browser suite passed 60/60 in 3.6 minutes on a fresh test dataset. Earlier runs encountered stale search-link expectations, a two-heading assertion, and repeated test submissions reaching local throttling. Test data and counters were separated in the isolated demo copy for the final run. The application limits and assertions remained in effect. The active demo was restored to the reviewed source and its untouched data. The 53-route metadata check found 25 product schema pages and zero unresolved destinations.
- Reliability and privacy. Fresh staff authorization, price review, artwork ownership and reciprocal links apply inside revision-checked saves. Replacement checks account for feedback. Production starts a fresh checklist version. The release gate checks all items and QC. Payment reversal blocks production, ready and shipping. Physical delivery after shipment may still be recorded. The protected preview baseline matched revision 41. No database migration, production build, push, DNS change, live payment or customer notification.

## Private staging scope, 15 December 2026

The final dashboard test used the actual product wizard, upload, save, edit and duplicate controls. The fictional cover upload returned 201. Both drafts stayed private and persisted across reloads. The test removed its temporary entries from the staging catalog after comparing all 25 original product records. The final product list and homepage matched the starting values. The browser recorded no errors in this run. Supabase revision 41 confirmed the restored catalog, eight test orders, five quotations, five jobs, 20 file references to 18 distinct objects and zero verified payments.
Installed Chrome checked the hosted `/install` page in a dedicated regular profile. It reported zero manifest and installability errors. The manifest requests standalone display. Simulating the standalone flag activated the installed interface and hid the install prompt. Actual installation, launch from a home screen and session continuity on physical devices still need device testing.
The hosted [storefront](https://preview--matba3ty-demo-f1562b86.netlify.app/) and [admin dashboard](https://preview--matba3ty-demo-f1562b86.netlify.app/admin) use the separate staging database. The [access and reset instructions](DEPLOY.md) cover passwords and the alternate Windows route. All 152 checked source, configuration and public files matched the isolated release folder. The Netlify site had no custom domain and no main-site publication. The original public homepage still returned HTTP 200.
The final staff browser opened six fictional customer groups, financial reports, quotations, products, the homepage editor and order details. An authorized order artwork download matched the test image byte for byte. Two more uploads used for button checks brought the database to revision 36 with 20 file references and 18 distinct objects. Order and quote counts were unchanged. The desktop and phone captures show the same test price of EGP 148 for 100 cards and an enabled Add to Cart button. Both design and QA reviewers inspected the updated captures and cleared the loading concern. The Windows fallback reached the password prompt for both the store and admin in installed Chrome with TLS verification active. Default access on this network still timed out.

After resumption, the new staging project passed an empty database check. The migration and seed completed. Readback verified the RLS and bucket settings, six fictional orders, three quotations, three jobs, 14 private files, seven notification events, zero verified payments and a 25-product staging copy. Administrator creation succeeded. Website verification is separate.

The current Netlify draft `6b21813eab6378fdfa136a40` registered one server and one edge function, with no production publish. The password gate, storefront and admin login were exercised with desktop Chromium, Pixel 5 emulation and iPhone 13 WebKit emulation. The gate denied anonymous page and API requests with 401. A guest inside the preview also needed an administrator login to see the admin records. The sitemap returned 404, robots disallows all paths and the responses included noindex. All 29 home images decoded after the staging image fix. See `.data/staging-tools/evidence/*-settled.png` for the local captures.

An independent HTTPS check from the Supabase staging network in Frankfurt used ordinary DNS. Both `/` and `/admin` returned the private 401 prompt and staging notice. `/robots.txt` returned 200. The temporary HTTP extension was rolled back and confirmed absent. The Windows test network's default route timed out. Full browser journeys used two Netlify addresses returned by a regional public DNS lookup. Both kept the original staging hostname, HTTPS certificate validation and private login checks. There was no change to computer DNS, the domain or live routing. Physical phones and the owner's normal connections remain unverified.

The Pixel browser submitted an uploaded order and an inquiry, restored the cart after reload and recorded pending, failed, cancelled and successful simulations. Staff API updates were visible in tracking. Reorder preserved the artwork reference. The test contact actions created local audit events. Browser diagnostics showed only event names for the seven requested categories, with two checkout view events after reload. No contact or payment provider call was observed. An offline navigation produced the expected 503 and recovered online. Only two icons, two fonts and the public offline page were cached. The draft error and fatal log query returned no entries in the three-hour window.

Supabase revision 34 contained eight fictional orders, five quotations, five assigned jobs, two simulated orders and zero verified payments. There were 18 artwork references to 16 distinct private objects and 17 test message events. The staff API test temporarily created and edited a product and a separate copy, published a featured placement, verified the refreshed store and restored the original 25 products and home. Local checks passed TypeScript, lint and 71 tests.

The starting source was Matba3ty 1.0.0 at `400df86`, with installed Next.js 16.5.1 and Node 24.21.0. A public homepage read returned HTTP 200 at www.matba3ty.store and identified Easy Orders. No production control panel or database was accessed. The earlier loopback results below do not establish hosted readiness.

## Verified fictional cleanup, 15 December 2026

Only the isolated loopback demo under `.data/counter-qa/.data/` changed. Revision 1593 retains the original published homepage, its four featured products in order, all 25 original product records, paper and shipping prices, complete shop configuration and unchanged empty staff list. The complete catalog response matched the one before cleanup. There are four priced and 21 inquiry listings. The staff response and phone and desktop screenshots show empty order and quotation queues.

| Scope | Archived locally |
|---|---|
| Active demo at revision 1592 | 13 inactive test products (seven samples and six copies), seven catalog media records, one test homepage rollback version, 75 orders, 44 quotations, 184 upload references to 173 objects, 528 audit events and 88 configuration history entries. No active draft or public sample remained. |
| Seven earlier isolated test runs | 42 orders, 16 quotations, 124 upload references to 106 objects, 365 audit events and 36 history entries. These were separate from the active demo. |
| Recovery evidence | Three failed product saves already represented in the earlier test history, plus 382 upload parts. All 327 assembled groups matched known session and content hashes. Eight existing screenshots stayed in place. |

The checks tied products, customer and order inputs, quotation lines, upload content, audit events and configuration changes to the fictional tests. The failed saves matched the archived order, quotation and upload records. Their last changes concerned only sample products. `src/lib/backup.ts` verified attachment associations and checksums for all eight snapshots. A verified copy of all 672 files preceded the replacement. The exact displaced revision was retained. The archive and recovery instructions are in `.data/visual-audit/fixtures-1592/` and excluded from Git. No production database or real customer records were used.

After cleanup, the 57 discovery checks in `.data/visual-audit/meta-clean-1593.json` and the 108 product image associations across 52 views in `photos-clean-1593.json` matched their earlier results byte for byte. All 18 storefront screenshots in `handoff/clean-1593/` matched the settled pre-cleanup images. The two separate missing URLs still returned 200 with no product and noindex. Hosted status verification remains open. The full transaction suite was left at its last successful run to keep the demo empty.

## Visual acceptance, 15 December 2026

The [six-width comparison](docs/design/final-visual-comparison.md) records the inspection of storefront and staff screenshots. The Creative Director, UI/UX Designer and QA Engineer cleared the reviewed layouts after follow-up. The 301 current states matched all 278 baseline contexts and added 23 states. The original evidence remains intact. The staff captures show fictional work queues before cleanup.

The last order opened by keyboard at all six widths and focus reached the matching invoice. None of 34 tested visible controls was covered. Keyboard and touch checks confirmed the in-flow wizard controls and prefilled inquiry path. Scrolling through all homepage rows confirmed 27 painted images per width. Thank-you and appointment cards still need approved photos. These results cover Chromium viewports. Physical devices and assistive technologies remain separate launch checks.

## Final local verification, 15 December 2026

The isolated demo used the backend in `12f1d6f` and the storefront, dashboard and browser tests in `a924565`. The 108 checked files matched the workspace, including `next.config.ts` and `redirects.json`. Type checking and lint passed after the last edits. The unchanged unit suite had 64 passes across 17 files in `.data/visual-audit/verified-units.log`. The final browser run passed all 58 cases in seven files in 7.9 minutes, split evenly between desktop Chromium and phone emulation. See `.data/visual-audit/delivery-5.log` and `delivery-5/.last-run.json`.

| Area | Observed result | Limits |
|---|---|---|
| Business value | An employee created a private product, checked the preview, published it, took a fictional order, duplicated the product as a draft and archived the original. The order kept its recorded amount. Staff can distinguish delivered value, reversals and quotation decisions. | No measured sales lift or approved production costs. Quotation acceptance still needs staff follow-up. |
| Customer experience | Changing the live delivery fee invalidated the open review. A fresh preview supplied the new zone, fee and total. The historical invoice kept its original total. Buyer and staff recovery preserved the reviewed job and its files. | Recovery depends on the original session or tracking credentials. Keep the page open during reconciliation. |
| Engineering | A failed Windows file replacement had left a complete temporary revision outside the saved demo state. Serialized reads and writes, bounded replacement retries and a test with 11 concurrent media requests verified one separate draft. Save feedback now receives keyboard focus after rendering. | This test covers the local file store. Hosted concurrency requires separate evidence. |
| Reliability and privacy | The late original sale was recovered after a revised submission also lost its response. Tests verified one creation audit event, the attached bytes and refusal of mismatched details. After an intercepted payment interruption the buyer had to recheck tracking. Both cached and emergency offline responses worked. | No provider transaction took place. Hosted permissions, backups, payment reconciliation and installed app updates still require approved environments. |

The previous `delivery-4` run had nine checkout and three login responses with status 429. The final run used one worker after the limits cleared. No limit was relaxed. Keep the [discovery audit](docs/seo/technical-seo-audit.md), [measurement definitions](docs/seo/measurement-plan.md) and [launch dependencies](NEEDS.md) with this record. No production build, push, deployment or external write ran.

## Two-tab recovery, 14 December 2026

The demo saved two 250-piece lines. The buyer changed one to 500 and added another job elsewhere. A lost response previously led to a new total review. The new recovery screen checks the original submitted details and total in memory. The test interrupted the first lookup and failed the last-reference write. Tracking still showed the two original quantities and total. The changed line stayed blocked with its order number, the unchanged line left the cart and the addition survived. One create and zero payment requests were observed. A null lookup offers a further check, tracking or deliberate return to review. Closing the page loses the in-memory snapshot. Use same-session tracking before resubmission.

Eight checks passed across Chromium desktop and phone emulation in `.data/visual-audit/recovery-after`. Type checking and lint passed. Unrelated owner files, demo data and generated evidence are excluded from the commit.

## Implementation checkpoint, 14 December 2026

Local commit `93a7e1365004e634e00b3c1e2dd5d5ce5e684722` contains nine application files, four test files and eleven documentation files. No customer records, production configuration, pricing engine, server endpoint, dependency or legacy removal was included. No build, push or deployment ran. The [implementation roadmap](docs/implementation/implementation-roadmap.md) gives the next local test and acceptance criteria. Hosted and physical device checks remain open in `NEEDS.md`.

The earlier unit run recorded 44 passing cases. The local results cache showed all 12 files passed and the declarations account for 44 cases including parameterized checks. The handoff file changed later. Its two cases passed again, then a new nine-finish regression failed before the fix and all three passed after it. The current inventory is 45. The full unit suite was not repeated.

The earlier shared demo run in `.data/mb-verify/qa-integrated/.last-run.json` reports a pass with no failed IDs. Discovery listed 28 cases across five files and two Chromium projects. The saved summary has no per-case count. The 28-case figure also agrees with the earlier targeted run records. The integrated run predates the final quotation edits.

The first targeted run failed at history lookup with HTTP 403 because the test hardcoded port 3100. Using the configured origin fixed both cases on port 3101 without changing the application. `.data/mb-verify/qa-checkpoint` then passed four cases. `tests/e2e/counter.spec.ts` checks the terms, blank separator, two item lines and delivery, exact text after toggling and publication, and preserved whitespace in tracking. `tests/e2e/configuration.spec.ts` checks the editable public choices and simulates an oversized prefill. The print reviewer verified the helper correction but could not access the components or tests. The primary and QA checked them separately.

The final desktop and emulated phone runs in `.data/mb-verify/qa-notes-final` passed after the warning border correction. Both blocked review at 1,001 characters and retained 1,000 through review, editing and confirmation. Visual inspection showed a continuous warning border and legible text at both widths. TypeScript and lint passed after the correction. All 81 application source files matched the isolated copy. The checks used fictional data only.

Independent review identified three existing recovery risks by source inspection. If the cart changes and the confirmation response is lost together, checkout can lose the recovery action. Failure to save the last order number can interrupt cart cleanup. If refreshing the quotation queue fails after publication, staff can see a stale form. The server checks order identity and quotation versions. No duplicate transaction was demonstrated. Check tracking or refresh the queue before retrying. Combined failure scenarios remain untested.

## Product transformation, 14 December 2026

The [ranked audit](docs/product/transformation-audit.md) covers customer and staff flows. The [competitor evidence](docs/research/competitor-benchmark.md) distinguishes observed actions, publisher descriptions and unavailable steps. Canva returned a browser gate. Equivalent delivered prices and authenticated competitor checkouts remain unknown. All 13 specialists contributed. The primary integrated the changes, including the mobile engineer's recommendations when their edit grant did not cover the checkout file. Design, QA and security independently reviewed the results. The team used local browser captures and the existing visual system. Superdesign was signed out and no Figma source file was supplied.

| Area | Verified in the isolated demo | Remaining limits |
| --- | --- | --- |
| Commercial value | A configured job carries its editable choices into a request. Manual line totals and freight must reconcile to the delivered total before the optional explanation can be published. The customer received the exact preview. A plain 1,000-character offer also worked. | No measured sales lift. The breakdown is text in existing terms. Acceptance still requires staff follow-up. |
| Customer experience | English guide to Arabic product and quotation, keyboard PDF navigation, page-specific dimensions, failed replacement recovery, editable cart quantity, reprice and review, proof and reorder. Guest history keeps the latest status. | English is a guide. Staff must check the original file and issue a proof. The in-browser preview cannot certify print suitability. |
| Visual design | Opened phone and desktop captures for products, forms, orders and quotations. Repaired a narrow attachment control and the phone price rule. No selected axe findings or horizontal overflow across 40 baseline states, ten corrected product and handoff states or the reviewed PDF, cart and quote test screens. | Automated checks cover selected rules. Physical devices, assistive technology and hosted performance remain open. |
| Engineering | Strict TypeScript and lint passed. 44 unit cases in 12 files passed. All 81 application source files matched the fresh demo. Desktop flyer layout shift measured about 0.002 locally. The historical ZIP predates this work. | Development timings cannot establish field performance. The unit runner warned about a future config loader. No framework, dependency, API or calculator change. |
| Reliability and privacy | Tested excluded invoice actions, workbook replacement, stale tracking and quote selection, a full cart, simultaneous cart edits, lost order confirmations, private attachment boundaries, transfer verification and offline recovery. A changed line survives confirmation with a conflict notice and cannot be resubmitted. Private notes and files stay out of the quotation link. | Immediate reload once returned the offline fallback. Ten isolated trials could not reproduce it. The visible retry after reconnect passed at both widths. Real devices, hosted restoration, retention and payment sandbox checks remain in `NEEDS.md`. |

Local evidence is under `.data/mb-baseline`, `.data/mb-staff`, `.data/mb-corrected`, `.data/counter-qa/qa-revised` and `.data/mb-verify/qa-{staff-check,publish,remaining,contract}`. The fresh verification copy uses port 3101, a new fictional run per invocation, longer test timeouts and disabled tracing. It preserves the same sign-in limits and pricing rules as the original isolated copy on port 3100. All 28 distinct browser cases passed in targeted runs across desktop and emulated phone.

## OpenCode team verification, 14 December 2026

OpenCode 2.5.1 loaded the project overlay in `.opencode/opencode.json`. The current session switched to `matba3ty`. The location-scoped configuration and registry checks found the primary, 13 subagents, eight command bindings with matching expanded prompts and ten new skill bodies among 262 skills. A separate local test session activated all ten with model execution disabled for those messages. Five specialists returned live reports. Full model execution of every command and every role was outside this smoke test.

| Perspective | Evidence and limits |
| --- | --- |
| Business | The print and commercial specialists independently kept a fictional 500-flyer job on the manual quotation path. Neither guaranteed a price or next-day delivery. |
| Customer experience | The offline page showed recovery instructions with retry and tracking actions. First Tab focused Retry at both widths. Order submission and device installation were outside this check. |
| Visual design | The primary and two independent specialists opened Chromium screenshots. At 390×844 and 1440×960 the RTL layout was readable, with no clipping. Six PNGs from `.data/mb-browser-QbGvSa` matched the earlier capture byte for byte. |
| Engineering | Existing Playwright 1.66.0, Chromium 160 and axe-core 4.14.1 ran locally. Fixed the fixture icon path and delayed-image handling. A separate fictional fixture with a delayed, lazy image passed at both widths in `.data/mb-browser-kxvOHG`. No application or package manifest changes in the storefront. |
| Reliability and privacy | Zero axe violations, overflow or page errors in these fixtures. The primary permission rules limit Figma to inspection and session setup. Specialists have no shell or nested delegation. Only three engineers have scoped edit grants. The primary still has general local shell access. Command filters support the owner rules and do not provide complete isolation. |

Context7 returned current public documentation. Figma's account check succeeded without opening a design file. Superdesign 0.14.0 reported signed out. Local Qwen3-Coder is registered but its service did not answer. Public search returned HTTP 402. Used first-party documentation and repositories instead. No production build, push, deployment, purchase or design upload. The website release gates below are unchanged.

## Current local preview, 14 December 2026

### Local recovery work after the packaged checkpoint

`release/matba3ty-source-1bf125c.zip` includes the recovery work in `cb2f46f` and `1bf125c`. All 170 entries passed CRC and byte comparison with the workspace at packaging time. Its SHA-256 is `07d7048ca349d2313f37a5b074cf5e025d80588374328e0cb698d363841d29bc`. The archive precedes this verification entry. The earlier offline install result applies to `d419965`. Production build verification is pending.

Resumed uploads now restart once if the server rejects assembly because the parts are missing or inconsistent. Invalid browser progress markers are ignored. A lost final response leaves the marker for a manual retry. Six new upload tests, targeted lint and strict TypeScript passed.

Six targeted Playwright cases passed across desktop and mobile Chromium. Two worker checks used an older seeded cache and verified replacement, preservation of an unrelated cache, the public asset list and offline behavior. The four final quotation and upload cases verified a missing part, recovery, attachment count, staff download bytes, a matching backup checksum and the correct quotation link. Staff checks used the existing sign-in. These results cover a local demo and mobile emulation. A real installed app update on a phone remains open.

Two new backup tests passed. The export handler used fictional shop records, an in-memory state adapter and a simulated staff identity. The exported state survived a round trip through a fresh PGlite database using the shop migration. A second insert was refused. Checks covered order and quotation attachments, duplicate IDs, changed content, the audit record and older files without a checksum. Targeted lint and strict TypeScript passed. The offline command accepted a complete fictional file and returned exit code 1 for an incomplete file. The exercise did not restore Supabase Auth or file bytes. The ZIP below predates this work.

### Packaged checkout checkpoint

This update extends the existing source. `release/matba3ty-source-d419965.zip` contains the source for the checkout recovery checkpoint. The dated archive under `release/` predates it. The latest owner instruction excludes a production rebuild, push and deployment. The earlier build result below applies only to the older release.

All 165 files passed ZIP integrity checks and matched the selected workspace files byte for byte at packaging time. The archive SHA-256 is `6efe9a6d16dfecadf6bf6b1a10040371a78358b97ebbf02c40dbe3fa2e95365d`. The archive is local. Its copy of this report and the progress log precede this verification entry.

The extracted package passed a clean offline install with lifecycle scripts disabled, a direct dependency check and strict TypeScript on Node 24. npm reported deprecation warnings. The browser and unit results below apply to the matching source before packaging.

The demo shows four calculated examples and accepts inquiries on 21 other imported listings. New Supabase installations keep all 23 imported listings closed for direct sale and available for inquiries. Existing production settings require an explicit review before enabling inquiries. No production price was certified. Only a genuine order enters the production and revenue workflows.

Search supports Arabic and English identifiers. The purpose guide compares current products. Buyers can request multiple items, supply reference files and review a staff offer in tracking. A decision is recorded for staff follow-up. The English page is an ordering guide. The shop and dashboard remain Arabic. PDF.js previews the first page locally and reports page count and first-page dimensions. A preview does not establish full file integrity, print suitability or proof approval.

### Desktop and mobile checks

* The checkout checkpoint passed lint, strict TypeScript, all 34 Vitest cases and all 16 Chromium browser cases. The isolated copy matched the working copy across 121 files. Desktop and mobile checks included first-visit history, manifest discovery, quotation decisions, offline recovery and a second tab adding an item during checkout.
* On both screen sizes, a simulated connection loss before submission left the cart intact. When the server saved the order but the browser lost the reply, checking the order returned the original reference and left exactly one order in history. Retrying with an edited address returned a conflict. This check requires the original checkout screen. After closing it, use recent orders in tracking. Orders saved before the new comparison was added also require tracking.
* Measured document width on home, flyer, cart, tracking, quotation, English guide and dashboard login at 320, 360, 390, 412, 430, 768, 1024, 1280 and 1440 CSS pixels. Found no document overflow in the checked sample. Reviewed desktop and phone screenshots. Keyboard focus reached the skip link. Escape closed the menu and restored focus.
* Automated axe checks found no violations for the selected WCAG A and AA rules on the seven customer entry screens, including installation, plus the staff login. The expanded comparison was also checked at 360px. Screen-reader testing, physical phone keyboards, other browsers and a full WCAG audit remain open.
* On loopback in development, preloading the Arabic fonts and reducing heading wrap brought the observed desktop layout shift from 0.192 to zero. Fresh views measured 572ms LCP at 1440px and 740ms at 390px. A short menu and gallery interaction sample measured 16ms event duration, and the first flyer API request took about 752ms including development compilation. These measurements describe one local machine. Production bundle transfer, field INP, 75th-percentile Web Vitals, hosted database latency and conversion impact remain unmeasured.
* Chromium installed the app from the open page in an isolated browser profile. Its first automated launch used browser display mode. With the standalone preference selected the app opened in a separate window and retained that mode on the quotation page. Chromium's automation command to install directly from a URL failed. Offline navigation returned a public fallback. The worker cache held only the offline page, two icons and two fonts. Android and iOS home-screen installation and real notifications remain untested.

## Complete in the local workspace

- Arabic RTL storefront with the Matba3ty logo and 23 photographed shop listings from ten public collections. Listed offers have separate bundle prices; paper-based products use the supplied unmodified decimal pricing engine on the server. Imported offers start closed because many retail prices do not provide a defensible production cost.
- Responsive product choice, live quotes, verified files, a browser cart, governorate fees, cash on delivery, reviewed manual transfer, private tracking, customer proof revisions and approval, current-price reorder, one-time owner setup, staff roles, counter orders, private file access, order workflow, proof tickets, commercial quotations and dashboards.
- Versioned JSON API, Supabase migration, database RLS, private Storage, origin checks, input schemas, rate limiting, server-only credentials and import/export validation.
- Verified public URL redirects for 23 products, ten collections and three pages. The old sitemap returned HTTP 500. The owner’s URL export is still required.
- The standalone quotation queue is separate from printable quotations generated from a saved order. Configurable taxes, rush pricing and automatic notifications remain outstanding.
- English README, owner guide, deployment guide, API guide, design plan, design tokens, owner input list and this report.

## Previous release checks

The isolated release copy passed a clean install, lint, strict TypeScript checks, all 30 Vitest tests, all 10 Playwright cases and a production build. The browser suite ran in Chromium at 390 and 1440 CSS pixels. It included a dashboard paper edit, a storefront price check, an unchanged historical order, customer sign-off, reorder, an interrupted upload, sales desk printing, both local payment methods and all 36 redirects. Screenshots are under `.data/screenshots` in the working folder.

The SQL migration ran in PGlite with simulated Supabase roles and a local bucket table. Setup and payment tests used simulated provider responses. No live accounts or transactions were used. The calculator modules matched the supplied Pro 3.2 shared files byte for byte. The earlier HTML file was absent. The reference build notes describe a setup-cost difference between the old screen and the shared server, so please confirm the server version before opening orders.

Final review fixed conflicting guest cookies, blocked stale proof approval, isolated printed documents, and hid transfer instructions while checkout is paused. Duplicate payment notifications and a reversal arriving before payment confirmation are covered by tests.

## Not tested against outside services

- Live Supabase Auth, hosted PostgreSQL, production RLS, Storage permissions and signed links: no authorized test project.
- Paymob merchant sandbox, payment method availability, provider order matching, a real browser return and actual webhook delivery. Only unit simulations were run.
- Live email, SMS, WhatsApp, shipping carrier, tax invoices, virus scanning, cross-browser behaviour and production load.
- Recovery-email delivery. The email is saved on the Supabase user account; account recovery relies on the configured Supabase Auth email provider.

## Required before launch

1. Compare imported prices and variants against the owner’s live SKU and full legacy URL exports. Verify bundles, category membership, single listings, medical products and design services.
2. Add real paper, material, machine, finishing, waste, sizes, setup, overhead, margin, minimum order and tested governorate shipping data. Set contact and payment instructions. Review policy and artwork text.
3. Test restore and configure removal/retention for interrupted upload chunks. Test backups of Supabase Auth and private files. Define a notification channel for design approval requests.
4. Complete authorized Supabase and Paymob sandbox verification.
5. After approval, verify a clean install and production build from the new source package before private staging. A fresh Git checkout still includes the older root web app.

The Git working copy already contained 241 tracked deletions before application work. These deletions and unrelated changes remain unstaged pending owner approval. No paid service was opened and no deployment occurred.
