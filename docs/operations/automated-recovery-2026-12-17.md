# Automated production recovery audit, 17 December 2026

**Post-audit update, 17 December 2026:** after the owner's narrow no-charge approval, a separate production project **matba3ty-production** (`lzsholmnnqjuloakzzjb`) was created in Free organization `ahetuctwbugnifvmooeb`, region `eu-central-1`, ACTIVE_HEALTHY (provider `created_at` `2026-12-17T09:26:52.720664Z`, about 59 minutes before local script timestamps; the `-Execute` run's own preflight capacity snapshot listed only the preview project). The provider accepted it without upgrade/payment/subscription and the organization remained Free; both standard active Free slots are now used (`activeFreeProjectCount: 2`, `remainingStandardFreeSlots: 0`). The project has zero public tables, estimated zero public rows/Auth users/storage objects and zero selected add-ons. Its database password is DPAPI-encrypted at ignored `.data/owner-access/production-db.dpapi`; metadata `.data/owner-access/production-project.json`; verification `.data/production-project-verification.json`; sanitized verification summary in [the recovery preparation outcome](production-recovery-2026-12-17.md). Preview **matba3ty-site** (`hqaifsdftuchvtqsjyzf`) is unchanged and untouched at the data/Auth/object level. No deployment, runtime configuration, DNS or source change occurred. See `PROGRESS.md` for the security-review caveat, which recommended blocking before the Dashboard quota endpoint's `401` was resolved. Statements below that no project was created, that only one project is visible or that creation capacity is unverified describe the earlier audit and are historical.

The live Matba3ty shop is not restored. This audit completes safe automatic investigation, a local security correction and credential-free verification. No production/preview deployment, provider configuration change, database write, project creation, Scopy project request, credential reset, DNS change, purchase or real payment was performed during that audit. The owner does not need to choose technical alternatives or share credentials.

## Current observations

- GitHub: intended `mohamedheshamdesign-ai/matba3ty-site`, default branch main, authenticated push permission. At inspection remote main was `3a5a81b`, with two reviewed local skip-protected commits pending. No repository webhooks and no `.github` workflow files were found. Final publication SHA/readback belongs in current `PROGRESS.md`.
- Netlify: existing site `d06f35ca-fbd6-483e-adbf-0ab8d107fe96`, linked to intended main. Published production remains `6b231d62acdb23bceef4e038` at source `460d33e`; protected preview remains `6b231a8876eb643e3fd761fd`. Actual TLS-validated home/catalog return an empty503; preview returns its expected401 password prompt. Regional routing retains actual hostname/SNI/certificate checks, without DNS changes.
- Runtime inventory: five required production settings are missing: `NEXT_PUBLIC_MATBA3TY_PRELAUNCH`, `NEXT_PUBLIC_MATBA3TY_STAGING`, `MATBA3TY_STAGING_GATE`, `SITE_URL`, `PRELAUNCH_PROJECT_REF`. The existing external `PRELAUNCH_SERVICE_ROLE_KEY` is marked secret, assigned to production and deploy-preview, and reaches Builds/Functions/Runtime. Its value and project ownership are unverified. The names-only preflight exits1 with scope/context/readability defects; no value was printed or copied.
- Logs: the existing deployment build/bundle succeeded. Edge/Functions log requests returned no entries; there is no observed handler crash. The site-wide Edge gate's missing-mode response matches the live empty503 before handler forwarding. Empty logs alone do not certify handler health.
- Supabase: at `2026-12-17T01:03:59Z`, account listings expose one organization **Matba3ty Site** and one healthy project **matba3ty-site**, Free plan, sole Owner. Their IDs are unchanged from the protected preview: project `hqaifsdftuchvtqsjyzf`, organization `ahetuctwbugnifvmooeb`. The rename does not isolate production. No second backend is available in the returned inventory.
- Scopy is no longer returned by account listings. This does not establish whether it was transferred, deleted, hidden by permissions or otherwise changed. This recovery made no project-specific requests to Scopy and did not modify it. Earlier two-project/no-free-slot conclusions are historical, not current capacity proof.
- Account eligibility: Matba3ty still has branching limit zero and no clone/restore-to-new-project/scheduled-backup entitlements. One visible project does not prove spare account-wide capacity: the standard Free limit also counts owned/administered projects across organizations. The official Dashboard source exposes a read-only quota endpoint; the existing CLI account token received401 from it. No new login or creation attempt was used to bypass that boundary during that audit. At that time no-charge creation eligibility remained unverified; the later owner-approved creation is recorded above.

