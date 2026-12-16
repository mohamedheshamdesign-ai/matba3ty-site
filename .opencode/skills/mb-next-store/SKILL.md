---
name: mb-next-store
description: Implement and review Matba3ty Next.js and React routes, technical SEO, performance and store integration checks.
---
Read the relevant guide under node_modules/next/dist/docs/app before coding. Check package versions and use Context7 for public version-specific gaps only. Read docs/architecture/architecture-decisions.md. Use vercel-react-best-practices for rendering work and performance or core-web-vitals for evidence-based optimization.

- Trace src/app routes into src/components and src/lib. Keep serializable public display data at the server boundary. Isolate interactive state at the smallest client component. Preserve server validation and stable selection IDs across back navigation and price refresh. Avoid loading PDF processing or the admin editor on the discovery path.
- Check public product metadata against visible copy and active offers. Follow canonical and redirect targets, robots.ts, sitemap.ts and docs/REDIRECTS.md. Compare Arabic and English equivalents only where real equivalents exist. Keep private tracking, cart and staff content out of indexes. Avoid invented ratings, availability and structured prices.
- Inspect the rendered image candidate, reserved space, font loading, interaction latency and duplicate requests under repeatable conditions. Compare identical viewport, fixture and cache state. Keep development timings separate from real-user percentiles.
- Have the primary run targeted lint, strict type checking and relevant Vitest cases. For visual work use mb-browser. Report test names and actual failures. The combined check includes a production build: resolve authorization from the current DIRECTIVE.md rather than assuming a permanent release ban.
