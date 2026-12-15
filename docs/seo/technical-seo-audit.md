# Public page audit, 15 December 2026

The initial 53 local URLs in `.data/visual-audit/meta-15.json` were checked again with four additional parameter combinations in `.data/visual-audit/meta-delivery.json`. The final run after storefront restoration in `.data/visual-audit/meta-final-15.json` matched every recorded field. With page JavaScript disabled, Chromium received HTTP 200 and noindex for all 57. Each of the 54 public content pages had one H1, a description and one canonical in the head. No unresolved local page targets were found in the checked set. The three private shells stayed outside the public inventory.

Two separate missing-product probes, `/products/absent-qa-example` and `/en/products/absent-qa-example`, had no product content and carried noindex. Both returned HTTP 200 locally. This is consistent with the [documented streaming behavior](https://nextjs.org/docs/app/api-reference/file-conventions/loading#status-codes). Check the eventual hosted status and indexing reports before treating missing URLs as resolved. The local checks establish neither an HTTP 404 nor removal from a public index.

| Route or group | Evidence and intended public behavior |
|---|---|
| `/` | Published heading and description, Organization and WebSite. Server-rendered samples, links and product index. |
| `/?category=` | 13 populated categories. Title and description identify the selection. Canonical keeps the category ID. No paging. Sort and price mode are local. |
| `/?q=cards`, unknown category | Noindex, canonical to the unfiltered route. Repeated search or category keys also canonicalized to `/`. A query within a valid category kept its category canonical. |
| `/products/[slug]` | 25 local pages. Four direct sample products and 21 inquiry routes in this fixture. Product plus breadcrumb data, no invented offer. Unlisted legacy fallbacks carry noindex. |
| `/guide`, `/en/guide` | Equivalent server-rendered questions, reciprocal language links, self-canonicals. |
| `/en`, `/en/products/[slug]` | English ordering page and conditional translated products. The Arabic shop navigation stays in Arabic. English product publication is exercised separately with a temporary item. |
| `/about`, `/contact`, `/policies`, `/install` | Specific titles, summaries and self-canonicals. Contact and delivery facts depend on current settings. |
| `/quote`, `/quote?product=flyers` | Plain request page is the canonical. Prefilled variants, including repeated product keys, carried noindex. |
| `/cart`, `/track`, `/admin` | Noindex. Admin also uses nofollow. The initial administration shell loads a sign-in or authorized workspace on the client. |

Use `tests/e2e/routes.spec.ts` for interactive discovery, both guides, direct and assisted product data and the 36 [known redirects](../REDIRECTS.md). `tests/discoverability.test.ts` exercises the public URL selection without a production build. The [crawler policy](indexing-and-crawler-policy.md) explains the local empty sitemap. Verify a configured HTTPS origin, legacy export, public status codes including missing slugs, representative rich-result checks and Search Console indexing after separate approval.

Primary references read on the audit date include [Search Essentials](https://developers.google.com/search/docs/essentials), [SEO Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide), [Google Search Central](https://developers.google.com/search), [localized pages](https://developers.google.com/search/docs/specialty/international/localized-versions) and [Next metadata](https://nextjs.org/docs/app/getting-started/metadata-and-og-images).
