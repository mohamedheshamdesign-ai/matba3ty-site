# Production HTTP 503 incident, 17 December 2026

Continuation: [the latest recovery preparation](production-recovery-2026-12-17.md) verifies account plans/capacity and records later provider drift. At00:38:59Z one external secret definition appeared with excessive scope and preview context; the earlier empty inventory below is historical. This session did not change provider settings or deploy. The updated local preflight rejects the external definition while preserving its value as unverified. Five other required settings remain missing; isolation, coordinated recovery and hosted acceptance remain held.

The current production deployment is not accepted. The failure is a missing runtime configuration at the site-wide Edge Function. A successful build did not configure the Edge or Node Functions environments.

## Confirmed evidence

- Existing site: `d06f35ca-fbd6-483e-adbf-0ab8d107fe96`, `matba3ty-demo-f1562b86`.
- GitHub is now linked to `mohamedheshamdesign-ai/matba3ty-site`, branch `main`. This supersedes the earlier unlinked-site handoff.
- Published deployment `6b231d62acdb23bceef4e038` is ready at `460d33edecdfbc8aa430fcbe22402b20903bef19`. Its build is done with no reported error, one Node server handler and an Edge Function.
- The actual custom domain, provider hostname and `robots.txt` return an empty HTTP 503, `Cache-Control: private, no-store` and `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet`. TLS validation passes. This exactly matches `netlify/edge-functions/preview.js`'s rejection response before `context.next()`.
- Authenticated Netlify `getEnvVars` calls for both the actual site and shared account inventory return empty arrays. No production mode or backend variables are configured there. TOML supplies build values only.
- The protected preview returns its expected HTTP 401 password prompt. Its manually supplied deploy-specific settings explain why it works despite the empty site inventory.
- Runtime log queries for the current deployment returned no Edge or Functions entries. There is no observed server-handler crash behind the rejected requests; lack of log entries is not a complete runtime health test.
- `7026f84..460d33e` changes only generated `next-env.d.ts`. It did not change the Edge gate, database code, dependencies or Netlify configuration. Both Git-triggered releases lack the necessary site runtime configuration.
- Immutable old deployment `6b22f73de7ab2203e2a6c19e` returns HTTP 200 and application HTML. This is a rollback candidate only; no rollback was performed or approved.

HTTP checks used a previously verified regional Netlify route because this PC's default connection timed out. Hostnames, SNI and certificate validation were retained. Public DNS was not changed. Provider evidence is stored locally in ignored `.data/incident-{provider-read,provider-detail,runtime-inventory,http,logs,supabase-metadata}.json`; no variable values are included.

## Configuration repair contract

Production needs these variables in Netlify's **Functions** scope, with the **production** deploy context. Edge Functions also require that scope:

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_MATBA3TY_PRELAUNCH` | Public build and runtime must select prelaunch. |
| `NEXT_PUBLIC_MATBA3TY_STAGING` | Public build and runtime must exclude staging. |
| `MATBA3TY_STAGING_GATE` | Production must select the public branch of the Edge gate. |
| `SITE_URL` | Existing canonical HTTPS origin. |
| `PRELAUNCH_PROJECT_REF` | Verified production backend identity. |
| `PRELAUNCH_SERVICE_ROLE_KEY` | Server-only credential for that exact backend. |

Use the public mode values already reviewed in `netlify.toml`. Keep the required preview `STAGING_*` settings in preview contexts only. Preserve context isolation and do not copy a site-wide staging key into production.

Generic `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` do not repair prelaunch mode: `prelaunchConfig()` rejects generic credentials. It derives the URL from `PRELAUNCH_PROJECT_REF`. `MATBA3TY_DEMO` must be absent, including a string value of `false`. Keep owner bootstrap and payment secrets out of these modes. Keep payment verification disabled.

The existing project has a further blocking inconsistency: `src/lib/prelaunch-server.ts` accepts only the project used by the protected preview. The current handoff confirms the shared shop document, Auth and private bucket. Restoring its service key under a second variable name would preserve that shared arrangement, not establish production isolation. The only other accessible Supabase project is unrelated. No suitable isolated production target or complete coordinated recovery is verified.

Do not change the pin, provision a project, migrate data, or substitute another database without verifying the intended production target and recovery strategy. Preserve the occupied database, existing administrators and private objects. Missing site configuration can be repaired without SQL once this backend boundary is resolved.

## Secure credential and local recovery

The installed Netlify CLI supports `env:list` and `env:get` with context/scope selection. Its command registry has no `env:pull`. These commands can emit values: do not run them directly into a visible terminal or report. Retrieve through an authenticated process that captures output privately and emits only variable names and validation results. Existing provider API calls already provide a names-only inventory without exporting secrets.

The current production site inventory is empty, so it cannot restore a missing production credential. Existing local encrypted/operator sources belong to the shared preview backend. They must not be silently reused as a new production identity or copied into local development. If the verified production secret requires owner restoration, use the existing project's private Netlify environment interface, context production, Functions scope. Never paste it into chat or commit a placeholder.

`.gitignore` excludes `.env` and `.env.*`, with only `.env.example` exempted. No production key was written to `.env.local`. Local browser verification uses the existing isolated fictional demo, an identified local test snapshot and a credential-free process. A credential-bearing local Supabase configuration still requires a separate approved development target. The local missing-credential stack does not establish a production SSR failure.

## Release and rollback

Run `node scripts/check-netlify-runtime.cjs` through the existing authenticated Netlify CLI before a production release. It reads the exact linked site plus shared account inventory, checks actual Functions scope and production-context values, and prints fixed variable names and issue codes only. Applicable site settings override shared settings for that scope/context. Ambiguous overlapping all/production or main-branch definitions fail rather than guessing precedence. Exit 1 means missing/conflicting configuration; exit 2 means inspection was unavailable. Its `configured` field covers only the application's current configuration contract. `isolationVerified` and `releaseReady` deliberately remain false because this check cannot clear the existing shared-backend gate. A passing configuration check does not prove credentials work, backend isolation, durable reads/writes or complete recovery. Verify those separately without production fixture writes.

Keep the current Edge denial until the correct runtime and backend boundary is established. Do not weaken authentication, publish demo state or remove the gate to obtain HTTP 200. Do not push an automatic production deployment with known missing runtime credentials. Documentation and diagnostic-only publication may use Netlify's documented `[skip netlify]` commit marker to leave the existing deployment unchanged.

The older immutable deployment responds, but lacks the current Edge registration and has older application code. Any rollback requires explicit owner approval and compatibility review; never restore the database as a code rollback. No DNS or hosting rollback occurred in this investigation.

## Evidence limits

Current local checks and independent review results are recorded in `PROGRESS.md` and `REPORT.md`. They do not clear actual-domain acceptance. Final release acceptance must record the new pushed SHA and deployment ID, live home/catalog/assets/admin denials, protected preview, private-file access, noindex and payment restrictions. All write checks belong to isolated fictional fixtures.

First-party documentation checked on 17 December 2026: [Edge environment variables](https://docs.netlify.com/build/edge-functions/environment-variables/), [environment scope](https://docs.netlify.com/build/environment-variables/overview/), [CLI environment commands](https://github.com/netlify/cli/blob/main/docs/commands/env.md), and [skipping automatic deploys](https://docs.netlify.com/deploy/manage-deploys/manage-deploys-overview/). Context7 served current documentation because the exact installed CLI version was not indexed; command help was checked against the installed CLI.
