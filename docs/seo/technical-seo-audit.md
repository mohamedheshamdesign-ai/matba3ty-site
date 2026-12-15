# Public page audit, 15 December 2026

Chromium requested 53 local URLs with page JavaScript disabled. `.data/visual-audit/meta-15.json` records HTTP status, canonical, title, description, headings, links, robots, image alt attributes and structured types per URL. All returned 200. Each public content route had one H1, a description and a canonical. No unresolved local page targets in the checked set. Private shells are handled separately. The demo emits noindex throughout.

| Route or group | Evidence and intended public behavior |
|---|---|
| `/` | Published heading and description, Organization and WebSite. Server-rendered samples, links and product index. |
| `/?category=` | 13 populated categories. Title and description identify the selection. Canonical keeps the category ID. No paging. Sort and price mode are local. |
| `/?q=cards`, unknown category | Noindex, canonical to the unfiltered route. Check repeated parameters and empty result recovery before promoting a filter URL. |
| `/products/[slug]` | 25 local pages. Four direct sample products and 21 inquiry routes in this fixture. Product plus breadcrumb data, no invented offer. Unlisted legacy fallbacks carry noindex. |
| `/guide`, `/en/guide` | Equivalent server-rendered questions, reciprocal language links, self-canonicals. |
| `/en`, `/en/products/[slug]` | English ordering page and conditional translated products. The Arabic shop navigation stays in Arabic. English product publication is exercised separately with a temporary item. |
| `/about`, `/contact`, `/policies`, `/install` | Specific titles, summaries and self-canonicals. Contact and delivery facts depend on current settings. |
| `/quote`, `/quote?product=flyers` | Plain request page is the canonical. Prefilled variants carry noindex. |
| `/cart`, `/track`, `/admin` | Noindex. Admin also uses nofollow. The initial administration shell loads a sign-in or authorized workspace on the client. |

Use `tests/e2e/routes.spec.ts` for interactive discovery, both guides, direct and assisted product data and the 36 [known redirects](../REDIRECTS.md). `tests/discoverability.test.ts` exercises the public URL selection without a production build. The [crawler policy](indexing-and-crawler-policy.md) explains the local empty sitemap. Verify a configured HTTPS origin, legacy export, public status codes including missing slugs, representative rich-result checks and Search Console indexing after separate approval.

Primary references read on the audit date include [Search Essentials](https://developers.google.com/search/docs/essentials), [SEO Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide), [Google Search Central](https://developers.google.com/search), [localized pages](https://developers.google.com/search/docs/specialty/international/localized-versions) and [Next metadata](https://nextjs.org/docs/app/getting-started/metadata-and-og-images).
