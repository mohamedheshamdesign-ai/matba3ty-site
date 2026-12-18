# Matba3ty

An Arabic print storefront and staff dashboard for Egypt. The application lives in `src/app`. Server pricing, checkout, payments and staff rules live in `src/lib`.

The earlier local package `release/matba3ty-source-1bf125c.zip` predates the ordering and quotation changes in `docs/product/transformation-audit.md`. Use the current workspace for those changes. A full Git checkout also contains the older root app, which takes precedence over `src/app`.

For a local preview with fictional data, use Node 24 and PowerShell in this folder. The demo flag is required: it keeps local data and credentials out of hosted modes.

```powershell
npm.cmd ci
$env:MATBA3TY_DEMO = "true"
$env:SITE_URL = "http://127.0.0.1:3000"
npm.cmd run dev
```

For a local production-build check, keep the same demo variables and run `npm.cmd run build`. A plain production build without an explicit demo or hosted deployment mode is rejected by design.

Open `http://127.0.0.1:3000` and `/admin`. Use fake details only. Demo login accepts test credentials and the development server binds to loopback. Never expose this mode publicly. Local orders, screenshots and uploads are under `.data`. If Turbopack stops on Windows, run `npm.cmd run dev -- --webpack` with the same demo settings.

Use `/quote` for a custom request, `/track` for orders and offers, `/install` for device guidance and `/en` for the English ordering guide. The installed app requires a connection to submit work. The earlier release archive predates these updates. See [the directive](DIRECTIVE.md), [current progress](PROGRESS.md) and [the improvement roadmap](docs/implementation/implementation-roadmap.md).

Use `npm.cmd run check` for lint, TypeScript, Vitest and production build. `npm.cmd run test:e2e` starts a local Playwright server on port 3100 with its own state.

## Vercel deployment

The production site is deployed as a standard Next.js application on Vercel. Connect this repository and the `main` branch, then add these variables to the **Production** environment only:

```text
NEXT_PUBLIC_MATBA3TY_PRELAUNCH=true
NEXT_PUBLIC_MATBA3TY_STAGING=false
SITE_URL=https://www.matba3ty.store
PRELAUNCH_PROJECT_REF=lzsholmnnqjuloakzzjb
PRELAUNCH_SERVICE_ROLE_KEY=<production Supabase secret>
```

Keep `PRELAUNCH_SERVICE_ROLE_KEY` server-only and never add it to Preview, Development, browser-exposed variables, or the repository. The old `netlify/` Edge Function is not used by Vercel; Vercel runs the Next.js application directly. Preview deployments should remain disabled until separate preview credentials are configured.

See [the owner guide](ADMIN-GUIDE.md), [release instructions](DEPLOY.md), [API](docs/API.md), [test report](REPORT.md) and [outstanding decisions](NEEDS.md).

## Production hosting (single source of truth)

Vercel is the only production host for `www.matba3ty.store` (apex redirects
to www). `netlify.toml` intentionally has **no production context**; it only
describes the protected staging preview. Do not deploy production from
Netlify.

Optional measurement/verification environment slots (leave unset until the
owner provides real IDs; nothing loads and no verification tag renders
while unset):

```text
NEXT_PUBLIC_GTM_ID=            # GTM-XXXXXXX
NEXT_PUBLIC_GA4_ID=            # G-XXXXXXXXXX
NEXT_PUBLIC_META_PIXEL_ID=     # numeric Meta pixel id
NEXT_PUBLIC_GSC_VERIFICATION=  # Google Search Console token
NEXT_PUBLIC_BING_VERIFICATION= # Bing Webmaster Tools token
```