## Recovery paths investigated

| Path | Practical result under the owner's rules |
|---|---|
| Restore Edge flags only | Independently specified and locally tested. It would forward to an application with missing backend configuration; it cannot restore shop operation by itself. No flags were applied or redeployed. |
| Use existing preview project/key under production names | Prohibited and unsafe: same shop document, Auth and private-object authority. The source currently pins this identity, making a reviewed identity change necessary after a new target is verified. |
| Roll back to the prior HTTP200 release | Rejected for this recovery: preserved old release source pins the preview project too. HTML200 is not isolation or write-safety evidence. No rollback occurred. |
| Generic Supabase settings or disable prelaunch | Current source rejects generic settings in public prelaunch and the hosted-mode policy denies ordinary unselected production. Weakening those checks is not a recovery. |
| Separate table/schema/key in preview | Violates the no-preview-database boundary and leaves shared Auth/storage authority. No schema changes made. |
| Existing branch/organization/entitlement | No independent Matba3ty branch/backend is evidenced; Free entitlements do not provide branching/clone restore. Current visibility does not certify creation capacity. No account restructuring or project creation. |
| Scopy resources | Excluded by the owner; no project-specific inspection, reuse or migration. |
| Local file/demo/PGlite on production | Not a compatible durable production backend. Demo includes fictional identities and development-only file persistence. It cannot safely preserve production Auth, private files and concurrent transactions. |
| Another free database/provider/self-host | No already authorized compatible production stack is present. Replacing Postgres alone does not replace Supabase Auth, private object storage, locks, recovery and hosting. Provisioning or substantial migration cannot be assumed safe/free. |
| Catalog-only page or maintenance response | A separately scoped degraded service, not a functioning recovered shop. Current catalog/pages read persistent state; no verified authoritative fallback exists. No replacement UX or misleading success200 was deployed. |

## Safest practical path

Preserve preview on its existing project. Use a genuinely separate, no-charge production project if the account permits it; verify target identity/emptiness/dependencies and a complete preservation/recovery path before preparing source identity and provider runtime settings. At the time of this audit, stop before project creation under the then-current owner instruction; the later owner approval and creation are recorded above. No purchase, existing-project deletion, pause or repurposing is part of the recommendation.

If another no-charge project is unavailable, the permitted automatic path remains blocked. Do not silently change plans, create accounts or replace the backend. The primary should handle all subsequent approved technical preparation through the existing provider session rather than ask the owner to copy passwords or run SQL.

An empty project alone is not shop recovery. Required catalog/settings, legitimate production records, staff identity/password state and private-object bytes need coordinated recovery and provenance checks. Preserve existing source records unchanged. Never copy staging fixtures into real production by default. Old Easy Orders history outside the inspected Supabase account is not verified by this audit.

## Local correction and security checks

Independent security review found that the former `guardOrigin()` accepted a canonical Origin header even when the request destination was an immutable/alternate prelaunch host. That meant historical ordinary403 responses did not prove alternate deployments could never write.

The bounded change in `src/lib/security.ts` now requires validated prelaunch configuration, an exact canonical or explicitly configured review destination, and Origin matching that same destination. Host and X-Forwarded-Host headers do not override `request.url` in this guard. Generic/local/staging logic remains unchanged. Tests in `tests/request-origin.test.ts` exercise four alternate-host mutation paths, canonical/review permission, crossed origins, missing/null/unrelated Origin, local/staging/demo behavior and zero provider-client calls.

Backend authored only the guard; fresh independent security and QA reviewed it. Synthetic Request tests cannot prove that the hosted adapter preserves the genuine external destination against forged forwarding headers. That specific hosting check remains a release gate. The correction does not modify already published immutable artifacts.

The earlier local runtime-checker correction remains included in the publication candidate. It rejects broad credential scopes, production keys assigned to previews, All-context production values and masked/overridden account contamination. Its result explicitly leaves isolation/release readiness false. It does not validate actual secret ownership or coordinated recovery.

## Verification and evidence

The primary read complete `PROGRESS.md`, `REPORT.md`, `DEPLOY.md`, all incident/recovery guides, the configuration matrix, managed-auth recovery notes and API recovery contracts. `.data/automated-evidence-index.json` inventories36historical diagnostic JSON reports by hash and inspected result flags without displaying private record/credential contents. Those old passes do not clear current gates. Corrected a UTF16 report decoder in the ignored helper; no report source was changed.

