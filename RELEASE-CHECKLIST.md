# Matba3ty — Release checklist

1. Branch from latest `main`; preserve `mohamed-edits` exactly.
2. Full tests, typecheck, lint, production build on the branch.
3. Push branch; verify the preview link opens unauthenticated (home, category, product, cart, guide, /admin entry) in demo mode with no production secrets.
4. Before/after screenshots mobile + desktop for changed surfaces; walk customer journey (choices, price, add-to-cart, cart, WhatsApp message) and owner journey (edit, save, see it live on preview).
5. Check prices/turnaround against owner-approved values; no preliminary price in ads or structured data; WhatsApp number from settings.
6. Know the current production deployment (rollback target) before merging.
7. Merge once for a single production deploy; verify www + apex, home, category, product, cart, guide, /admin, and an uncached image.
8. On live regression: roll back immediately, say so plainly, fix forward on a branch. No fake orders in live data.