All execution used existing local dependencies and fictional isolated fixtures. No new application dependency or framework upgrade was made.

| Check | Actual result and limit |
|---|---|
| Full unit suite after guard change |Final201/201 passed across32files in `.data/automated-unit.log`, including12origin cases and fictional database/RLS/stale-write/backup tests. |
| Full browser suite |88/88 passed in5.2minutes, desktop/phone Chromium, fresh fixture20261217003. `.data/automated-browser.json` verifies original demo bytes,129restoredsource/test inputs and shutdown of only the server started by this run. No hosted credential or write. |
| Production build | Passed exit0; intended `src/app` routes and31static outputs compiled. `.data/automated-build.json` records zero environment files/provider credentials. Build success is not backend/runtime acceptance. |
| TypeScript/lint | Passed again after the two explicit staging/demo tests and restoration of pre-existing generated development imports. |
| Security review | Fresh non-author security accepted the guard; QA accepted guard and runtime diagnostics, requesting current handoff reconciliation and explicit unaffected-mode test coverage. |
| Live verification | Home/catalog503 and preview401 reproduced with certificate validation. No repair success claimed. |
| Publication | Verified fixes pushed non-forced as `f8cd46d0e989a29c0dcf6dcc6aea6a8a8fa85602`; remote SHA matches. Post-push provider readback at01:24:54Z shows no new deployment and unchanged production/preview. Actual503/401 remain. |

The production build regenerated `next-env.d.ts` to build imports. Restored its pre-existing development imports and left that generated file outside the publication paths. No application server remains from this recovery; pre-existing services are preserved.

## Publication and release limits

Official Netlify documentation confirms a final commit containing `[skip netlify]` skips all commits in a direct-branch push. Every outgoing checkpoint uses it; no repository webhooks/workflows were found, and a prior skip-protected push left deployments unchanged. The primary must review all outgoing paths, verify remote SHA and re-read Netlify production/preview IDs after publication. This safely publishes reviewed fixes while leaving unavailable production unchanged.

Do not deploy, change runtime values or perform rollback to obtain an apparent200. Before a real release, verify distinct production/preview identity and credential ownership, coordinated Auth/shop/object recovery, production data placement, exact build/runtime modes, provider scope/context, source/artifact agreement, hosted destination interpretation, preview protection, actual-domain functionality, private-file permissions, noindex and payment/dispatch/message holds. No production fictional write tests.

## Owner handoff

No technical alternative needs to be chosen. At the time of this audit, the remaining owner-dependent boundary was permission to create a separate project, with no new charge, if Supabase allows it; that narrow approval was later given and the separate project was created (see the post-audit update above). Never request a password, key or token. Do not instruct the owner to configure Netlify variables, copy secrets, run a migration or change DNS.

## Five quality checks

| Perspective | Evidence and limitation |
|---|---|
| Business value | Completed available no-purchase investigations, security fix and safe publication preparation. The actual shop remains unavailable. |
| Customer experience | Local customer/staff recovery journeys pass; public503 reproduced and preview access retained. |
| Visual design | No UI/layout change, so a new visual-design cycle is inapplicable. Browser regression covers the unchanged UI. |
| Engineering quality | Full unit/browser/production-build results and independent source review recorded; final extra tests/publication tracked in progress. |
| Reliability/security | No existing backend/project/data/credential/DNS mutation. Strict preview isolation, complete recovery and hosted acceptance remain unresolved. |

Public first-party references checked17December2026: [Netlify skip semantics](https://docs.netlify.com/deploy/manage-deploys/manage-deploys-overview/), [Edge runtime variables](https://docs.netlify.com/build/edge-functions/environment-variables/), [Supabase Free limits](https://supabase.com/docs/guides/platform/billing-on-supabase), [official Dashboard quota-query source](https://github.com/supabase/supabase/blob/master/apps/studio/data/organizations/free-project-limit-check-query.ts), [quota response schema](https://github.com/supabase/supabase/blob/master/packages/api-types/types/platform.d.ts), and [GitHub webhook inspection](https://docs.github.com/en/rest/repos/webhooks#list-repository-webhooks). Private account data stayed in local authenticated provider requests and was not sent to documentation/search/MCP services.
